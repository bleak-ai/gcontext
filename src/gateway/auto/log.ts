// gcontext log: the captures of a handbook, newest first: the title, the time, the state, the lines of each file, what
// was dropped, and the tokens. It reads the capture folders, the change records (an undone capture), and the marks of the
// local automatic capture (a failure with no capture folder). A line of gcontext remember has a row too. No model call, no write.
import { localCapture } from "../state/local.js";
import { projects } from "../../local/registry.js";
import { queued, results } from "../../local/recent.js";
import { shared } from "../../local/messages.js";
import { label, resultState } from "../../local/result-log.js";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { additionLink, captureId, proposalErrors, titleOfCapture } from "../capture-flow.js";
import { captureRecords, rememberedLines, type Change } from "../edit/changes.js";
import { lineCounts } from "../edit/line-counts.js";
import { lockHolder } from "../state/lock.js";
import { existingInstance, rawSettings } from "../state/paths.js";
import { MAX_TRIES, settled, waiting, workerRuns, type AutoMark } from "./marks.js";

const DROPPED = 3, TEXT = 100, SHOWN = 10;
const json = <T>(file: string): T | undefined => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return undefined; } };
const text = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return null; } };
const line = (value: string) => { const one = value.replace(/\s+/g, " ").trim(); return one.length > TEXT ? `${one.slice(0, TEXT - 3)}...` : one; };
// Older captures saved internal diagnostics as free text. Keep readable reasons and omit technical details.
const technical = /\b(?:jev|instance|piece|unit|trace|addition|shortlist|ledger|inbox|package)s?\b/i;
const reason = (text: string) => technical.test(text) ? shared("problem-other") : line(text);
const lines = (file: { path: string; added: number; removed: number }) => `${file.path} ${[file.added || !file.removed ? `+${file.added}` : "", file.removed ? `-${file.removed}` : ""].filter(Boolean).join(" ")}`;
const when = (iso: string) => {
  const at = new Date(iso), two = (n: number) => String(n).padStart(2, "0");
  return Number.isNaN(at.getTime()) ? "unknown time    " : `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}`;
};

const again = (mark: AutoMark) => `  try ${mark.tries} of ${MAX_TRIES}${mark.tries < MAX_TRIES ? ", runs again at the next start of Claude Code in the project" : ", no try left"}`;

type Entry = { time: string; text: string };
type Status = { status?: string; changed?: string[]; written?: string[]; removed?: string[]; left_out?: Array<{ file: string; text: string }> };
type Units = { discards?: Array<{ what?: string; reason?: string | null; line?: string | null }> };

function captureEntry(instance: string, dir: string, records: Map<string, Change>, marks: AutoMark[]): Entry | undefined {
  const paths = existingInstance(instance), id = captureId(instance, dir);
  const trace = json<{ startedAt?: string; status?: string; error?: string; stoppedAfter?: string }>(join(dir, "trace.json"));
  const link = additionLink(dir);
  const holder = lockHolder(paths.lock);
  const runs = holder?.trace === id || ["waiting", "running"].includes(link?.status ?? "") && (!!holder || workerRuns(paths.root));
  // The folder of a capture that died before its first stage ended, or one that has no proposal and no result.
  if (!trace && !runs && !link) return undefined;
  const record = records.get(id);
  const status = json<Status>(join(dir, "addition/status.json"));
  // The files as the Accept changed them, or as the proposal changes them.
  const named = status?.status === "accepted" ? [...status.written ?? status.changed ?? [], ...status.removed ?? []] : status?.status === "proposed" || status?.status === "rejected" ? status.changed ?? [] : [];
  const state = runs ? "runs now"
    : record?.undone ? "undone"
    // The words of the start line (line.ts). A review can mark every part Bad: then the proposal changed files, and Accept none.
    : link?.status === "accepted" ? (named.length ? "accepted" : link.changed ? "accepted, nothing written" : "nothing new for the handbook")
    : link?.status === "proposed" ? `waits for Accept: gcontext accept ${instance} ${id}`
    : link?.status === "rejected" ? "rejected"
    : link?.status === "no-change" ? `no change${link.stopReason && !technical.test(link.stopReason) ? ": " + line(link.stopReason) : ""}`
    : link?.status === "failed" ? `failed: ${reason(link.error ?? "no reason")}`
    : link ? "failed: The capture stopped before its end."
    : trace?.status === "failed" ? `failed: ${reason(trace.error ?? "no reason")}` : "stopped";
  const side = (name: string, path: string) => text(join(dir, "addition", name, path));
  const files = record?.lines ?? named.map((path) => ({ path, ...lineCounts(side("before", path), side("after", path)) }));
  const dropped = [
    ...(json<Units>(join(dir, "units.json"))?.discards ?? []).map((item) => `${line(item.what ?? "")}${item.line ? ` (${item.line})` : item.reason ? ` (${line(item.reason)})` : ""}`),
    ...(status?.left_out ?? []).map((part) => `${line(part.text.split("\n")[0] ?? "")} (${part.file}, marked Bad in the review)`),
  ];
  // A part of the proposal that did not apply. A failed proposal says its error in its state.
  const errors = link?.status === "failed" ? [] : proposalErrors(dir);
  const measures = text(join(dir, "measures.md"));
  const local = localCapture(rawSettings(paths.root));
  const tokens = measures?.split("\n").flatMap(item => {
    if (/^Jev tokens:/.test(item)) return /\([1-9]\d* calls?\)/.test(item) ? [item.replace("Jev tokens", "Small model tokens")] : [];
    if (/^(Tokens|Claude tokens|Small model tokens):/.test(item)) return [local ? item.replace(/^Claude tokens:/, "Tokens:") : item];
    return [];
  }).join(", ");
  return { time: trace?.startedAt ?? "", text: [
    `${when(trace?.startedAt ?? "")}  ${titleOfCapture(dir) ?? id}`,
    `  ${state}`,
    ...marks.filter((mark) => mark.dir === id).map(again),
    ...(files.length ? [`  ${files.map(lines).join(", ")}`] : []),
    ...(dropped.length ? [`  dropped ${dropped.length}:`, ...dropped.slice(0, DROPPED).map((item) => `    ${item}`), ...(dropped.length > DROPPED ? [`    and ${dropped.length - DROPPED} more`] : [])] : []),
    ...(errors.length ? [`  not written ${errors.length}:`, ...errors.slice(0, DROPPED).map((item) => `    ${reason(item)}`), ...(errors.length > DROPPED ? [`    and ${errors.length - DROPPED} more`] : [])] : []),
    `  ${tokens || "tokens: not measured, the capture ended before its proposal"}`,
  ].join("\n") };
}

