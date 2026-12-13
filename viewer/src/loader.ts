// The loader. It is the only code that knows the file shapes of a capture trace.
// It reads through an injected Reader, so the same code runs in the browser (fetch) and in Node (fs).
// Every count on the page comes from here, and every count comes from the files.
// A capture of a handbook instance (src/gateway/) has two stages: the extraction, and the addition to the
// handbook. The extraction stops the capture (trace.json says stopped after extract); the server then writes the proposal
// in addition/ of the capture folder. units.json holds the pieces and one flat list of discards; a piece refused by the
// gateway rules is a discard whose reason starts with "Refused by the gateway rules".
//
//   <traces>/<session>/capture-<time>/  trace.json, before/, session/, source.json, units.json, calls/NN-<step>.json
//   <traces>/<session>/capture-<time>/addition/  status.json, changes.diff, operations.json, measures.json,
//                                                 pieces/NN-<piece id>/, before/, after/, facts.json,
//                                                 description.json (the legacy title and description of an old capture)
import type { AdditionReview, FactLine } from "../server/contract.js";

export type Entry = { name: string; isDirectory: boolean };
// The stoppedAfter of a capture that the user stopped (USER_STOP of src/gateway/extraction/trace.ts).
export const USER_STOP = "user";
// The lock of an instance folder, <instance>/lock: { pid, time, trace } of the gcontext workflow, and alive, which
// says if the process of pid still runs. trace is null until the capture folder opens. A lock that is not JSON
// yet (half written) gives null fields and alive true. See capture-progress.ts.
export type LockState = { pid: number | null; time: string | null; trace: string | null; alive: boolean };
export interface Reader {
  // null when the folder does not exist.
  list(path: string): Promise<Entry[] | null>;
  // null when the file does not exist.
  read(path: string): Promise<string | null>;
  // null when the instance folder has no lock.
  lock(instanceDir: string): Promise<LockState | null>;
}

// ---------- small readers of unknown values ----------

type Obj = Record<string, unknown>;
const isObj = (value: unknown): value is Obj => !!value && typeof value === "object" && !Array.isArray(value);
const obj = (value: unknown): Obj => (isObj(value) ? value : {});
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const str = (value: unknown): string | null => (typeof value === "string" ? value : null);
const num = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const strs = (value: unknown): string[] => arr(value).filter((item): item is string => typeof item === "string");

export const join = (...parts: string[]): string => parts.join("/").replace(/\/+/g, "/");
export const baseName = (path: string): string => path.replace(/\/+$/, "").split("/").pop() ?? path;
export const firstLine = (text: string): string => (text.split("\n").find((line) => line.trim() !== "") ?? "").trim();
const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

// The order the words are listed in: the types of the pieces. A word not in this list comes after, in the order of the files.
const KIND_ORDER = ["fact", "decision", "rule", "open", "outcome"];
function countBy(values: string[]): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  const rank = (key: string) => (KIND_ORDER.includes(key) ? KIND_ORDER.indexOf(key) : KIND_ORDER.length);
  return [...counts.entries()].map(([key, count]) => ({ key, count })).sort((a, b) => rank(a.key) - rank(b.key));
}
const countText = (counts: { key: string; count: number }[]): string => counts.map((item) => `${item.count} ${item.key}`).join(", ");

type JsonFile = { present: boolean; value: unknown; problem: string | null };
async function readJson(reader: Reader, path: string): Promise<JsonFile> {
  const text = await reader.read(path);
  if (text === null) return { present: false, value: null, problem: null };
  try {
    return { present: true, value: JSON.parse(text), problem: null };
  } catch {
    return { present: true, value: null, problem: `${baseName(path)} is not valid JSON` };
  }
}

// The time in a folder name: capture-2026-10-17T13-05-00 gives 2026-10-17T13:05:00.
export function folderTime(name: string): string | null {
  const match = /(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})/.exec(name);
  return match ? `${match[1]}T${match[2]}:${match[3]}:${match[4]}` : null;
}
export function clock(iso: string | null): string {
  if (!iso) return "";
  const match = /T(\d{2}):(\d{2})/.exec(iso);
  return match ? `${match[1]}:${match[2]}` : iso;
}
export function day(iso: string | null): string {
  if (!iso) return "";
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(iso);
  return match ? `${match[1]} ${match[2]}:${match[3]}` : iso;
}
export function duration(ms: number | null): string {
  if (ms === null) return "";
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const minutes = Math.floor(ms / 60_000);
  return `${minutes}m ${Math.round((ms % 60_000) / 1000)}s`;
}
export const shortDuration = (ms: number | null): string => (ms === null ? "" : ms < 60_000 ? `${Math.round(ms / 1000)} s` : duration(ms));

// ---------- the result of a capture on the handbook path ----------

// The addition of a capture as a summary reads it: addition/status.json. changed: the files of the proposal.
// nothing: a request with no related line in the fact index: no model call, "nothing to change".
export type AdditionSummary = { status: string; changed: string[]; error: string | null; at: string | null; phase?: string | null; nothing?: boolean; stopReason?: string | null };
const REFUSED = "Refused by the gateway rules";

// The tone of a result word: ok (green), bad (red), warn (amber), new (blue), faint.
export type ResultTone = "ok" | "bad" | "warn" | "new" | "faint";
// The result of a capture in plain words, from its status and its addition. The Sessions row, the History row, the
// instance row, and the capture switcher say the same words.
//   proposal to review   the proposal waits for Accept or Reject
//   accepted, 8 files    the files are in the handbook
//   rejected             the handbook did not change
//   no pieces            the extraction kept nothing, so there is nothing to add
//   failed               the extraction or the addition failed
//   running              the lock names the capture
//   stopped by the user  the user stopped it before the addition
export function resultWords(capture: { status: string; stoppedAfter: string | null; pieces: number | null; addition: AdditionSummary | null }): { word: string; tone: ResultTone } {
  const { addition } = capture;
  if (capture.status === "running") return { word: "running", tone: "warn" };
  if (addition) {
    if (addition.status === "superseded") return { word: "previous proposal", tone: "faint" };
    if (addition.status === "no-change") return { word: addition.stopReason || (addition.nothing ? "nothing to change" : "no change"), tone: "ok" };
    if (addition.status === "proposed") return { word: "proposal to review", tone: "new" };
    if (addition.status === "accepted") return { word: addition.changed.length ? `accepted, ${plural(addition.changed.length, "file", "files")}` : "accepted, no change", tone: "ok" };
    if (addition.status === "rejected") return { word: "rejected", tone: "faint" };
    if (addition.status === "failed") return { word: "failed", tone: "bad" };
    if (addition.status === "running" || addition.status === "waiting") return { word: "running", tone: "warn" };
  }
  if (capture.status === "failed") return { word: "failed", tone: "bad" };
  if (capture.stoppedAfter === USER_STOP) return { word: "stopped by the user", tone: "faint" };
  if (capture.pieces === 0) return { word: "no pieces", tone: "faint" };
  if (capture.status === "stopped") return { word: "no proposal", tone: "faint" };
  return { word: capture.status, tone: "faint" };
}

