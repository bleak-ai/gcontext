import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, relative, resolve } from "node:path";
import { z } from "zod";
import { adapterByName } from "./index.js";
import { readInputs as inputs, type SavedInput } from "./inputs.js";
import { QUIET_MS, claudeReader, closeMarks, cutOfRecord, readClaudeCut, readClaudeCuts, splitCutPath, type ClaudeCut, type CloseMark } from "./claude-code/cuts.js";
import { claudeSignals, SIGNALS_DETECTOR, type SessionSignals } from "./claude-code/signals.js";
import { readRecord } from "./record.js";
import type { AdapterInput } from "../gateway/contracts/connection.js";
import { Source } from "../gateway/contracts/source.js";
import { parseBrief, parseRules } from "../gateway/state/rules.js";
import { existingInstance, hasRules } from "../gateway/state/paths.js";
import { readerName } from "../gateway/state/settings.js";
import { editedSource } from "../gateway/extraction/capture.js";
import { extractionLines } from "../gateway/extraction/gcontext-rules.js";
import { isRequest, packageForHandbook, packageState } from "./package/adapter.js";
import { conversationProgress, mainMessage, readConversation } from "./claude-code/conversation.js";

export type PackageProgress = {
  previous?: CaptureLink; label: "open" | "new" | "captured" | "problem";
  state: "open" | "done"; reason?: string;
};

// stoppedAfter: the stoppedAfter of a stopped capture. "user" when the user stopped it (plans/sessions-any-rows.md, D39).
export type CaptureLink = { dir: string; status: string; error?: string; stoppedAfter?: string };
// title: the title of the adapter, as on the row, else absent. The head of the preview shows it after the session ID.
export type Preview = {
 source: Source; original: Source; edited: boolean; revision: string; adapter: string; title?: string; previous?: CaptureLink;
 // request: the session is a request of the owner (Ask on the Handbook tab). Its capture skips Preanalyse and extraction.
 request?: true;
 // sender: the agent name of a session package (senderFor), for the agent of the trace of its capture.
 sender?: string;
 packageState?: "open" | "done"; packageLabel?: PackageProgress["label"];
 keep: Array<{ id: string; text: string }>; ban: Array<{ id: string; text: string }>;
};
// The title of the adapter for a row and a preview (plans/session-title.md, D2 and D7). The record is already in memory:
// no second read. An adapter with no title, a null title, or a title that throws gives no title, and the row shows
// the first line of part 0.
export function titleFor(adapter: string, record: AdapterInput): string | undefined {
  try { return adapterByName(adapter).title?.(record) ?? undefined; } catch { return undefined; }
}
// True for a request: a session package with kind "request" (src/readers/package/contract.ts). Only a package is one.
export const requestFor = (adapter: string, record: AdapterInput): boolean => adapter === "package/1" && isRequest(record);
// The name of the agent in a session package: who sent it. Only a package names one.
export function senderFor(adapter: string, record: AdapterInput): string | undefined {
  if (adapter !== "package/1" || record.records.length !== 1) return undefined;
  const name = (record.records[0]!.value as { agent?: { name?: unknown } } | null)?.agent?.name;
  return typeof name === "string" && name.trim() ? name.trim() : undefined;
}
export const Selection = z.object({ instance: z.string().min(1), input: z.string().min(1), path: z.string().min(1), revision: z.string().regex(/^[a-f0-9]{64}$/).optional() });
export const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export const expand = (value: string) => resolve(value === "~" ? homedir() : value.startsWith("~/") ? resolve(homedir(), value.slice(2)) : value);
export async function savedInput(instance: string, id: string): Promise<SavedInput> {
  const input = (await inputs(instance)).find((item) => item.id === id);
  if (!input) throw new Error("This session source is not the reader of settings.json any more. List the sessions again.");
  adapterByName(input.adapter);
  return input;
}

// The key of a session path in its saved input: the path relative to the location, "." for a one-record location. A
// discard mark, a delete mark, and the folder of a saved preanalysis use it. A claude-code/2 session path
// <transcript>#<key> gives <transcript file name>#<key>.
export function recordKey(input: SavedInput, path: string): string {
  const key = relative(input.location, expand(path)) || ".";
  if (input.layout === "record" ? key !== "." : key === "." || key.startsWith("..") || key.includes("/")) throw new Error("Select a session from the session folder of the reader.");
  return key;
}