export function captureLog(instance: string, all: boolean): string {
  const paths = existingInstance(instance);
  const records = new Map(captureRecords(instance).map((change) => [change.capture ?? "", change]));
  const entries: Entry[] = [], marks = waiting(paths.root).filter((mark) => mark.tries && mark.error);
  const project = projects().find(p => p.name === instance);
  const localSessions = new Set<string>();
  if (project) {
    for (const end of queued(project)) localSessions.add(end.id);
    for (const receipt of results(project)) {
      localSessions.add(receipt.id);
      const changed = records.get(receipt.capture)?.lines ?? [];
      const detail = [resultState(receipt), ...changed.map(lines), receipt.error,
        ...(receipt.left.length ? [label("left", { n: receipt.left.length }), ...receipt.left] : []),
        receipt.tokens !== undefined ? shared("log-tokens", { n: receipt.tokens }) : undefined];
      entries.push({ time: receipt.time, text: [when(receipt.time) + "  " + receipt.title, ...detail.filter(Boolean).map(s => "  " + s)].join("\n") });
    }
  }
  if (existsSync(paths.traces)) for (const session of readdirSync(paths.traces, { withFileTypes: true })) {
    if (!session.isDirectory() || localSessions.has(session.name)) continue;
    for (const name of readdirSync(join(paths.traces, session.name))) {
      if (!/^(capture|rerun)-/.test(name)) continue;
      const entry = captureEntry(instance, join(paths.traces, session.name, name), records, marks);
      if (entry) entries.push(entry);
    }
  }
  // The marks of the automatic capture that failed with no capture folder.
  for (const mark of settled(paths.root)) if (mark.state === "failed" && !mark.dir) entries.push({ time: mark.ended, text: `${when(mark.ended)}  ${mark.session}\n  failed: ${reason(mark.why ?? "no reason")}\n  ${mark.tries} tries, not tried again until the session has new messages` });
  for (const mark of marks) if (!mark.dir) entries.push({ time: mark.tried ?? mark.at, text: `${when(mark.tried ?? mark.at)}  ${mark.session}\n  failed: ${reason(mark.error!)}\n${again(mark)}` });
  for (const item of rememberedLines(instance)) entries.push({ time: item.time, text: `${when(item.time)}  remembered: ${line(item.line)}\n  ${item.undone ? "undone" : "written"}\n  ${lines(item.lines)}` });
  entries.sort((a, b) => b.time.localeCompare(a.time));
  if (!entries.length) return `No capture in ${instance} yet.`;
  const shown = all ? entries : entries.slice(0, SHOWN);
  return [...shown.map((entry) => entry.text), ...(entries.length > shown.length ? [`${entries.length - shown.length} older: gcontext log ${instance} --all`] : [])].join("\n\n");
}