async function readAdditionSummary(reader: Reader, dir: string): Promise<AdditionSummary | null> {
  const [status, ruleChange] = await Promise.all([readJson(reader, join(dir, "addition", "status.json")), readJson(reader, join(dir, "review", "change.json"))]);
  if (!status.present) return null;
  const value = obj(status.value);
  return { status: ruleChange.present ? "superseded" : str(value.status) ?? "unknown", changed: strs(value.changed), error: str(value.error), at: str(value.at), ...(value.nothing === true && { nothing: true }), stopReason: str(value.stopReason) };
}

// ---------- instances and sessions ----------

export type CaptureSummary = {
  dir: string; name: string; title: string | null; time: string | null; startedAt: string | null;
  status: string; instance: string | null;
  // A capture that stopped with --to only: the step of the last call that ran. "extract" on the handbook path.
  stoppedAfter: string | null;
  // The name of the first stage that failed. null when no stage failed.
  failedStage: string | null;
  // The count of pieces in units.json, null when the file is missing. The count of call files in calls/.
  pieces: number | null; calls: number;
  // The count of parts in source.json, null when the file is missing.
  sourceParts: number | null;
  // The addition of the capture, null when the capture folder has no addition/.
  addition: AdditionSummary | null;
  // The worker of automatic capture made it: automatic.json of the capture folder (automaticOf of
  // src/gateway/ready/marks.ts), with the reason word of the mark and its agent. null for a capture by hand.
  automatic: { reason: string; agent: string } | null;
};
export type SessionSummary = {
  session: string; dir: string; started: string | null;
  captures: CaptureSummary[]; failed: number; last: CaptureSummary | null;
  // The name is the title of the last capture, else its first message.
  name: string | null;
};
// dir is the traces folder of the instance. name is the instance name from trace.json, else the folder name.
// toReview: the count of captures whose proposal waits for Accept or Reject.
export type InstanceSummary = {
  dir: string; name: string; exists: boolean; sessions: SessionSummary[];
  lastSession: SessionSummary | null; lastTime: string | null; lastStatus: string | null; toReview: number;
};

async function captureSummary(reader: Reader, dir: string, name: string): Promise<CaptureSummary> {
  const [trace, units, callEntries, source, addition, description, automaticFile] = await Promise.all([
    readJson(reader, join(dir, "trace.json")), readJson(reader, join(dir, "units.json")), reader.list(join(dir, "calls")),
    readJson(reader, join(dir, "source.json")), readAdditionSummary(reader, dir), readJson(reader, join(dir, "addition", "description.json")),
    readJson(reader, join(dir, "automatic.json")),
  ]);
  const summary = obj(trace.value);
  const oldDescription = obj(description.value);
  const automatic = obj(automaticFile.value);
  return {
    dir, name, title: str(oldDescription.title) ?? str(summary.title), time: folderTime(name), startedAt: str(summary.startedAt) ?? folderTime(name),
    status: str(summary.status) ?? (trace.present ? "unknown" : "no trace.json"),
    instance: str(summary.instance), stoppedAfter: str(summary.stoppedAfter),
    failedStage: str(arr(summary.stages).map(obj).find((stage) => stage.status === "failed")?.name),
    pieces: units.present ? arr(obj(units.value).pieces).length : null,
    sourceParts: source.present ? arr(obj(source.value).paragraphs).length : null,
    calls: (callEntries ?? []).filter((entry) => !entry.isDirectory && entry.name.endsWith(".json")).length,
    addition,
    automatic: automaticFile.present && str(automatic.reason) && str(automatic.agent) ? { reason: str(automatic.reason)!, agent: str(automatic.agent)! } : null,
  };
}

// The name of a session: the first message of the last capture.
const cut = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);
// The first message: the first line of the first user part of a source.json value that is not a caveat of the host
// (a part that starts with "<"), else of part 0, cut to 72 characters. null when there is none.
function firstMessage(source: unknown): string | null {
  const parts = arr(obj(source).paragraphs).map(obj);
  const user = parts.find((part) => str(part.kind) === "user" && !(str(part.text) ?? "").trimStart().startsWith("<"));
  const line = firstLine(str((user ?? parts[0])?.text) ?? "");
  return line ? cut(line, 72) : null;
}

export async function loadSession(reader: Reader, traces: string, session: string): Promise<SessionSummary> {
  const dir = join(traces, session);
  const entries = (await reader.list(dir)) ?? [];
  const folders = entries.filter((entry) => entry.isDirectory).map((entry) => entry.name).sort();
  const captures = (await Promise.all(folders.filter((name) => name.startsWith("capture-") || name.startsWith("rerun-")).map((name) => captureSummary(reader, join(dir, name), name))))
    .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? "") || a.name.localeCompare(b.name));
  const last = captures[captures.length - 1] ?? null;
  const times = captures.map((capture) => capture.startedAt).filter((time): time is string => !!time).sort();
  return {
    session, dir, started: folderTime(session) ?? times[0] ?? null, captures,
    failed: captures.filter((capture) => capture.status === "failed").length, last,
    // A source with no user part has no first message: the session folder name stands in.
    name: last?.title ?? (last ? firstMessage((await readJson(reader, join(last.dir, "source.json"))).value) : null) ?? session,
  };
}

// One row of History: one capture folder, with its result on the handbook path and the files it changed.
export type HistoryRow = { session: SessionSummary; capture: CaptureSummary; result: { word: string; tone: ResultTone }; files: string[]; toReview: boolean };

// The rows of History, newest first. running: the folder of a capture that runs now; it is the running row, not a row here.
export function historyRows(instance: InstanceSummary, running: string | null = null): HistoryRow[] {
  const at = (capture: CaptureSummary) => capture.startedAt ?? capture.time ?? "";
  const same = (a: string, b: string) => a.replace(/\/+$/, "") === b.replace(/\/+$/, "");
  const rows = instance.sessions.flatMap((session) => session.captures
    .filter((capture) => !(running && same(capture.dir, running)))
    .map((capture): HistoryRow => ({
      session, capture, result: resultWords(capture), files: capture.addition?.changed ?? [], toReview: capture.addition?.status === "proposed",
    })));
  return rows.sort((a, b) => at(b.capture).localeCompare(at(a.capture)) || b.capture.name.localeCompare(a.capture.name));
}

// One instance: its traces folder, with one session folder for each session.
export async function loadInstance(reader: Reader, traces: string): Promise<InstanceSummary> {
  const entries = await reader.list(traces);
  if (entries === null) return { dir: traces, name: baseName(traces), exists: false, sessions: [], lastSession: null, lastTime: null, lastStatus: null, toReview: 0 };
  const ids = entries.filter((entry) => entry.isDirectory).map((entry) => entry.name).sort();
  const sessions = await Promise.all(ids.map((session) => loadSession(reader, traces, session)));
  const instance = sessions.flatMap((session) => session.captures).find((capture) => capture.instance)?.instance;
  const byTime = [...sessions].sort((a, b) => (a.last?.startedAt ?? a.started ?? "").localeCompare(b.last?.startedAt ?? b.started ?? ""));
  const lastSession = byTime[byTime.length - 1] ?? null;
  return {
    dir: traces, name: instance ?? baseName(traces), exists: true, sessions, lastSession,
    lastTime: lastSession ? lastSession.last?.startedAt ?? lastSession.started : null,
    lastStatus: lastSession?.last ? resultWords(lastSession.last).word : null,
    toReview: sessions.flatMap((session) => session.captures).filter((capture) => capture.addition?.status === "proposed").length,
  };
}

// ---------- one capture: the records ----------

