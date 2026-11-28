import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { basename, resolve } from "node:path";
import type { AdapterInput, RecordLine } from "../../gateway/contracts/connection.js";
import { Source, type Paragraph } from "../../gateway/contracts/source.js";
import { existingInstance, sessionKey } from "../../gateway/state/paths.js";
import { inOffWindow, readSettings, startsBefore } from "../../gateway/state/settings.js";
import { promptFile } from "../../gateway/prompt.js";
import type { PackageProgress, CaptureLink } from "../capture-selection.js";
import { defineAdapter } from "../define.js";
import { handbookReads } from "./reads.js";
import { claudeLoad } from "./load/index.js";
import { readRecord } from "../record.js";
import { readInputs, type SavedInput } from "../inputs.js";
import { cacheCode, fileKey, readCache, writeCache } from "../file-cache.js";
import { messagesSource } from "./adapter.js";
import { closeMarks, readClaudeCuts, readTranscript, splitCutPath, timeOf, type CloseMark } from "./cuts.js";
import { insideProject } from "./records.js";
import { noPrompt } from "./no-prompt.js";
import { titleOf } from "./title.js";

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const object = (value: unknown) => value as Record<string, unknown>;
// Summary text repeats earlier work. It must neither become new work nor reset the idle timer.
// Lines that Claude Code adds itself are not messages of the person (the maintainer, 2026-11-17: "let's go with the solution
// for now"): isMeta (loaded skill texts, command caveats, image placeholders) and task notifications
// (origin.kind "task-notification"). They use the flags of the record, never the text.
// The ways it can fail, written before the code:
//  1. A paste of the person is removed: a paste is typed (origin.kind "human", no isMeta), so it stays.
//  2. A typed message is removed: only isMeta true or a task-notification origin leaves.
//  3. The agent answer after a notification is removed: the rule reads only user lines.
//  4. A removed line counts as not captured, so the session never completes: progress, the row cache, and the source
//     all use this one filter, so a removed line is in none of them.
const addedByClaudeCode = (event: Record<string, unknown>) =>
  event.type === "user" && (event.isMeta === true || object(event.origin ?? {}).kind === "task-notification");
export function mainMessage(line: RecordLine): boolean {
  const event = object(line.value);
  return !!event && event.isSidechain !== true && event.isCompactSummary !== true && event.isVisibleInTranscriptOnly !== true
    && (event.type === "user" || event.type === "assistant") && !addedByClaudeCode(event);
}
const contentHash = (line: RecordLine) => {
  const event = object(line.value);
  return digest([event.sessionId, event.type, event.timestamp, event.message]);
};
const messageId = (line: RecordLine) => typeof object(line.value).uuid === "string" ? String(object(line.value).uuid) : contentHash(line);
export const originOf = (part: Paragraph) => part.origin.split(".message.content")[0]!;
export const conversationSource = (record: AdapterInput): Source => messagesSource({ ...record, records: record.records.filter(mainMessage) });
export const claudeConversationAdapter = defineAdapter({
  name: "claude-code/3", about: promptFile(new URL("./conversation-about.md", import.meta.url))(), toSource: conversationSource, handbookReads,
}, { guide: "src/readers/claude-code/", title: titleOf, load: claudeLoad });

export async function readConversation(path: string, project?: string) {
  const file = await realpath(splitCutPath(path).file);
  const { bytes, lines } = await readTranscript(file);
  const record: AdapterInput = { id: basename(file, ".jsonl"), file, assets: [],
    records: lines.flatMap(line => line.value === undefined ? [] : [{ origin: `${basename(file)}#${line.index + 1}`, value: line.value }]) };
  const messages = record.records.filter(mainMessage);
  const folders = [...new Set(messages.flatMap(line => typeof object(line.value).cwd === "string" ? [String(object(line.value).cwd)] : []))];
  if (project && messages.length) {
    if (!folders.length || folders.some(folder => !insideProject(folder, project) && !folder.split("/").includes(basename(resolve(project))))) {
      throw new Error("This conversation has messages outside this project. Check its source before capture.");
    }
  }
  return { record, bytes, folders, branches: [...new Set(messages.flatMap(line => typeof object(line.value).gitBranch === "string" ? [String(object(line.value).gitBranch)] : []))] };
}

