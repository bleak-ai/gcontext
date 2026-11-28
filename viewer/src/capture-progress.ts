import { baseName, clock, folderTime, join, shortDuration, type LockState, type Reader, type TraceStage } from "./loader.js";

// The live state of one instance, for a capture that runs now. A capture runs under the lock, <instance>/lock. Once the
// capture folder is open, the lock names it: traces/<session>/capture-<time>/. The folder gets trace.json when a stage
// ends or fails, and calls/NN-<step>.json at once after each model call. After the extraction the server makes the
// proposal under the same lock: addition/status.json says running, and addition/pieces/ gets one folder for each piece
// that has its call. A page polls every 2 s: one lock read, and the capture folder when one runs. Read only.

export type { LockState };

// The state of one instance, from one poll.
//   idle      no lock: nothing runs
//   starting  a lock with a live pid, and no capture folder yet
//   running   a lock with a live pid, and its capture folder: the stages so far, the model calls so far, and the addition so far
//   stale     a lock with a dead pid: no capture runs, and the developer moves the lock aside
//   unknown   the poll could not read the lock: the next poll tries again
// running: dir is the capture folder, name its folder name, startedAt the start of the capture, status and stages
// come from trace.json (null when it is missing or half written), calls are the call file names, sorted.
// addition: the status of addition/status.json and the count of pieces with a call so far; null before the addition.
export type InstanceState =
  | { state: "idle" }
  | { state: "starting"; lockTime: string | null }
  | { state: "running"; lockTime: string | null; dir: string; session: string; name: string; startedAt: string | null; status: string | null; stages: TraceStage[] | null; calls: string[]; pieces: number | null; addition: { status: string | null; done: number } | null }
  | { state: "stale"; instance: string; lockPath: string; lockTime: string | null }
  | { state: "unknown"; error: string };

// The lock file as a LockState. alive checks a pid: the dev server and the node reader of the proof pass
// process.kill(pid, 0). A lock that is not JSON yet (half written) gives null fields and alive true.
export function lockState(text: string, alive: (pid: number) => boolean): LockState {
  let raw: Record<string, unknown>;
  try {
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("not an object");
    raw = value as Record<string, unknown>;
  } catch { return { pid: null, time: null, trace: null, alive: true }; }
  const pid = typeof raw.pid === "number" && Number.isInteger(raw.pid) && raw.pid > 0 ? raw.pid : null;
  const field = (key: string) => (typeof raw[key] === "string" && raw[key] ? raw[key] as string : null);
  return { pid, time: field("time"), trace: field("trace"), alive: pid === null ? true : alive(pid) };
}

// The instance folder of a traces folder: <instance>/traces gives <instance>.
export const instanceOf = (traces: string) => traces.replace(/\/+$/, "").split("/").slice(0, -1).join("/");

// One poll. It reads the lock, then the capture folder the lock names: its trace.json, its calls/, and its addition/.
// It does not throw: a lock it cannot read gives unknown, a capture folder it cannot read gives starting.
export async function pollInstance(reader: Reader, instanceDir: string): Promise<InstanceState> {
  let lock: LockState | null;
  try { lock = await reader.lock(instanceDir); } catch (error) { return { state: "unknown", error: error instanceof Error ? error.message : String(error) }; }
  if (!lock) return { state: "idle" };
  if (!lock.alive) return { state: "stale", instance: baseName(instanceDir), lockPath: join(instanceDir, "lock"), lockTime: lock.time };
  if (!lock.trace) return { state: "starting", lockTime: lock.time };
  const dir = join(instanceDir, "traces", lock.trace);
  const entries = await reader.list(dir).catch(() => null);
  if (!entries) return { state: "starting", lockTime: lock.time };
  const has = (name: string, isDirectory: boolean) => entries.some((entry) => entry.name === name && entry.isDirectory === isDirectory);
  const [text, files, unitsText, additionText, pieceFolders] = await Promise.all([
    has("trace.json", false) ? reader.read(join(dir, "trace.json")).catch(() => null) : null,
    has("calls", true) ? reader.list(join(dir, "calls")).catch(() => null) : null,
    has("units.json", false) ? reader.read(join(dir, "units.json")).catch(() => null) : null,
    has("addition", true) ? reader.read(join(dir, "addition", "status.json")).catch(() => null) : null,
    has("addition", true) ? reader.list(join(dir, "addition", "pieces")).catch(() => null) : null,
  ]);
  let stages: TraceStage[] | null = null;
  let status: string | null = null;
  let startedAt: string | null = null;
  try {
    const spine = text ? JSON.parse(text) as { stages?: unknown; status?: unknown; startedAt?: unknown } : null;
    if (spine && Array.isArray(spine.stages)) {
      stages = spine.stages.map((raw) => {
        const stage = (raw ?? {}) as Record<string, unknown>;
        const field = (key: string) => (typeof stage[key] === "string" ? stage[key] as string : "");
        return { name: field("name") || "?", status: field("status") || "?", durationMs: null, calls: null, summary: field("summary") };
      });
      status = typeof spine.status === "string" ? spine.status : null;
      startedAt = typeof spine.startedAt === "string" ? spine.startedAt : null;
    }
  } catch { /* half written: the next poll reads it again */ }
  let pieces: number | null = null;
  try { const units = unitsText ? JSON.parse(unitsText) as { pieces?: unknown } : null; if (units && Array.isArray(units.pieces)) pieces = units.pieces.length; } catch { /* half written */ }
  let addition: { status: string | null; done: number } | null = null;
  if (additionText !== null) {
    let additionStatus: string | null = null;
    try { const value = JSON.parse(additionText) as { status?: unknown }; additionStatus = typeof value.status === "string" ? value.status : null; } catch { /* half written */ }
    addition = { status: additionStatus, done: (pieceFolders ?? []).filter((entry) => entry.isDirectory).length };
  }
  const name = baseName(lock.trace);
  const time = folderTime(name);
  const calls = (files ?? []).filter((entry) => !entry.isDirectory && entry.name.endsWith(".json")).map((entry) => entry.name).sort();
  return {
    state: "running", lockTime: lock.time, dir, session: lock.trace.split("/").slice(0, -1).join("/"), name,
    startedAt: startedAt ?? (time ? `${time}Z` : null) ?? lock.time, status, stages, calls, pieces, addition,
  };
}