// One part of the source, for every adapter. The contract name paragraphs stays until the rename of the contracts.
// kind: the word of the adapter for the part, shown as data. null when the part has none.
export type Paragraph = { index: number; kind: string | null; text: string; firstLine: string; at: string | null; origin: string | null };
export type ExcludedGroup = { rule: string; origins: string[]; types: string };
// One quote of a piece, with the index of the part of the source that holds it. part is null when no part holds it.
export type Quote = { text: string; part: number | null };
// line: the ID of the keep line of the gateway rules the piece serves. null for a piece given by code.
export type PieceRec = {
  id: string; text: string; firstLine: string; type: string | null; line: string | null; use: string | null;
  // from: the quotes as units.json has them. quotes: the same quotes, each with the part that holds it, found in source.json.
  from: string[]; quotes: Quote[]; raw: unknown;
};
// line: the ID of the ban, or null when no ban fits. Then reason says why it is not a piece. refused: the gateway code
// check refused the piece (src/gateway/extraction/evidence.ts), and reason says the rule.
// from: the quotes of the discard as units.json has them; [] for a discard of an older capture. quotes: the same quotes,
// each with the part that holds it.
export type Discard = { what: string; line: string | null; reason: string | null; refused: boolean; from: string[]; quotes: Quote[] };
// The lines of the gateway rules: a keep line says what a piece is, a ban says what never enters.
// units.json#lines holds them. The viewer never parses rules.md.
export type BriefLine = { id: string; text: string };
export type BriefLines = { keep: BriefLine[]; ban: BriefLine[] };
export type CallView = {
  file: string; call: number | null; step: string; pieceIds: string[] | null; startedAt: string | null; durationMs: number | null;
  // system: the full system prompt the model saw. null for a call file that holds only its size.
  model: string | null; error: string | null; system: string | null; prompt: string | null; hasAnswer: boolean; answer: unknown;
  text: string | null; usage: unknown; raw: unknown;
  // The tokens of the call, from usage. null when the record has no usage.
  tokensIn: number | null; tokensOut: number | null;
  // A call that answered from a recorded call file, with no model call.
  recorded: boolean;
};
// One stage of trace.json, the capture summary, as the file has it.
export type TraceStage = { name: string; status: string; durationMs: number | null; calls: number | null; summary: string };

// ---------- one capture: the steps ----------

// running and waiting: the steps of a capture that runs now (loadCapture with running).
export type StepStatus = "done" | "failed" | "not reached" | "running" | "waiting";
export type Block = { label: string; value: unknown };
export type StepView = {
  id: string; number: string; name: string;
  // "model" steps have calls. "code" steps have none.
  mode: "model" | "code";
  status: StepStatus; error: string | null;
  durationMs: number | null; calls: CallView[];
  in: string; out: string; outAmber: boolean;
  // Shown under the list of a model step that has no answer to read.
  note: string | null;
  result: StepResult;
  input: Block[]; reasoning: Block[]; raw: Block[];
};

export type StepResult =
  | { kind: "source"; paragraphs: Paragraph[]; excluded: ExcludedGroup[] }
  | { kind: "kept"; pieces: PieceRec[] }
  | { kind: "addition"; addition: AdditionView }
  | { kind: "none" };

// One stage of the capture as the page shows it: the extraction (with the source inside, as step 1.1) or the addition.
export type Stage = {
  id: "extraction" | "addition"; title: string; status: string; durationMs: number | null; steps: StepView[];
  // One line instead of steps: "not reached", or an error with no step to hold it.
  line: { text: string; status: string } | null;
};

// One operation of the addition for one piece (src/gateway/proposal/operations.ts): add,
// update, supersede, or new_file. file: the file it changes; null for an update or a supersede until the review of the
// server names it from the ledger. id: the fact id of an update or a supersede. text: the new text.
export type AdditionOperation = { op: string; file: string | null; id: string | null; text: string | null };
// What the addition did with one piece: its summary in the words of the call, its errors, and its operations.
export type AdditionPiece = { id: string; summary: string | null; errors: string[]; operations: AdditionOperation[] };
// One file of the proposal: its path under the handbook, its part of changes.diff, and its counts of lines added and removed.
export type AdditionFile = { path: string; diff: string; added: number; removed: number; before?: string | null; after?: string | null };
// The proposal of a capture of a handbook instance: the files of addition/ in the capture folder.
export type AdditionView = {
  phase?: string | null;
  status: string; error: string | null; at: string | null; rejectionReason?: string | null;
  // acceptNote: what Accept did when the handbook changed during the review (accept_note of status.json).
  acceptNote?: string | null;
  // changed: the files of the proposal, from status.json. files: the same files with the diff of each.
  changed: string[]; files: AdditionFile[]; diff: string;
  summary: string; errors: string[]; pieces: AdditionPiece[];
  // The count of the pieces/ folders: the pieces that have their addition call so far.
  piecesDone: number;
  calls: number | null; seconds: number | null; tokens: number | null;
  // A steps capture: the Jev calls and tokens apart from the
  // Claude ones, from measures.json. null for a two-call capture.
  jevCalls: number | null; jevTokens: number | null;
  // The changed files that are new: status.json has no hash of them at the proposal.
  created: string[];
  // A request with no related line in the fact index: no model call, "Nothing to change".
  nothing?: boolean;
};

// The legacy addition/description.json of an old capture. New captures save their title in trace.json and have no
// description or notes. Old notes still show where the new words of an operation came from.
export type DescriptionNote = { piece: string; operation: number; from: string; text: string };
export type DescriptionView = {
  title: string | null; description: string | null; notes: DescriptionNote[]; error: string | null; at: string | null;
  seconds: number | null; tokens: number | null; model: string | null;
};

export type CaptureView = {
  provider: string | null;
  // The addition of the capture, null when the capture folder has no addition/.
  addition: AdditionView | null;
  // The legacy description, null for a new capture and for an old capture with no addition/description.json.
  description: DescriptionView | null;
  dir: string; name: string; title: string | null; session: string; id: string; instance: string | null; adapter: string | null;
  // A capture with --to that stopped: the step of the last call that ran. "extract" on the handbook path, "user" for a stop of the user.
  stoppedAfter: string | null;
  startedAt: string | null; durationMs: number | null; status: string; error: string | null;
  // The first message of source.json, cut to 72 characters. null when there is none.
  firstMessage: string | null;
  // The stages of trace.json. stages: the two stages with their steps, as the page shows them.
  traceStages: TraceStage[]; files: string[]; problems: string[];
  stages: Stage[];
  source: { paragraphs: Paragraph[]; excluded: ExcludedGroup[] } | null;
  // units.json#pieces and units.json#discards, one flat list. discards is null when units.json is missing.
  pieces: PieceRec[]; discards: Discard[] | null;
  // units.json#lines. null when units.json is missing or has no lines.
  lines: BriefLines | null;
  calls: CallView[];
  rawFiles: { trace: unknown; source: unknown; units: unknown };
};

// The search of one quote in the source, the same rule as quotePart of src/gateway/extraction/capture.ts:
// whitespace and case folded. The index of the first part of the source that holds the quote, or null
// when no part holds it. Both give the same part.
const fold = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase();
export function quotePart(paragraphs: { index: number; text: string }[], quote: string): number | null {
  const wanted = fold(quote);
  if (!wanted) return null;
  return paragraphs.find((paragraph) => fold(paragraph.text).includes(wanted))?.index ?? null;
}