// The revision of the main messages of a conversation: the row cache keys on it.
const revision = (record: AdapterInput) => digest(record.records.filter(mainMessage).map(contentHash));

type Capture = CaptureLink & { time: string; complete: boolean; settled: boolean; superseded: boolean; next?: string; source?: Source; record?: AdapterInput };
// The messages of a complete capture that its source holds, each as [message ID, short content hash]. The progress
// compares them with the messages of the record.
type Covered = Array<[string, string]>;

// The context of one listing (the session rows of the viewer, gcontext inbox, the maps of the viewer). It reads the
// marks, the close marks, since, and the names of the trace folders once for the listing, not once for each row. With
// it, the covered messages of a complete capture come from the cache of its copy (coveredOf), so a row does not parse
// the copy of the session again.
export type ListContext = { inputs: SavedInput[]; closes: CloseMark[]; before: ReturnType<typeof startsBefore>; traces: () => Promise<string[]> };
export async function listContext(instance: string): Promise<ListContext> {
  let names: Promise<string[]> | undefined;
  const traces = existingInstance(instance).traces;
  return { inputs: await readInputs(instance), closes: await closeMarks(instance), before: startsBefore(readSettings(instance)),
    traces: () => names ??= existsSync(traces) ? readdir(traces) : Promise.resolve([]) };
}

// The covered messages of a capture, from its source.json and its copy of the session.
function coveredIn(source: Source, record: AdapterInput): Covered {
  const origins = new Set(source.paragraphs.map(originOf));
  return record.records.filter(line => mainMessage(line) && origins.has(line.origin)).map(line => [messageId(line), shortHash(line)]);
}
// The covered messages of a capture through the cache <state folder>/cache/captures/. A capture folder does not change
// after its capture. The key holds the size and the times of both files, so a change reads them again.
async function coveredOf(instance: string, dir: string, filename: string): Promise<Covered> {
  const sourceFile = resolve(dir, "source.json"), copy = resolve(dir, "session", filename);
  const key = { kind: "covered", code: cacheCode(), dir, filename, source: fileKey(await stat(sourceFile)), copy: fileKey(await stat(copy)) };
  const file = resolve(existingInstance(instance).root, "cache", "captures", digest([dir, filename]).slice(0, 32) + ".json");
  const cached = await readCache<Covered>(file, key);
  if (Array.isArray(cached) && cached.every(pair => Array.isArray(pair) && typeof pair[0] === "string" && typeof pair[1] === "string")) return cached;
  const covered = coveredIn(Source.parse(JSON.parse(await readFile(sourceFile, "utf8"))), await readRecord(copy));
  await writeCache(file, key, covered);
  return covered;
}

