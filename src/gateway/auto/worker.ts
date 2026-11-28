// The background process of the local automatic capture: a hook starts it (src/readers/claude-code/load/hooks.ts), and
// it captures the sessions of the marks (marks.ts) with the same flow as gcontext capture, one at a time, the oldest
// mark first. The Accept comes by itself, unless the handbook reviews (state/local.ts).
// - One worker for each handbook: its lock is auto/lock. A second worker ends at once and leaves its mark. The first one
//   looks for new marks again after it gave its lock back, so a mark that came in between does not wait.
// - The lock of the handbook is held (a capture or a build of a person): the marks wait, no try counts, the worker ends.
// - A mark that fails waits for the next start of Claude Code in the project, at most MAX_TRIES tries in all. A mark
//   whose process died waits too, and its try counts.
// - A start (start/) also makes a mark for each session of the project with messages that no capture took: not the
//   session that started, not a record that changed in the last 2 minutes (it is open in another terminal), and not a
//   record that is still as it was at its last settled mark.
// - gcontext off: the capture that runs goes on, and the next mark waits until gcontext on and the next hook.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { acceptByItself, acceptsByItself, additionLink, captureId, captureSession, failStopped, HANDBOOK_LOCKED, SECRET_WAIT, titleOfCapture } from "../capture-flow.js";
import { captureRecords } from "../edit/changes.js";
import { automaticOf, writeAutomaticPart } from "../ready/marks.js";
import { lockHeld, takeLock } from "../state/lock.js";
import { existingInstance } from "../state/paths.js";
import { localCapture } from "../state/local.js";
import { readSettings } from "../state/settings.js";
import { pendingTraces } from "../timings.js";
import { inspectSource, listed, recordKey } from "../../readers/capture-selection.js";
import { listInbox } from "../../readers/inbox.js";
import { readInputs } from "../../readers/inputs.js";
import {
  addMark, addResult, autoLock, logLine, MAX_PATIENT_TRIES, MAX_TRIES, putBack, running, setCatchUpWaits, settle, settledRecord, startsWait, switchedOff, takeMark, takeStarts, waiting,
  type AutoMark, type AutoResult, type AutoStart, type RecordKey,
} from "./marks.js";

const QUIET = 2 * 60 * 1000;
// Claude Code can write the last answer of a session after its SessionEnd hook starts.
const LAST_ANSWER = 2000;
const real = (path: string) => { try { return realpathSync(path); } catch { return path; } };
const messageOf = (error: unknown) => error instanceof Error ? error.message : String(error);
const recordNow = (file: string): RecordKey | undefined => { try { const { size, mtimeMs } = statSync(file); return { size, mtimeMs }; } catch { return undefined; } };

// What one mark gave. later: the lock of the handbook is held, so it waits with no try. keep: no start takes the record
// again until it changes.
type End = { state: AutoResult["state"] | "nothing"; why?: string; dir?: string; keep?: boolean; files?: AutoResult["files"] };

// The life of one worker. It ends when nothing is left to do for it.
export async function runWorker(name: string): Promise<void> {
  const root = existingInstance(name).root;
  if (!localCapture(readSettings(name)) || switchedOff(root)) return;
  const starts: AutoStart[] = [];
  for (;;) {
    let lock: Awaited<ReturnType<typeof takeLock>>;
    try { lock = await takeLock(autoLock(root), -1); } catch { return; }
    let blocked = false;
    try {
      // The worker lock is ours, so a mark that still runs is of a process that died.
      for (const mark of running(root)) {
        logLine(root, `stopped ${mark.session}: its process ended before the capture did`);
        putBack(root, { ...mark, error: "The capture stopped before its end." });
      }
      blocked = await drain(name, root, starts);
    } catch (error) { logLine(root, `failed: ${messageOf(error)}`); blocked = true; }
    finally { await lock.release(); }
    // Another process can run now and see nothing to do, so look again with no lock.
    if (blocked || !(next(root, starts) || startsWait(root))) return;
  }
}

// The next mark that this worker runs: a mark that no worker tried, or a failed one whose last try began before a start.
// The oldest first. A mark with no try left is settled (last).
function next(root: string, starts: AutoStart[]): AutoMark | undefined {
  const last = starts.map((start) => start.at).sort().at(-1) ?? "";
  return waiting(root).find((mark) => (!mark.retryAfter || Date.parse(mark.retryAfter) <= Date.now()) && (!mark.tries && !mark.patientTries || (mark.tried ?? "") < last));
}
type PatientCause = "Claude gave no answer." | "The handbook folder is missing." | "The rules file is missing.";
function modelGaveNoAnswer(dir: string | undefined): boolean {
  if (!dir) return false;
  const folder = resolve(dir, "ai-calls");
  if (!existsSync(folder)) return false;
  return readdirSync(folder).filter((name) => name.endsWith(".json")).some((name) => {
    try {
      const record = JSON.parse(readFileSync(resolve(folder, name), "utf8")) as { reply?: { answer?: unknown; error?: unknown } };
      return record.reply?.answer === null && !/timed out after/i.test(String(record.reply.error ?? ""));
    } catch { return false; }
  });
}
function patientCause(name: string, dir: string | undefined): PatientCause | undefined {
  const state = existingInstance(name), settings = readSettings(name);
  if (!existsSync(settings.handbook)) return "The handbook folder is missing.";
  if (!existsSync(state.rules)) return "The rules file is missing.";
  if (modelGaveNoAnswer(dir)) return "Claude gave no answer.";
  return undefined;
}
const patientDelay = (tries: number) => Math.min(6 * 60 * 60 * 1000, Math.max(0, Number(process.env.GCONTEXT_RETRY_DELAY_MS ?? 10 * 60 * 1000)) * 2 ** Math.max(0, tries - 1));