// paragraphs: the parts of the source to search the quotes in.
function readPiece(raw: unknown, paragraphs: { index: number; text: string }[]): PieceRec | null {
  const value = obj(raw);
  const id = str(value.id);
  if (!id) return null;
  const text = str(value.text) ?? "";
  const from = strs(value.from);
  return {
    id, text, firstLine: firstLine(text), type: str(value.type), line: str(value.line), use: str(value.use),
    from, quotes: from.map((quote) => ({ text: quote, part: quotePart(paragraphs, quote) })), raw,
  };
}

function readCall(file: string, raw: unknown): CallView {
  const value = obj(raw);
  const fromName = /^\d+-(.+)\.json$/.exec(file)?.[1] ?? file;
  return {
    file, call: num(value.call), step: str(value.step) ?? fromName, pieceIds: Array.isArray(value.pieceIds) ? strs(value.pieceIds) : null, startedAt: str(value.startedAt), durationMs: num(value.durationMs),
    model: str(value.model), error: str(value.error), system: str(value.system), prompt: str(value.prompt),
    hasAnswer: value.answer !== undefined && value.answer !== null, answer: value.answer ?? null,
    text: str(value.text), usage: value.usage ?? null, raw, ...tokens(value.usage), recorded: value.recorded === true,
  };
}

// The usage names its tokens in two ways: prompt_tokens and completion_tokens, or input_tokens and output_tokens.
function tokens(raw: unknown): { tokensIn: number | null; tokensOut: number | null } {
  const usage = obj(raw);
  if (isObj(usage.first) || isObj(usage.retry)) {
    const attempts = [tokens(usage.first), tokens(usage.retry)];
    const sum = (key: "tokensIn" | "tokensOut") => attempts.some((item) => item[key] !== null) ? attempts.reduce((total, item) => total + (item[key] ?? 0), 0) : null;
    return { tokensIn: sum("tokensIn"), tokensOut: sum("tokensOut") };
  }
  return {
    tokensIn: num(usage.prompt_tokens) ?? num(usage.input_tokens) ?? num(usage.promptTokens) ?? num(usage.inputTokens),
    tokensOut: num(usage.completion_tokens) ?? num(usage.output_tokens) ?? num(usage.completionTokens) ?? num(usage.outputTokens),
  };
}

// The time of some calls: the sum of their durations. null when no call has a duration.
const sumDuration = (calls: CallView[]): number | null =>
  calls.some((call) => call.durationMs !== null) ? calls.reduce((sum, call) => sum + (call.durationMs ?? 0), 0) : null;
const callBlocks = (calls: CallView[]): Block[] => calls.map((call) => ({ label: `calls/${call.file}`, value: call.raw }));
const promptBlocks = (calls: CallView[]): Block[] =>
  calls.length ? calls.map((call) => ({ label: `prompt of calls/${call.file}`, value: call.prompt ?? "the call record has no prompt" })) : [{ label: "no call record", value: "no call file for this step" }];
const answerBlocks = (calls: CallView[]): Block[] =>
  calls.length ? calls.map((call) => ({ label: `answer of calls/${call.file}`, value: call.hasAnswer ? call.answer : call.error ? `no answer: ${call.error}` : "the call record has no answer" })) : [{ label: "no call record", value: "no call file for this step" }];

// ---------- one capture: the load ----------

// running: the lock names this capture folder, so the capture runs now (capture-progress.ts). The status of the capture
// is then "running", and its steps are done, running, or waiting (plans/sessions-any-rows.md, D36).
export async function loadCapture(reader: Reader, dir: string, options: { running?: boolean } = {}): Promise<CaptureView> {
  const name = baseName(dir);
  const sessionId = baseName(dir.replace(/\/+$/, "").split("/").slice(0, -1).join("/"));
  const problems: string[] = [];
  const [entries, traceFile, sourceFile, unitsFile, callEntries, sessionEntries, addition, description] = await Promise.all([
    reader.list(dir), readJson(reader, join(dir, "trace.json")), readJson(reader, join(dir, "source.json")),
    readJson(reader, join(dir, "units.json")), reader.list(join(dir, "calls")), reader.list(join(dir, "session")), readAddition(reader, dir),
    readDescription(reader, dir),
  ]);
  if (entries === null) throw new Error("Cannot find the capture folder.");
  for (const file of [traceFile, sourceFile, unitsFile]) if (file.problem) problems.push(file.problem);
  const files = entries.map((entry) => (entry.isDirectory ? `${entry.name}/` : entry.name)).sort();

  // The calls, in their order.
  const callFiles = (callEntries ?? []).filter((entry) => !entry.isDirectory && entry.name.endsWith(".json")).map((entry) => entry.name).sort();
  const calls: CallView[] = [];
  for (const file of callFiles) {
    const record = await readJson(reader, join(dir, "calls", file));
    if (record.problem) problems.push(`calls/${record.problem}`);
    calls.push(readCall(file, record.value));
  }
  calls.sort((a, b) => (a.call ?? 0) - (b.call ?? 0) || a.file.localeCompare(b.file));

  // The capture summary, trace.json.
  const summary = obj(traceFile.value);
  const traceStages: TraceStage[] = arr(summary.stages).map(obj).map((stage) => ({
    name: str(stage.name) ?? "?", status: str(stage.status) ?? "?", durationMs: num(stage.durationMs), calls: num(stage.calls), summary: str(stage.summary) ?? "",
  }));
  const traceExtraction = traceStages.find((item) => item.name === "extraction") ?? null;
  const status = str(summary.status) ?? "unknown";
  const error = str(summary.error);

  // The source.
  const sourceRaw = obj(sourceFile.value);
  const paragraphs: Paragraph[] = arr(sourceRaw.paragraphs).map(obj).map((item, position) => {
    const text = str(item.text) ?? "";
    return { index: num(item.index) ?? position, kind: str(item.kind), text, firstLine: firstLine(text), at: str(item.at), origin: str(item.origin) };
  });
  const excluded: ExcludedGroup[] = arr(sourceRaw.excluded).map(obj).map((item) => {
    const origins = strs(item.origins);
    const types = countBy(origins.map((origin) => /\.([a-z0-9]+)$/i.exec(origin)?.[1] ?? "no type")).map((type) => `${type.count} .${type.key}`).join(", ");
    return { rule: str(item.rule) ?? "no rule", origins, types };
  });
  const source = sourceFile.present ? { paragraphs, excluded } : null;

  // The pieces of this capture and the discards, one flat list.
  const unitsRaw = obj(unitsFile.value);
  const pieces = arr(unitsRaw.pieces).map((item) => readPiece(item, paragraphs)).filter((item): item is PieceRec => !!item);
  const discards: Discard[] | null = unitsFile.present
    ? arr(unitsRaw.discards).map(obj).map((item) => {
      const reason = str(item.reason);
      const from = strs(item.from);
      return {
        what: str(item.what) ?? "", line: str(item.line), reason, refused: !!reason && reason.startsWith(REFUSED),
        from, quotes: from.map((quote) => ({ text: quote, part: quotePart(paragraphs, quote) })),
      };
    })
    : null;
  const linesRaw = isObj(unitsRaw.lines) ? unitsRaw.lines : null;
  const readLines = (value: unknown): BriefLine[] => arr(value).map(obj).map((item) => ({ id: str(item.id) ?? "?", text: str(item.text) ?? "" }));
  const lines: BriefLines | null = linesRaw ? { keep: readLines(linesRaw.keep), ban: readLines(linesRaw.ban) } : null;

  const capture: CaptureView = {
    provider: str(summary.provider), addition, description,
    dir, name, title: description?.title ?? str(summary.title), session: str(summary.session) ?? sessionId, id: str(summary.id) ?? `${sessionId}/${name}`, instance: str(summary.instance), adapter: str(summary.adapter),
    stoppedAfter: str(summary.stoppedAfter),
    startedAt: str(summary.startedAt) ?? folderTime(name), durationMs: num(summary.durationMs), status, error, firstMessage: firstMessage(sourceFile.value), traceStages, files, problems,
    stages: [], source, pieces, discards, lines, calls,
    rawFiles: { trace: traceFile.value, source: sourceFile.value, units: unitsFile.value },
  };
  if (!traceFile.present && !options.running) problems.push("trace.json is missing");

  const extraction = extractionStage(capture, traceExtraction, sessionEntries);
  if (options.running) capture.status = "running";
  capture.stages = [extraction, additionStage(capture, extraction, traceExtraction, !!options.running)];
  return capture;
}