// The free work signals of one record (claude-code/signals.ts), for a row and a preanalysis. The claude-code reader gives
// the raw records with their tool events. Any other reader has no detector, so its signals are unavailable, not zero.
export function signalsFor(adapter: string, record: AdapterInput, revision: string | undefined): SessionSignals {
  if (claudeReader(adapter)) return claudeSignals(record, revision ?? hash(record.records));
  return { available: false, detector: SIGNALS_DETECTOR, reason: `The reader ${readerName(adapter)} gives no tool events.` };
}

export function checkedBrief(text: string) {
  const lines = parseBrief(text);
  // No keep line is valid (the maintainer, 2026-11-16: "Purpose is enough"): the capture keeps what serves the purpose.
  if (lines.keep.some((line) => !line.text) || lines.ban.some((line) => !line.text)) {
    throw new Error("rules.md has a line with no text. Give each keep line and drop line an ID and text, such as - decision: Decisions with their reasons.");
  }
  return lines;
}

async function captureLinks(instance: string, session: string, adapter: string): Promise<Array<CaptureLink & { time: string; extractionDone: boolean }>> {
  const paths = existingInstance(instance);
  const legacy = session.replace(/[^A-Za-z0-9._-]/g, "_");
  const folders = [...new Set([paths.trace(session), ...(!["", ".", ".."].includes(legacy) ? [resolve(paths.traces, legacy)] : [])])].filter(existsSync);
  const found: Array<CaptureLink & { time: string; extractionDone: boolean }> = [];
  for (const folder of folders) for (const name of (await readdir(folder)).sort().reverse()) {
    if (!/^(capture|rerun)-/.test(name)) continue;
    try {
      const dir = resolve(folder, name);
      const trace = JSON.parse(await readFile(resolve(dir, "trace.json"), "utf8"));
      // Legacy sanitized folders can contain several identities. Only the exact
      // recorded identity can establish an earlier capture, including in new folders.
      const identity = trace.session ?? JSON.parse(await readFile(resolve(dir, "source.json"), "utf8")).id;
      if (trace.adapter === adapter && identity === session) found.push({ dir, status: trace.status, time: trace.startedAt ?? "", ...(typeof trace.error === "string" && trace.error && { error: trace.error }),
        extractionDone: Array.isArray(trace.stages) && trace.stages.some((stage: { name?: string; status?: string }) => stage.name === "extraction" && stage.status === "done"),
        ...(trace.status === "stopped" && typeof trace.stoppedAfter === "string" && { stoppedAfter: trace.stoppedAfter }) });
    } catch { /* A capture can still be writing its summary. */ }
  }
  found.sort((a, b) => b.time.localeCompare(a.time) || b.dir.localeCompare(a.dir, undefined, { numeric: true }));
  return found;
}

export async function previous(instance: string, session: string, adapter: string, successful = true): Promise<CaptureLink | undefined> {
  const found = await captureLinks(instance, session, adapter);
  return (successful ? found.find((item) => item.status === "done") : undefined) ?? found[0];
}

// A package is final after capture. Check every completed copy, so a rerun cannot reset its history.
// A source-only preview does not consume the session. A completed extraction does, even when its proposal is rejected.
export async function packageProgress(instance: string, input: AdapterInput, at = new Date()): Promise<PackageProgress> {
  return sessionProgress(instance, "package/1", input, at);
}

// These readers track captured messages. Claude Code /3 can capture the current range while work continues.
export const finalSessionReader = (adapter: string) => adapter === "package/1" || claudeReader(adapter);
export async function sessionProgress(instance: string, adapter: string, input: AdapterInput, at = new Date()): Promise<PackageProgress> {
  if (adapter === "claude-code/3") return conversationProgress(instance, input, at);
  let session: string;
  let state: "open" | "done";
  let bytes: Buffer | undefined;
  if (adapter === "package/1") {
    const value = packageForHandbook(input, instance);
    session = value.session; state = packageState(value, at);
  } else if (adapter === "claude-code/2") {
    // The bytes of the session only, not of the whole transcript. A captured session copy holds the same bytes.
    // A session closed by hand (a close mark of the handbook) is done at once, also in a copy of its bytes.
    const cut = await cutOfRecord(input, () => closeMarks(instance));
    session = adapterByName(adapter).toSource(cut.record).id; bytes = cut.bytes;
    state = cut.closed || at.getTime() - cut.newest > QUIET_MS ? "done" : "open";
  } else throw new Error(`The reader ${readerName(adapter)} has no rule for a finished session.`);
  const captures = await captureLinks(instance, session, adapter);
  bytes ??= await readFile(input.file);
  let processed: CaptureLink | undefined;
  for (const item of captures) {
    let complete = item.extractionDone || item.status === "done" || (item.status === "stopped" && item.stoppedAfter === "extract");
    try {
      const addition = JSON.parse(await readFile(resolve(item.dir, "addition", "status.json"), "utf8")) as { status?: unknown };
      complete ||= ["proposed", "accepted", "rejected", "no-change"].includes(String(addition.status));
      // A failed proposal does not take the session (as in claude-code/conversation.ts).
      if (addition.status === "failed") complete = false;
    } catch { /* A command capture has no addition. */ }
    if (!complete) continue;
    processed ??= item;
    try {
      const saved = await readFile(resolve(item.dir, "session", basename(input.file)));
      if (!bytes.equals(saved)) return { state, label: "problem", previous: item,
        reason: "The session changed after its capture. Its new activity must come as a new session with a new ID." };
    } catch {
      return { state, label: "problem", previous: item,
        reason: "The copy of the session in its capture folder does not read. Restore the capture folder before a new capture." };
    }
  }
  return { state, label: processed ? "captured" : state === "open" ? "open" : "new", previous: processed ?? captures[0] };
}