// Read only the history folders for this conversation. Old /2 captures keep their files and IDs. With a list context,
// the names of the trace folders come from the context, and the covered messages from the cache.
async function history(instance: string, id: string, filename: string, context?: ListContext): Promise<{ captures: Capture[]; covered: Map<Capture, Covered> }> {
  const paths = existingInstance(instance);
  const covered = new Map<Capture, Covered>();
  if (!context && !existsSync(paths.traces)) return { captures: [], covered };
  const folders = (context ? await context.traces() : await readdir(paths.traces)).filter(name => name === sessionKey(id) || name.startsWith(`${id}-`) && /^\d{8}T\d{6}Z$/.test(name.slice(id.length + 1)));
  const captures: Capture[] = [];
  for (const folder of folders) for (const name of await readdir(resolve(paths.traces, folder))) {
    if (!/^(capture|rerun)-/.test(name)) continue;
    const dir = resolve(paths.traces, folder, name);
    // A capture that runs has no trace.json until its first stage ends. It is not history yet. The viewer reads the
    // preview every 2 s while a capture runs, so this read must not fail.
    if (!existsSync(resolve(dir, "trace.json"))) continue;
    const trace = JSON.parse(await readFile(resolve(dir, "trace.json"), "utf8"));
    if (!["claude-code/2", "claude-code/3"].includes(trace.adapter)) continue;
    if (trace.session !== id && !(trace.adapter === "claude-code/2" && trace.session?.startsWith(`${id}-`))) continue;
    const statusFile = resolve(dir, "addition/status.json");
    const addition = existsSync(statusFile) ? JSON.parse(await readFile(statusFile, "utf8")) : undefined;
    // A capture whose proposal failed (addition status "failed") does not take the session, also when its extraction is
    // done: the command says "it stays new", and no retry covers a failed Write.
    const complete = addition?.status !== "failed" && (trace.status === "done" || trace.stages?.some((stage: {name: string; status: string}) => stage.name === "extraction" && stage.status === "done")
      || ["proposed", "accepted", "rejected", "no-change"].includes(addition?.status));
    const settled = ["accepted", "rejected", "no-change"].includes(addition?.status) || !addition && complete;
    let next: string | undefined;
    for (const file of ["review/change.json", "index-retry.json"]) if (existsSync(resolve(dir, file))) {
      const link = JSON.parse(await readFile(resolve(dir, file), "utf8"));
      next = link.rerun ?? link.next;
    }
    const item: Capture = { dir, status: trace.status, stoppedAfter: trace.stoppedAfter, error: trace.error,
      time: trace.startedAt ?? "", complete, settled, superseded: false, next };
    if (complete && context) covered.set(item, await coveredOf(instance, dir, filename));
    else if (complete) {
      item.source = Source.parse(JSON.parse(await readFile(resolve(dir, "source.json"), "utf8")));
      item.record = await readRecord(resolve(dir, "session", filename));
      covered.set(item, coveredIn(item.source, item.record));
    }
    captures.push(item);
  }
  for (const item of captures) item.superseded = !!captures.find(child => child.dir === item.next && child.complete);
  return { captures: captures.sort((a, b) => b.time.localeCompare(a.time) || b.dir.localeCompare(a.dir, undefined, { numeric: true })), covered };
}

// The facts of a conversation that its progress reads: the source ID, the record file, the revision of a close, and
// for each main message in record order its ID, its short content hash, its origin, its time, and its count of source
// parts. sessions: the claude-code/2 sessions of the file, for the old discard and delete marks of one session. The
// record gives them (factsOf), or the row cache gives them with no read of the record (src/readers/row-cache.ts).
export type MessageFact = { id: string; hash: string; origin: string; time: number | null; parts: number };
export type ConversationFacts = {
  sourceId: string; file: string; revision: string; messages: MessageFact[];
  sessions: (closes: CloseMark[]) => Promise<Array<{ name: string; ids: string[] }>>;
};
// The content hash of a message, cut to 32 hex characters: the progress only compares two of them.
const shortHash = (line: RecordLine) => contentHash(line).slice(0, 32);
// The count of source parts of each main message, by its origin.
export function partsByOrigin(source: Source): Map<string, number> {
  const counts = new Map<string, number>();
  for (const part of source.paragraphs) counts.set(originOf(part), (counts.get(originOf(part)) ?? 0) + 1);
  return counts;
}
export function factsOf(record: AdapterInput, source: Source): ConversationFacts {
  const parts = partsByOrigin(source);
  const messages = record.records.filter(mainMessage).map(line => ({ ...messageFact(line), origin: line.origin, time: timeOf(line.value), parts: parts.get(line.origin) ?? 0 }));
  return { sourceId: source.id, file: record.file, revision: revision(record), messages, sessions: async (closes) =>
    (await readClaudeCuts(record.file, undefined, closes)).flatMap(cut => cut.cut ? [{ name: basename(cut.path), ids: cut.cut.record.records.filter(mainMessage).map(messageId) }] : []) };
}
// The ID and the short content hash of a main message, for the row cache.
export const messageFact = (line: RecordLine) => ({ id: messageId(line), hash: shortHash(line) });
// The revision that a close mark of the conversation holds.
export const closeRevision = revision;