// ---------- the addition of a handbook instance ----------

// The parts of changes.diff, one for each file: the lines from "diff --git a/before/<path> b/after/<path>" to the next.
export function splitDiff(diff: string): AdditionFile[] {
  const files: AdditionFile[] = [];
  let current: AdditionFile | null = null;
  const lines = diff.split("\n");
  for (const line of lines) {
    const head = /^diff --git a\/(?:before\/|after\/)?(.+?) b\/(?:after\/|before\/)?(.+)$/.exec(line);
    if (head) {
      current = { path: head[2] ?? head[1] ?? "?", diff: "", added: 0, removed: 0 };
      files.push(current);
      continue;
    }
    if (!current) continue;
    if (line.startsWith("+") && !line.startsWith("+++")) current.added += 1;
    else if (line.startsWith("-") && !line.startsWith("---")) current.removed += 1;
    current.diff += (current.diff ? "\n" : "") + line;
  }
  return files;
}

// One operation as operations.json has it. An operation with a fact id and no file gets its file from the review of the server.
function readOperation(raw: unknown): AdditionOperation {
  const value = obj(raw);
  return { op: str(value.op) ?? "?", file: str(value.file), id: str(value.id), text: str(value.text) ?? str(value.new_text) };
}

async function readAddition(reader: Reader, dir: string): Promise<AdditionView | null> {
  const [status, changes, operations, measures, pieceFolders, ruleChange] = await Promise.all([
    readJson(reader, join(dir, "addition", "status.json")), reader.read(join(dir, "addition", "changes.diff")),
    readJson(reader, join(dir, "addition", "operations.json")), readJson(reader, join(dir, "addition", "measures.json")),
    reader.list(join(dir, "addition", "pieces")), readJson(reader, join(dir, "review", "change.json")),
  ]);
  if (!status.present) return null;
  const value = obj(status.value);
  const ops = obj(operations.value);
  const measured = obj(measures.value);
  const diff = changes ?? "";
  const before = obj(value.before);
  const split = splitDiff(diff);
  const files = await Promise.all([...new Set([...strs(value.changed), ...split.map((file) => file.path)])].map(async (path): Promise<AdditionFile> => {
    const file = split.find((file) => file.path === path) ?? { path, diff: "", added: 0, removed: 0 };
    // Read only saved snapshots under addition/. Never use the current handbook as the capture's prior state.
    const relative = path && !path.startsWith("/") && !path.includes("\\") && path.split("/").every((part) => part && part !== "." && part !== "..");
    if (!relative) return { ...file, before: null, after: null };
    const [oldText, newText] = await Promise.all([reader.read(join(dir, "addition", "before", path)), reader.read(join(dir, "addition", "after", path))]);
    return { ...file, before: oldText, after: newText };
  }));
  return {
    status: ruleChange.present ? "superseded" : str(value.status) ?? "unknown", phase: str(value.phase), error: str(value.error), at: str(value.at), rejectionReason: str(value.rejection_reason), acceptNote: str(value.accept_note), changed: strs(value.changed), files, diff,
    summary: str(ops.summary) ?? "", errors: strs(ops.errors),
    pieces: arr(ops.pieces).map(obj).map((piece) => ({ id: str(piece.label) ?? "?", summary: str(piece.summary), errors: strs(piece.errors), operations: arr(piece.operations).map(readOperation) })),
    piecesDone: (pieceFolders ?? []).filter((entry) => entry.isDirectory).length,
    calls: num(measured.calls), seconds: num(measured.seconds), tokens: num(measured.tokens),
    jevCalls: measured.path === "steps" ? num(measured.jev_calls) : null, jevTokens: measured.path === "steps" ? num(measured.jev_tokens) : null,
    created: strs(value.changed).filter((path) => before[path] === null),
    ...(value.nothing === true && { nothing: true }),
  };
}

async function readDescription(reader: Reader, dir: string): Promise<DescriptionView | null> {
  const file = await readJson(reader, join(dir, "addition", "description.json"));
  if (!file.present) return null;
  const value = obj(file.value);
  const notes = arr(value.notes).map(obj).flatMap((note) => {
    const piece = str(note.piece);
    const operation = num(note.operation);
    const text = str(note.text);
    return piece && operation !== null && text ? [{ piece, operation, from: str(note.from) ?? "source", text }] : [];
  });
  return {
    title: str(value.title), description: str(value.description), notes, error: file.problem ?? str(value.error), at: str(value.at),
    seconds: num(value.seconds), tokens: num(value.tokens), model: str(value.model),
  };
}

// The addition with the files of its operations as the review of the server names them (the action addition-review).
export function withReview(addition: AdditionView, review: { pieces: { id: string; operations: AdditionOperation[] }[] }): AdditionView {
  return {
    ...addition,
    pieces: addition.pieces.map((piece) => {
      const known = review.pieces.find((item) => item.id === piece.id);
      return known ? { ...piece, operations: piece.operations.map((operation, index) => ({ ...operation, file: operation.file ?? known.operations[index]?.file ?? null })) } : piece;
    }),
  };
}

// The pieces that changed a file of the proposal, in the order of the pieces.
export const piecesOfFile = (addition: AdditionView, path: string): AdditionPiece[] =>
  addition.pieces.filter((piece) => piece.operations.some((operation) => operation.file === path));
// The pieces with no operation: the handbook already held them, or the call made no change.
export const piecesWithNoChange = (addition: AdditionView): AdditionPiece[] => addition.pieces.filter((piece) => !piece.operations.length);