// Both the viewer and the command use this guard. The runtime repeats it under the capture lock.
export async function checkPackageCapture(instance: string, input: AdapterInput): Promise<void> {
  return checkSessionCapture(instance, "package/1", input);
}
export async function checkSessionCapture(instance: string, adapter: string, input: AdapterInput): Promise<void> {
  const progress = await sessionProgress(instance, adapter, input);
  if (progress.label === "problem") throw new Error(progress.reason);
  if (progress.label === "captured") throw new Error(adapter === "claude-code/3"
    ? "There are no new messages to capture, or an earlier capture still needs review. Open its capture first."
    : "This session is already captured. Rejected sessions stay rejected. Send later activity as a new session with a new ID.");
  // The current Claude Code reader saves a fixed message range. Later messages stay pending.
  // Packages and older cuts still need a complete source before capture.
  if (progress.state === "open" && adapter !== "claude-code/3") throw new Error(openRefusal(adapter));
}
// The refusal of the capture of an open session, for the viewer and for gcontext capture. A claude-code/2 session can
// also be closed by hand (Close session of the viewer).
export const openRefusal = (adapter: string) => claudeReader(adapter)
  ? "This session is open. Close it, or wait until it is done, before capture."
  : "This session is open. Wait until it is done before capture.";

type Selected = { record: AdapterInput; source: Source; target: string; cut?: ClaudeCut };
// One claude-code/2 session as a selection. target is the session path: <transcript>#<key>.
function cutSelection(input: SavedInput, cut: ClaudeCut): Selected {
  const source = Source.parse(adapterByName(input.adapter).toSource(cut.record));
  if ([".", ".."].includes(source.id.replace(/[^A-Za-z0-9._-]/g, "_"))) throw new Error("The reader gave an unsafe session ID.");
  return { record: cut.record, source, target: cut.path, cut };
}
export async function inLocation(input: SavedInput, file: string) {
  const location = await realpath(input.location);
  const target = await realpath(expand(file));
  if (input.layout === "record" ? target !== location : dirname(target) !== location) throw new Error("Select a session from the session folder of the reader.");
}

// The records of one listed path: one for most readers, and one for each session of a claude-code/2 transcript, from
// one read of the file. A file error throws, as a selection does. A session error stays with that session.
// closes: the close marks of the handbook (closeMarks of claude-code/cuts.ts). Every read of a claude-code/2 session
// that knows its handbook passes them, so a session closed by hand ends at its mark. The other readers ignore them.
export async function listed(input: SavedInput, path: string, closes?: CloseMark[]): Promise<Array<{ path: string; selection?: Selected; error?: unknown }>> {
  if (input.adapter === "claude-code/3") {
    await inLocation(input, splitCutPath(expand(path)).file);
    const live = await readConversation(path, input.project);
    if (!live.record.records.some(mainMessage)) return [];
    return [{ path: live.record.file, selection: { record: live.record, source: adapterByName(input.adapter).toSource(live.record), target: live.record.file } }];
  }
  if (input.adapter !== "claude-code/2") return [{ path, selection: await selected(input, path) }];
  await inLocation(input, path);
  return (await readClaudeCuts(expand(path), input.project, closes)).map(item => {
    try { if (item.error) throw item.error; return { path: item.path, selection: cutSelection(input, item.cut!) }; }
    catch (error) { return { path: item.path, error }; }
  });
}