// true: the lock of the handbook is held, the marks wait.
async function drain(name: string, root: string, starts: AutoStart[]): Promise<boolean> {
  const state = existingInstance(name);
  for (;;) {
    if (switchedOff(root)) { logLine(root, "off: the marks wait"); return true; }
    const taken = takeStarts(root);
    if (taken.length) {
      starts.push(...taken);
      logLine(root, `start ${taken.map((start) => start.session).join(", ")}`);
      try { await missed(name, root, starts); } catch (error) { logLine(root, `the sessions of the project do not list: ${messageOf(error)}`); }
    }
    const mark = next(root, starts);
    if (!mark) return false;
    if (mark.tries >= MAX_TRIES) { giveUp(root, mark); continue; }
    const rest = mark.reason === "start" ? 0 : Date.parse(mark.at) + LAST_ANSWER - Date.now();
    if (rest > 0) await new Promise((done) => setTimeout(done, Math.min(rest, LAST_ANSWER)));
    if (lockHeld(state.lock)) { logLine(root, `waits ${mark.session}: the handbook is locked`); return true; }
    const current = takeMark(root, mark);
    // An earlier mark of the same session that failed: this capture takes its messages too.
    for (const old of waiting(root)) if (old.file === mark.file && old.tries) settle(root, old, { state: "nothing", why: "A later mark of the session took its place." });
    const key = recordNow(mark.file);
    logLine(root, `capture ${mark.session} (${mark.reason}, try ${current.tries} of ${MAX_TRIES})`);
    let end: End;
    let dir: string | undefined;
    try { end = await run(name, current, (opened) => { dir = opened; }); }
    catch (error) {
      if (messageOf(error) === HANDBOOK_LOCKED) { putBack(root, mark); logLine(root, `waits ${mark.session}: the handbook is locked`); return true; }
      end = { state: "failed", why: messageOf(error) };
    }
    const folder = end.dir ?? dir;
    const id = folder && captureId(name, folder), title = folder && titleOfCapture(folder);
    logLine(root, `${end.state} ${mark.session}${end.why ? `: ${end.why}` : ""}`);
    const cause = end.state === "failed" ? patientCause(name, folder) : undefined;
    const patient = cause !== undefined;
    if (cause) end.why = cause;
    const patientTries = (mark.patientTries ?? 0) + (patient ? 1 : 0);
    const patientDone = patient && patientTries >= MAX_PATIENT_TRIES;
    if (end.state !== "nothing" && (!patient || patientDone)) addResult(root, { mark: mark.id, session: mark.session, reason: mark.reason, state: end.state, tries: patient ? patientTries : current.tries, ...(title && { title }), ...(id && { dir: id }), ...(end.why && { error: end.why }), ...(end.files && { files: end.files }) });
    if (patient && !patientDone) putBack(root, { ...current, tries: mark.tries, patientTries, retryAfter: new Date(Date.now() + patientDelay(patientTries)).toISOString(), error: end.why, dir: id });
    else if (patient) settle(root, { ...current, tries: mark.tries, patientTries }, { state: end.state, ...(end.why && { why: end.why }), ...(id && { dir: id }) }, end.keep === false ? undefined : key);
    else if (end.state === "failed" && current.tries < MAX_TRIES) putBack(root, { ...current, error: end.why, dir: id });
    else settle(root, current, { state: end.state, ...(end.why && { why: end.why }), ...(id && { dir: id }) }, end.keep === false ? undefined : key);
  }
}
// A mark whose tries are used up, for example when its process died three times.
function giveUp(root: string, mark: AutoMark): void {
  logLine(root, `failed ${mark.session}: ${MAX_TRIES} tries. ${mark.error ?? ""}`);
  addResult(root, { mark: mark.id, session: mark.session, reason: mark.reason, state: "failed", tries: mark.tries, error: mark.error ?? "The capture failed." });
  settle(root, mark, { state: "failed", why: mark.error }, recordNow(mark.file));
}