// The second stage of a capture of a handbook instance: one step, the change to the handbook, with the diff of the
// proposal and its accept. The capture stops after the extraction, then the server writes the proposal in addition/.
// While the lock names the capture, the step runs; it waits while the extraction runs. With no addition/ the stage is
// not reached: an older capture, a failed extraction, or a stop of the user.
function additionStage(capture: CaptureView, extraction: Stage, traceExtraction: TraceStage | null, running: boolean): Stage {
  const addition = capture.addition;
  const step = baseStep("addition", "2", "the change to the handbook", "model");
  const extracting = running && traceExtraction?.status !== "done";
  if (running) {
    // The extraction runs: the source is read first, then the extract call. The addition waits.
    const waiting = (item: StepView): StepView => ({ ...notReached(item), status: "waiting" });
    const live = (item: StepView): StepView => ({ ...notReached(item), status: "running", calls: item.calls, durationMs: item.durationMs });
    if (extracting) {
      const read = !!capture.source;
      capture.stages[0] = { ...extraction, status: "running", line: null, steps: extraction.steps.map((item) => item.id === "source" ? (read ? item : live(item)) : read ? live(item) : waiting(item)) };
    }
  }
  if (!addition) {
    const byUser = capture.stoppedAfter === USER_STOP;
    const text = extraction.status === "failed" ? "not reached: the extraction failed" : byUser ? "not reached: the user stopped the capture" : "not reached";
    return { id: "addition", title: "proposal", status: "not reached", durationMs: null, steps: [notReached(step)], line: { text, status: "not reached" } };
  }
  const status: StepStatus = extracting || addition.status === "waiting" ? (running ? "waiting" : "not reached")
    : addition.status === "running" ? (running ? "running" : "failed")
    : addition.status === "failed" ? "failed" : "done";
  step.status = status;
  step.error = status === "failed" ? addition.error ?? "the proposal did not end" : null;
  step.durationMs = addition.seconds === null ? null : addition.seconds * 1000;
  step.in = `${plural(capture.pieces.length, "piece", "pieces")} of the extraction, the handbook`;
  if (status === "done") {
    step.out = `${addition.status}: ${plural(addition.changed.length, "file", "files")} changed by ${plural(addition.pieces.filter((piece) => piece.operations.length).length, "piece", "pieces")}`;
    step.result = { kind: "addition", addition };
  } else if (status === "running") step.out = addition.phase === "index" ? "Updating index" : `${addition.piecesDone} of ${plural(capture.pieces.length, "piece", "pieces")}`;
  step.raw = [
    { label: "addition/status.json", value: { status: addition.status, changed: addition.changed, at: addition.at, error: addition.error } },
    { label: "addition/operations.json", value: { summary: addition.summary, errors: addition.errors, pieces: addition.pieces } },
  ];
  // A stopped capture of a handbook instance stopped by design after the extraction: its end is the addition.
  if (!running && (status === "done" || status === "failed")) {
    capture.status = status === "done" ? "done" : "failed";
    if (status === "failed") capture.error = step.error;
  }
  return { id: "addition", title: "proposal", status, durationMs: step.durationMs, steps: [step], line: null };
}

function notReached(step: StepView): StepView {
  return { ...step, status: "not reached", error: null, out: "", in: "", note: null, result: { kind: "none" }, input: [], reasoning: [], raw: [] };
}
function baseStep(id: string, number: string, name: string, mode: "model" | "code"): StepView {
  return {
    id, number, name, mode, status: "done", error: null, durationMs: null, calls: [], in: "", out: "", outAmber: false, note: null,
    result: { kind: "none" }, input: [], reasoning: [], raw: [],
  };
}

// ---------- stage 1, the extraction ----------

// The extraction has two steps: 1.1 the source and 1.2 what was kept. The gateway rules are not a step: the capture page
// shows them as their own page, from units.json#lines. The discards are not a step: they are the Discarded filter of 1.2.
function extractionStage(capture: CaptureView, stage: TraceStage | null, sessionEntries: Entry[] | null): Stage {
  const { source, pieces, discards, calls } = capture;
  const paragraphs = source?.paragraphs ?? [];
  const extractCalls = calls.filter((call) => call.step === "extract");

  // 1.1 the source: a code step of the extraction stage. It shows no time: trace.json times the whole
  // stage, not the source. Its status comes from the files: done when source.json exists, failed when
  // the extraction stage failed and source.json is missing.
  const s1 = baseStep("source", "1.1", "the source", "code");
  s1.in = "the session of the reader";
  if (source) {
    const excludedCount = source.excluded.reduce((sum, group) => sum + group.origins.length, 0);
    s1.out = `${paragraphs.length} read. ${plural(excludedCount, "file", "files")} left out by the reader.`;
    s1.result = { kind: "source", paragraphs, excluded: source.excluded };
    s1.input = [{ label: "the files of session/", value: (sessionEntries ?? []).map((entry) => ({ file: `session/${entry.name}${entry.isDirectory ? "/" : ""}` })) }];
    s1.reasoning = [{ label: "the rules of the reader", value: source.excluded.map((group) => ({ rule: group.rule, excluded: group.origins.length })) }];
    s1.raw = [{ label: "source.json", value: capture.rawFiles.source }];
  } else if (stage?.status === "failed") {
    s1.status = "failed";
    s1.error = capture.error ?? "the extraction failed before source.json";
  } else {
    s1.out = "source.json is missing";
    s1.outAmber = true;
  }

  // 1.2 what was kept: the model step of the extract calls. Its time is the time of the extract calls,
  // not the time of the whole stage. Its raw files hold the pieces, the discards, and the lines of the rules.
  const s2 = baseStep("kept", "1.2", "what was kept", "model");
  // A source-only capture stops after the source, with no extract call and no units.json.
  if (capture.status === "stopped" && capture.stoppedAfter === "source") return finishExtraction([s1, notReached(s2)], stage);
  s2.calls = extractCalls;
  s2.durationMs = sumDuration(extractCalls);
  s2.in = "the source, the index files of the handbook, the rules";
  s2.input = promptBlocks(extractCalls);
  s2.reasoning = answerBlocks(extractCalls);
  const units = obj(capture.rawFiles.units);
  s2.raw = [
    ...callBlocks(extractCalls), { label: "units.json#pieces", value: units.pieces ?? null },
    ...(discards ? [{ label: "units.json#discards", value: units.discards ?? null }] : []),
    ...(capture.lines ? [{ label: "units.json#lines", value: units.lines ?? null }] : []),
  ];
  const failed = s1.status !== "done" || stage?.status === "failed" || (!discards && extractCalls.some((call) => call.error));
  if (failed) {
    s2.status = s1.status === "failed" ? "not reached" : "failed";
    const errors = extractCalls.map((call) => call.error).filter((item): item is string => !!item);
    s2.error = capture.error ?? errors[errors.length - 1] ?? "the extraction failed";
    if (errors.length) s2.error += `. ${plural(errors.length, "call", "calls")} with an error: ${errors.join("; ")}`;
  } else if (!discards) {
    s2.out = "units.json is missing";
    s2.outAmber = true;
  }
  if (s2.status !== "done" || !discards) return finishExtraction([s1, s2], stage);
  // The quotes: each one found in the source, or not. A quote not found does not fail the step: it needs a look.
  const quotes = pieces.flatMap((piece) => piece.quotes);
  const notFound = quotes.filter((quote) => quote.part === null).length;
  const refused = discards.filter((item) => item.refused).length;
  s2.out = `${plural(pieces.length, "piece", "pieces")}${pieces.length ? `: ${countText(countBy(pieces.map((piece) => piece.type ?? "no type")))}` : ""}. ${plural(discards.length, "discard", "discards")}${refused ? `, ${refused} refused by the rules` : ""}`;
  if (quotes.length) s2.out += `. ${plural(quotes.length, "quote", "quotes")}, ${notFound} not found in the source`;
  s2.outAmber = notFound > 0;
  s2.result = { kind: "kept", pieces };
  s2.reasoning = [
    ...s2.reasoning,
    // Only old captures have a use: since 2026-11-15 the extraction asks for none.
    ...(pieces.some((piece) => piece.use) ? [{ label: "the use of each piece", value: pieces.map((piece) => ({ id: piece.id, type: piece.type, line: piece.line, use: piece.use })) }] : []),
    { label: "each discard with its drop line, or its reason when no drop line fits", value: discards.map((item) => ({ what: item.what, drop: item.line, reason: item.reason })) },
  ];
  if (extractCalls.length && !extractCalls.some((call) => call.hasAnswer)) s2.note = "the call record has no answer. The table comes from units.json.";
  return finishExtraction([s1, s2], stage);
}