// The progress of a conversation from its facts. pending: the origins of the main messages that are not captured yet,
// or undefined for a problem. parts: the count of source parts of the pending messages.
// No time decides it: one conversation is one session for as
// long as it lasts, and its state is always done. A capture takes the messages that no capture took yet; the client
// says when a conversation is ready, with a ready mark.
export type ConversationState = PackageProgress & { hasPending?: boolean; discarded?: boolean; deleted?: boolean; pending?: Set<string>; parts?: number };
export async function progressOf(instance: string, facts: ConversationFacts, _at = new Date(), context?: ListContext): Promise<ConversationState> {
  const messages = facts.messages;
  const state = "done" as const;
  const { captures, covered: lines } = await history(instance, facts.sourceId, basename(facts.file), context);
  const current = new Map(messages.map(line => [line.id, line.hash]));
  if (current.size !== messages.length) throw new Error("The conversation has repeated message IDs. Check its source before capture.");
  const covered = new Set<string>();
  for (const item of captures.filter(item => item.complete)) {
    for (const [key, hash] of lines.get(item) ?? []) {
      if (current.get(key) !== hash) return { state, label: "problem", previous: item,
        reason: "A message from an earlier capture changed or is missing. Restore the original transcript before capture." };
      covered.add(key);
    }
  }
  // Preserve old discard and delete choices for individual /2 cuts without hiding later work.
  const capturedCount = covered.size;
  const inputs = context?.inputs ?? await readInputs(instance);
  const marks = inputs.flatMap(input => [...input.discarded ?? [], ...input.deleted ?? []]).filter(mark => mark.startsWith(basename(facts.file) + "#"));
  const deletedMarks = new Set(inputs.flatMap(input => input.deleted ?? []));
  const deletedMessages = new Set<string>();
  if (marks.length) for (const cut of await facts.sessions(context?.closes ?? await closeMarks(instance))) {
    if (marks.includes(cut.name)) for (const id of cut.ids) {
      covered.add(id);
      if (deletedMarks.has(cut.name)) deletedMessages.add(id);
    }
  }
  const before = context ? context.before : startsBefore(readSettings(instance));
  const pending = new Set(messages.filter(line => !covered.has(line.id) && !before(line.time ? new Date(line.time).toISOString() : undefined)).map(line => line.origin));
  const parts = messages.reduce((sum, line) => sum + (pending.has(line.origin) ? line.parts : 0), 0);
  const unresolved = captures.find(item => item.complete && !item.settled && !item.superseded);
  if (unresolved) return { state, label: "captured", previous: unresolved, hasPending: !!parts, pending, parts };
  // Do not link an accepted old range as the result of the new range.
  const failed = captures.find(item => !item.complete && !item.superseded);
  const latestComplete = captures.find(item => item.complete);
  const previous = parts ? (failed && (!latestComplete || captures.indexOf(failed) < captures.indexOf(latestComplete)) ? failed : undefined) : captures[0];
  return { state, label: !parts ? "captured" : "new", previous,
    hasPending: !!parts, discarded: !parts && capturedCount === 0 && marks.length > 0,
    deleted: messages.every(line => deletedMessages.has(line.id)), pending, parts };
}

// The source of the pending messages, with the earlier messages as context. With no pending part: the whole source.
export function pendingSource(source: Source, pendingOrigins: Set<string>, excludedContext = new Set<string>()): Source {
  const pending = source.paragraphs.filter(part => pendingOrigins.has(originOf(part)));
  // Earlier messages explain short replies. They are separate from the new extraction source.
  const lastPending = pending.at(-1)?.index ?? 0;
  const context: Paragraph[] = [];
  let size = 0;
  for (const part of source.paragraphs.filter(part => part.index < lastPending && !pendingOrigins.has(originOf(part)) && !excludedContext.has(originOf(part))).reverse()) {
    if (size + part.text.length > 24_000) break;
    context.unshift(part); size += part.text.length;
  }
  return pending.length ? Source.parse({ ...source, paragraphs: pending, ...(context.length && { context }) }) : source;
}

export async function conversationProgress(instance: string, record: AdapterInput, at = new Date()): Promise<PackageProgress & { source: Source; hasPending?: boolean; discarded?: boolean; deleted?: boolean }> {
  const source = conversationSource(record);
  const facts = factsOf(record, source);
  const { pending, parts: _parts, ...progress } = await progressOf(instance, facts, at);
  if (!pending) return { ...progress, source };
  const off = inOffWindow(readSettings(instance));
  const excluded = new Set(facts.messages.filter((item) => off(item.time === null ? undefined : new Date(item.time).toISOString())).map((item) => item.origin));
  const own = pendingSource(source, pending, excluded);
  return { ...progress, source: progress.hasPending && noPrompt(record.records.filter(line => mainMessage(line) && pending.has(line.origin))) ? Source.parse({ ...own, noPrompt: true }) : own };
}