// The sessions of the project that no capture took, at a start.
async function missed(name: string, root: string, starts: AutoStart[]): Promise<void> {
  const open = new Set(starts.map((start) => start.session));
  const marked = new Set(waiting(root).map((mark) => mark.file));
  const { rows } = await listInbox(name);
  const traces = existingInstance(name).traces;
  const found: typeof rows = [];
  for (const row of rows) {
    if (row.label !== "new" || row.adapter !== "claude-code/3" || open.has(row.session) || open.has(basename(row.path, ".jsonl"))) continue;
    const file = real(row.path), now = recordNow(file), known = settledRecord(root, file);
    if (!now || marked.has(file) || Date.now() - now.mtimeMs < QUIET || known && known.size === now.size && known.mtimeMs === now.mtimeMs) continue;
    // A person stopped the capture of these messages.
    if (row.failed && stoppedByPerson(resolve(traces, row.failed.id))) continue;
    found.push(row);
  }
  const newest = found.reverse();
  setCatchUpWaits(root, Math.max(0, newest.length - 5));
  for (const row of newest.slice(0, 5)) addMark(root, { session: row.session, file: real(row.path), reason: "start" });
}
function stoppedByPerson(dir: string): boolean {
  try { return (JSON.parse(readFileSync(resolve(dir, "trace.json"), "utf8")) as { stoppedAfter?: unknown }).stoppedAfter === "user"; } catch { return false; }
}

// One mark: the session of its record, the capture, and the Accept.
async function run(name: string, mark: AutoMark, opened: (dir: string) => void): Promise<End> {
  const file = real(mark.file);
  if (!existsSync(file)) return { state: "nothing", why: "The session has no record." };
  const input = (await readInputs(name)).find((item) => real(item.location) === dirname(file));
  if (!input) return { state: "nothing", why: "The session is not in the session folder of the project." };
  const key = recordKey(input, file);
  if (input.discarded?.includes(key) || input.deleted?.includes(key)) return { state: "nothing", why: "The session is discarded." };
  if (!(await listed(input, file)).length) return { state: "nothing", why: "The session has no message." };
  const selection = { instance: name, input: input.id, path: file };
  const byItself = acceptsByItself(name);
  for (let attempt = 1; ; attempt += 1) {
    let view = (await inspectSource(selection)).view;
    const last = view.previous?.dir;
    // A capture of this worker, or of another, that died before its end does not take the session.
    if (last && failStopped(name, last)) view = (await inspectSource(selection)).view;
    if (last && additionLink(last)?.status === "proposed") {
      // The process stopped between the capture and the Accept, or the lock was held. A proposal that a person made stays
      // for the person, and so does one of a handbook that reviews.
      if (automaticOf(last) && byItself) { opened(last); return accepted(name, last); }
      return { state: "nothing", why: "The session has a proposal that waits for Accept.", keep: false };
    }
    if (view.packageLabel === "captured") return { state: "nothing", why: "No new message since the last capture." };
    const reply = await captureSession({ ...selection, revision: view.revision }, {
      signal: new AbortController().signal, onStorage: () => {},
      onDir: (dir) => { opened(dir); writeAutomaticPart(dir, { reason: mark.reason, agent: "local", mark: mark.id, at: mark.at }); },
    }).catch((error: unknown) => ({ error: messageOf(error), dir: undefined, refused: error }));
    if ("refused" in reply && reply.error === HANDBOOK_LOCKED) throw reply.refused;
    // The session goes on while this runs (a compaction), so its record changed between the read and the capture. No
    // capture folder: no model call ran.
    if (reply.error && !reply.dir && /Preview (the source|it) again/.test(reply.error) && attempt < 5) continue;
    if (reply.error || !reply.dir) return { state: "failed", why: reply.error ?? "The capture gave no capture folder.", ...(reply.dir && { dir: reply.dir }) };
    const link = additionLink(reply.dir);
    if (link?.status === "proposed") {
      return byItself ? accepted(name, reply.dir) : { state: "proposed", dir: reply.dir };
    }
    if (link?.status !== "no-change") return { state: "failed", why: link?.error ?? `The capture ended with ${link?.status ?? "no outcome"}.`, dir: reply.dir };
    // An automated session (claude -p), or a session with no prompt, is no news for a person.
    if (link.stopReason === "automated run" || link.stopReason === "no prompt of the person") return { state: "nothing", why: link.stopReason, dir: reply.dir };
    return { state: "empty", dir: reply.dir, ...(link.stopReason && { why: link.stopReason }) };
  }
}
async function accepted(name: string, dir: string): Promise<End> {
  let result;
  try { result = await acceptByItself(name, dir); }
  catch (error) { if (messageOf(error) === SECRET_WAIT) return { state: "proposed", dir, why: SECRET_WAIT }; throw error; }
  const { written, removed } = result;
  if (!written.length && !removed.length) return { state: "empty", dir };
  const id = captureId(name, dir);
  return { state: "accepted", dir, files: captureRecords(name).find((change) => change.capture === id)?.lines ?? [...written, ...removed].map((path) => ({ path, added: 0, removed: 0 })) };
}

// The whole process: the spans go to Phoenix when a GCONTEXT_OTLP_URL is set, and the local embedding keeps its pipes
// open, so the process ends by itself.
export async function workerProcess(name: string): Promise<void> {
  try { await runWorker(name); } catch { /* No handbook, or its settings do not read: the next start tries again. */ }
  await pendingTraces();
  process.exit(0);
}