function finishExtraction(steps: StepView[], stage: TraceStage | null): Stage {
  const status = steps.some((step) => step.status === "failed") ? "failed" : stage?.status ?? "done";
  return { id: "extraction", title: "extraction", status, durationMs: stage?.durationMs ?? null, steps, line: null };
}

// ---------- one piece ----------

export type PieceView = {
  id: string; piece: PieceRec | null;
  // "From the source": each quote with the part that holds it and the kind of the part. part and kind are null for a quote not found.
  quotes: (Quote & { kind: string | null })[];
  // The keep line of the piece. text is null when units.json#lines does not hold the line.
  line: { id: string; text: string | null } | null;
  // What the addition did with the piece. null when the capture has no addition, or the addition does not name the piece.
  addition: AdditionPiece | null;
  raw: Block[];
};

export function pieceView(capture: CaptureView, id: string): PieceView {
  const piece = capture.pieces.find((item) => item.id === id) ?? null;
  const line = piece?.line ? { id: piece.line, text: capture.lines?.keep.find((item) => item.id === piece.line)?.text ?? null } : null;
  const quotes = (piece?.quotes ?? []).map((quote) => ({ ...quote, kind: capture.source?.paragraphs.find((item) => item.index === quote.part)?.kind ?? null }));
  const addition = capture.addition?.pieces.find((item) => item.id === id) ?? null;
  const raw: Block[] = [];
  if (piece) raw.push({ label: "units.json, the piece", value: piece.raw });
  if (addition) raw.push({ label: "addition/operations.json, the piece", value: addition });
  return { id, piece, quotes, line, addition, raw };
}

// ---------- the overview: the measures ----------

// All the tokens of one call, as the addition counts them (src/models/measures.ts, total):
// input, cache write, cache read, and output. null when the usage has none.
function allTokens(raw: unknown): number | null {
  const usage = obj(raw);
  const add = (values: (number | null)[]) => (values.some((value) => value !== null) ? values.reduce((sum: number, value) => sum + (value ?? 0), 0) : null);
  if (isObj(usage.first) || isObj(usage.retry)) return add([allTokens(usage.first), allTokens(usage.retry)]);
  const { tokensIn, tokensOut } = tokens(usage);
  return add([tokensIn, tokensOut, num(usage.cache_creation_input_tokens), num(usage.cache_read_input_tokens)]);
}

// The time, the calls, and the tokens of a capture. A legacy description call is included when it exists. null when
// no step has a measure.
// jev: the Jev calls and tokens of a steps capture, apart from the Claude calls and tokens. null for a two-call capture.
export type CaptureMeasures = { seconds: number; calls: number; tokens: number; jev: { calls: number; tokens: number } | null };
export function captureMeasures(capture: CaptureView): CaptureMeasures | null {
  const extraction = capture.traceStages.find((stage) => stage.name === "extraction")?.durationMs ?? sumDuration(capture.calls);
  const steps = [
    { seconds: extraction === null ? null : extraction / 1000, calls: capture.calls.length, tokens: capture.calls.reduce((sum, call) => sum + (allTokens(call.usage) ?? 0), 0) },
    ...(capture.addition && capture.addition.calls !== null ? [{ seconds: capture.addition.seconds, calls: capture.addition.calls, tokens: capture.addition.tokens ?? 0 }] : []),
    ...(capture.description?.seconds != null ? [{ seconds: capture.description.seconds, calls: 1, tokens: capture.description.tokens ?? 0 }] : []),
  ];
  if (!steps.some((step) => step.calls || step.seconds !== null)) return null;
  return {
    seconds: steps.reduce((sum, step) => sum + (step.seconds ?? 0), 0),
    calls: steps.reduce((sum, step) => sum + step.calls, 0),
    tokens: steps.reduce((sum, step) => sum + step.tokens, 0),
    jev: capture.addition && capture.addition.jevTokens !== null ? { calls: capture.addition.jevCalls ?? 0, tokens: capture.addition.jevTokens } : null,
  };
}

// ---------- the overview: side by side ----------

// The overview reads the source from top to bottom, and next to each sentence it shows what the sentence did to the
// handbook (the overview redo of the third iteration, option A). sideBySide builds that model from the capture and the review
// of the server (the action addition-review: the lines of each operation). The page only renders it.

// What a sentence did. change: an operation that applied, with its old line and its new lines, the line before an add,
// and the note of the end step. lost: an operation that did not apply, with why and its text. same: a piece with no
// operation, with the lines of the handbook that its summary names. also: another sentence of a piece whose effects are
// on the sentence of its first quote. ban, drop, and refused: a discard by a ban, with no ban, or by the gateway rules.
export type SideEffect =
  | { kind: "change"; piece: string; op: string; file: string | null; newFile: boolean; old: string | null; lines: string[]; context: string | null; note: DescriptionNote | null }
  | { kind: "lost"; piece: string; file: string | null; reason: string; lines: string[] }
  | { kind: "same"; piece: string; lines: FactLine[]; summary: string | null }
  | { kind: "also"; piece: string; words: string }
  | { kind: "ban"; line: string; name: string; text: string | null }
  | { kind: "drop"; reason: string }
  | { kind: "refused"; reason: string };
// The wire of a sentence: the strongest of its effects. lost (bad), warn (a new line that is not in the source, from a
// note of the end step), change, or same (no change). null: no wire, for a sentence with only discards or with nothing.
export type SideWire = "lost" | "warn" | "change" | "same" | null;
// look: lost when the wire is lost; faint for a sentence with only discards, or with nothing; else plain.
export type SideSentence = { text: string; touched: boolean; effects: SideEffect[]; wire: SideWire; look: "plain" | "lost" | "faint" };
// number: the index of the part + 1. folded: the count of sentences with nothing that a long part hides until it opens;
// 0 for a short part.
export type SidePart = { number: number; kind: string | null; sentences: SideSentence[]; folded: number };
// A row of the overview: a part with something kept or dropped, or a run of parts with nothing in them.
export type SideRow = { kind: "part"; part: SidePart } | { kind: "quiet"; parts: SidePart[] };
export type SideBySide = {
  rows: SideRow[];
  // The discards with no quote in the source, for example the discards of older captures.
  notKept: { what: string; effect: SideEffect }[];
  // The pieces with no quote in the source, with their effects.
  unplaced: { piece: string; text: string; effects: SideEffect[] }[];
  // One line in place of the effects while the capture runs, or when the addition is not done. null when the effects show.
  pending: string | null;
};

// A part with this many sentences or more is long: it shows the sentences with something in them, and folds the rest.
const LONG_PART = 9;
const WIRE_RANK: Record<string, number> = { lost: 0, warn: 1, change: 2, same: 3 };