export async function selected(input: SavedInput, path: string, closes?: CloseMark[]): Promise<Selected> {
  if (input.adapter === "claude-code/3") {
    const item = (await listed(input, path, closes))[0]?.selection;
    if (!item) throw new Error("This conversation has no new work messages.");
    return item;
  }
  if (input.adapter === "claude-code/2") {
    await inLocation(input, splitCutPath(expand(path)).file);
    return cutSelection(input, await readClaudeCut(expand(path), input.project, closes));
  }
  const location = await realpath(input.location);
  const target = await realpath(expand(path));
  if (input.layout === "record" ? target !== location : dirname(target) !== location) {
    throw new Error("Select a session from the session folder of the reader.");
  }
  const record = await readRecord(target);
  // A record folder must not redirect its record file outside that folder.
  const file = await realpath(record.file);
  if ((await stat(target)).isDirectory() && dirname(file) !== target) throw new Error("The record file is outside its session folder.");
  const source = Source.parse(adapterByName(input.adapter).toSource(record));
  if ([".", ".."].includes(source.id.replace(/[^A-Za-z0-9._-]/g, "_"))) throw new Error("The reader gave an unsafe session ID.");
  return { record, source, target };
}


export const editPath = (instance: string, input: string, target: string) => resolve(existingInstance(instance).root, "source-edits", hash([input, target]) + ".json");
// The fingerprint of a session for its saved source edit: the input, the record, and the source of the reader. A move
// of the session folder changes it (gcontext relocate, src/readers/relocate.ts).
export async function sourceFingerprint(instance: string, input: SavedInput, path: string) {
  const { record, source: fullSource, target } = await selected(input, path, await closeMarks(instance));
  const conversation = input.adapter === "claude-code/3" ? await conversationProgress(instance, record) : undefined;
  const source = conversation?.source ?? fullSource;
  return { record, target, source, conversation, fingerprint: hash({ input: located(input), target, record, source }) };
}
export async function preview(body: unknown): Promise<Preview> {
  return (await inspectSource(body)).view;
}

// The preview of one session: its source with a saved edit, its revision, its rules, and its last capture. recordPath:
// the path that a capture reads, the session path of claude-code/2 or the record file.
export async function inspectSource(body: unknown): Promise<{ view: Preview; fingerprint: string; brief: string; recordPath: string }> {
  const request = Selection.parse(body);
  const input = await savedInput(request.instance, request.input);
  const { record, target, source, conversation, fingerprint } = await sourceFingerprint(request.instance, input, request.path);
  const progress = conversation ?? (finalSessionReader(input.adapter) ? await sessionProgress(request.instance, input.adapter, record) : undefined);
  const title = titleFor(input.adapter, record);
  // The rules text of the extraction: rules.md without its Writing section (state/rules.ts). The lines are the lines of
  // the extraction: the drop lines start with the lines of gcontext (extraction/gcontext-rules.ts).
  // A handbook of Start a handbook with no rules yet: the preview shows the source with no lines of the handbook. Its
  // capture refuses (capture-flow.ts, NO_RULES).
  const rules = hasRules(request.instance);
  const brief = rules ? parseRules(await readFile(existingInstance(request.instance).rules, "utf8")).brief : "";
  const lines = extractionLines(rules ? checkedBrief(brief) : { keep: [], ban: [] });
  const file = editPath(request.instance, input.id, target);
  let saved = existsSync(file) ? JSON.parse(await readFile(file, "utf8")) as { fingerprint: string; source: Source; revision: string } : null;
  if (conversation && saved && saved.fingerprint !== fingerprint) {
    const current = new Set(source.paragraphs.map(part => part.origin));
    // A saved edit of an earlier range remains in that capture. It does not block new messages.
    if (conversation.hasPending === false || saved.source.paragraphs.every(part => !current.has(part.origin))) saved = null;
  }
  if (saved && saved.fingerprint !== fingerprint) throw new Error("The record or the reader output changed. A saved source edit of this session no longer fits it.");
  const effective = saved ? editedSource(source, saved.source) : source;
  const revision = hash({ fingerprint, brief, edit: saved?.revision });
  return { fingerprint, brief, recordPath: target, view: { source: effective, original: source, edited: !!saved, revision, adapter: input.adapter, ...lines, ...(title && { title }),
    ...(requestFor(input.adapter, record) && { request: true as const }), ...(senderFor(input.adapter, record) && { sender: senderFor(input.adapter, record)! }),
    previous: progress ? progress.previous : await previous(request.instance, source.id, input.adapter, true),
    ...(progress && { packageState: progress.state, packageLabel: progress.label }) } };
}


// A source edit belongs to the adapter and location. A discard mark of another record must not make it stale.
export const located = ({ discarded: _marks, ...input }: SavedInput) => input;