// The lock time of a starting or running state. null for the others, or when the lock was half written.
const lockTimeOf = (state: InstanceState) => (state.state === "starting" || state.state === "running" ? state.lockTime : null);

// True when a capture that ran is over: before was starting or running, and after is idle or stale, or runs another
// capture: another capture folder, or another lock time.
export function ended(before: InstanceState | null, after: InstanceState): boolean {
  if (!before || (before.state !== "starting" && before.state !== "running")) return false;
  if (after.state === "idle" || after.state === "stale") return true;
  if (before.state === "running" && after.state === "running" && after.dir !== before.dir) return true;
  const [was, is] = [lockTimeOf(before), lockTimeOf(after)];
  return !!was && !!is && was !== is;
}

// The step of a call file: 01-extract.json gives extract.
export const callStep = (file: string) => file.replace(/\.json$/, "").replace(/^\d+-/, "");

// A long summary keeps the text before the first comma, with no text in brackets.
function shortSummary(summary: string): string {
  if (summary.length <= 40) return summary;
  return summary.replace(/\s*\([^)]*\)/g, "").split(",")[0]!.trim();
}

// The seconds from an ISO time to nowMs, as "42 s". null with no time.
function since(iso: string | null, nowMs: number): string | null {
  const start = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(start) ? null : `${Math.max(0, Math.round((nowMs - start) / 1000))} s`;
}

// The running row of Sessions (plans/sessions-any-rows.md, D35): the step that runs, in the words of the capture page.
//   Starting                     the lock has no capture folder yet
//   Extraction                   the extraction has not ended
//   Proposal                     the extraction ended; with the count of pieces so far: "Proposal, 12 of 59 pieces"
export function runningStep(state: InstanceState): string {
  if (state.state !== "running") return "Starting";
  const extraction = state.stages?.find((stage) => stage.name === "extraction");
  if (!extraction || extraction.status === "not reached") return "Extraction";
  const done = state.addition?.done ?? 0;
  return state.pieces !== null && done ? `Proposal, ${done} of ${state.pieces} pieces` : "Proposal";
}

// The time since the start of the capture, as "6 s" or "1m 12s". Empty with no time.
export function runningTime(state: InstanceState, nowMs: number): string {
  const start = state.state === "running" ? state.startedAt : state.state === "starting" ? state.lockTime : null;
  const at = start ? Date.parse(start) : Number.NaN;
  return Number.isNaN(at) ? "" : shortDuration(Math.max(0, nowMs - at));
}

// The progress line. A pure function of one poll and the time now. The time counts from the start of the capture.
//   no capture runs
//   2 s, the capture starts, no capture folder yet
//   12 s, capture-2026-10-19T11-02-10: extraction running, 1 call so far (extract)
//   42 s, capture-2026-10-19T11-02-10: extraction done, 59 pieces, proposal running, 12 of 59 pieces
//   The lock of gymsite is from 11:02, and its process is gone. No capture runs. Move <lock path> aside.
export function progressText(state: InstanceState, nowMs: number): string {
  if (state.state === "idle") return "no capture runs";
  if (state.state === "unknown") return `The poll could not read the lock: ${state.error}. The next poll tries again.`;
  if (state.state === "stale") {
    return `The lock of ${state.instance} is from ${clock(state.lockTime) || "an unknown time"}, and its process is gone. No capture runs. Move ${state.lockPath} aside.`;
  }
  if (state.state === "starting") return [since(state.lockTime, nowMs), "the capture starts, no capture folder yet"].filter(Boolean).join(", ");
  const extraction = (state.stages ?? []).find((stage) => stage.name === "extraction");
  const words: string[] = [];
  if (extraction && extraction.status !== "not reached") {
    const summary = shortSummary(extraction.summary.trim());
    words.push(summary ? `extraction ${extraction.status}, ${summary}` : `extraction ${extraction.status}`);
    const halted = extraction.status === "failed" || state.status === "failed";
    if (!halted) {
      const done = state.addition?.done ?? 0;
      words.push(state.pieces !== null && done ? `proposal running, ${done} of ${state.pieces} pieces` : "proposal running");
    }
  } else {
    words.push("extraction running");
    const lastStep = state.calls.length ? callStep(state.calls.at(-1)!) : "";
    words.push(state.calls.length === 0 ? "no call so far" : state.calls.length === 1 ? `1 call so far (${lastStep})` : `${state.calls.length} calls so far, last ${lastStep}`);
  }
  const time = since(state.startedAt, nowMs);
  return `${time ? `${time}, ` : ""}${state.name}: ${words.join(", ")}`;
}