// The sentences of a part: a split after ".", "!", or "?" and a space, and at each new line. The splits are only at
// whitespace, so the folded sentences joined by one space are the folded part, as quotePart searches it.
const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+|\s*\n\s*/).filter((item) => item.trim());
// The first words of a text, as a short name: "Alpenwerk Digital bills its clients in EUR, each…".
function firstWords(text: string, count = 8): string {
  const words = text.trim().split(/\s+/);
  return words.length > count ? `${words.slice(0, count).join(" ")}…` : words.join(" ");
}

export function sideBySide(capture: CaptureView, review: AdditionReview | null): SideBySide {
  const addition = capture.addition;
  const done = !!addition && ["proposed", "accepted", "rejected", "no-change"].includes(addition.status);
  const pending = capture.status === "running" ? "The capture runs. The change to the handbook shows here when it ends."
    : !addition ? "No change to the handbook: the capture has no proposal."
    : addition.status === "failed" ? "No change to show: the proposal failed."
    : !done ? "The change to the handbook is not ready."
    : !review ? "The lines of the change did not load. Step 2 shows the change."
    : null;

  // Each part with its sentences, and the place of each sentence in the folded text of the part.
  const parts = (capture.source?.paragraphs ?? []).map((paragraph) => {
    const texts = sentencesOf(paragraph.text);
    let at = 0;
    const ranges = texts.map((text) => { const start = at; at += fold(text).length + 1; return [start, at - 1] as const; });
    const sentences = texts.map((text): SideSentence => ({ text, touched: false, effects: [], wire: null, look: "faint" }));
    return { paragraph, folded: texts.map(fold).join(" "), ranges, sentences };
  });
  // The sentences that a quote overlaps, in the part that holds it. A quote can span several sentences.
  const hits = (quote: Quote): SideSentence[] => {
    const part = parts.find((item) => item.paragraph.index === quote.part);
    const wanted = fold(quote.text);
    const start = part && wanted ? part.folded.indexOf(wanted) : -1;
    if (!part || start < 0) return [];
    return part.sentences.filter((_, index) => { const [from, to] = part.ranges[index]!; return from < start + wanted.length && start < to; });
  };

  // The effects of a piece: one for each operation, in order; no change for a piece with no operation.
  const notes = capture.description?.notes ?? [];
  const effectsOf = (piece: PieceRec): SideEffect[] => {
    const reviewed = pending ? null : review?.pieces.find((item) => item.id === piece.id);
    if (!reviewed) return [];
    if (!reviewed.operations.length) {
      return reviewed.errors.length ? [{ kind: "lost", piece: piece.id, file: null, reason: reviewed.errors.join(" "), lines: [] }]
        : [{ kind: "same", piece: piece.id, lines: reviewed.existing, summary: reviewed.summary }];
    }
    return reviewed.operations.map((operation, index): SideEffect => operation.applied
      ? {
        kind: "change", piece: piece.id, op: operation.op, file: operation.file, newFile: operation.op === "new_file", old: operation.old,
        lines: operation.lines, context: operation.context, note: notes.find((note) => note.piece === piece.id && note.operation === index) ?? null,
      }
      : { kind: "lost", piece: piece.id, file: operation.file, reason: operation.error ?? "the change did not apply", lines: operation.lines });
  };

  // A piece: its effects on the sentence of its first quote, one line that names it on its other sentences.
  const kept = new Set<SideSentence>();
  const unplaced: SideBySide["unplaced"] = [];
  for (const piece of capture.pieces) {
    const quoted = piece.quotes.map(hits);
    const first = quoted.find((list) => list.length)?.[0];
    const effects = effectsOf(piece);
    if (!first) { unplaced.push({ piece: piece.id, text: piece.text, effects }); continue; }
    first.effects.push(...effects);
    for (const sentence of new Set(quoted.flat())) {
      sentence.touched = true;
      kept.add(sentence);
      if (sentence !== first) sentence.effects.push({ kind: "also", piece: piece.id, words: firstWords(piece.text) });
    }
  }
  // A discard: its ban, its reason, or the refusal on each sentence it quotes. A discard with no quote in the source
  // goes to the list under the parts.
  const notKept: SideBySide["notKept"] = [];
  for (const item of capture.discards ?? []) {
    const effect: SideEffect = item.refused ? { kind: "refused", reason: (item.reason ?? "").replace(/^Refused by the gateway rules:\s*/, "") }
      : item.line ? { kind: "ban", line: item.line, name: item.line.replace(/-/g, " "), text: capture.lines?.ban.find((line) => line.id === item.line)?.text ?? null }
      : { kind: "drop", reason: item.reason ?? "the call gives no reason" };
    const sentences = [...new Set(item.quotes.flatMap(hits))];
    if (!sentences.length) notKept.push({ what: item.what, effect });
    for (const sentence of sentences) { sentence.touched = true; sentence.effects.push(effect); }
  }

  // The wire and the look of each sentence, then the parts: a run of parts with nothing in them is one row.
  const tone = (effect: SideEffect): SideWire => effect.kind === "lost" || effect.kind === "refused" ? "lost"
    : effect.kind === "change" ? (effect.note?.from === "nowhere" ? "warn" : "change") : effect.kind === "same" ? "same" : null;
  const rows: SideRow[] = [];
  for (const { paragraph, sentences } of parts) {
    for (const sentence of sentences) {
      sentence.wire = sentence.effects.map(tone).filter((item): item is NonNullable<SideWire> => !!item).sort((a, b) => WIRE_RANK[a]! - WIRE_RANK[b]!)[0] ?? null;
      sentence.look = sentence.wire === "lost" ? "lost" : kept.has(sentence) ? "plain" : "faint";
    }
    const touched = sentences.filter((sentence) => sentence.touched).length;
    const part: SidePart = { number: paragraph.index + 1, kind: paragraph.kind, sentences, folded: sentences.length >= LONG_PART ? sentences.length - touched : 0 };
    const last = rows[rows.length - 1];
    if (touched) rows.push({ kind: "part", part });
    else if (last?.kind === "quiet") last.parts.push(part);
    else rows.push({ kind: "quiet", parts: [part] });
  }
  return { rows, notKept, unplaced, pending };
}

// A diff by words of two lines: the runs of equal (=), removed (-), and added (+) words, with their spaces. Two long
// lines over the size of the table are one removed run and one added run.
export type WordRun = { op: "=" | "-" | "+"; text: string };
const WORD_TABLE = 250_000;
export function wordDiff(before: string, after: string): WordRun[] {
  const a = before.split(/(\s+)/);
  const b = after.split(/(\s+)/);
  if (a.length * b.length > WORD_TABLE) return [{ op: "-", text: before }, { op: "+", text: after }];
  // table[i][j]: the count of equal words in the longest common run of a from i and b from j.
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  }
  const runs: WordRun[] = [];
  const push = (op: WordRun["op"], text: string) => { const last = runs[runs.length - 1]; if (last?.op === op) last.text += text; else runs.push({ op, text }); };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push("=", a[i]!); i += 1; j += 1; }
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) push("-", a[i++]!);
    else push("+", b[j++]!);
  }
  while (i < a.length) push("-", a[i++]!);
  while (j < b.length) push("+", b[j++]!);
  return runs;
}
