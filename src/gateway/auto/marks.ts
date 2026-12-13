// The marks of the local automatic capture: a hook of the
// project writes one mark for a session that ended, or that is about to be compacted, and starts one background process
// (worker.ts). Everything is in <state folder>/auto/. It is not ready/, the queue of a server (src/gateway/ready/marks.ts).
//   <id>.json             a mark that waits. tries: how often its capture ran. error: why the last one failed.
//   running/<id>.json     the mark whose capture runs now. The worker lock is the proof that it runs.
//   settled/<id>.json     a mark that ended, with its result.
//   start/<id>.json       a start of Claude Code in the project: failed marks run again, and missed sessions get a mark.
//   records/<hash>.json   the size and the time of a session record at its last settled mark, so a session that gave
//                         nothing, or that failed 3 times, does not run at every start.
//   results/<id>.json     what the start line (line.ts) has not shown yet. shown/<id>.json: what it has shown.
//   lock                  the lock of the worker. log.txt: one line for each start, capture, and failure.
// Nothing is deleted. Only Node modules and the lock here: a SessionEnd hook must end in well under 1 second.
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { lockHeld } from "../state/lock.js";

export const MAX_TRIES = 3;
export const MAX_PATIENT_TRIES = 20;
// file: the record of the session. reason: ended, compact, or start (a session that a start found).
// tried: when its last try began. dir: the capture folder of its last try that failed, as its ID under traces/.
export type AutoMark = { id: string; session: string; file: string; reason: "ended" | "compact" | "start"; at: string; tries: number; tried?: string; error?: string; dir?: string; patientTries?: number; retryAfter?: string };
export type AutoStart = { id: string; session: string; at: string };
// state: accepted (written into the handbook), proposed (it waits for Accept), empty (captured, nothing new for the
// handbook), or failed. dir: the capture folder, as its ID under traces/.
export type AutoResult = {
  id: string; mark: string; session: string; reason: AutoMark["reason"]; state: "accepted" | "proposed" | "empty" | "failed"; ended: string; tries: number;
  title?: string; dir?: string; error?: string; files?: Array<{ path: string; added: number; removed: number }>;
};
// A settled mark. nothing: no capture ran, or it made no model call. why says the reason.
export type AutoSettled = AutoMark & { state: AutoResult["state"] | "nothing"; ended: string; why?: string; dir?: string };

export const autoFolder = (root: string) => resolve(root, "auto");
export const autoLock = (root: string) => resolve(autoFolder(root), "lock");
const inAuto = (root: string, ...parts: string[]) => resolve(autoFolder(root), ...parts);
const newId = () => `${new Date().toISOString().replace(/[:.]/g, "-")}-${randomBytes(4).toString("hex")}`;
const write = (file: string, value: unknown) => {
  mkdirSync(resolve(file, ".."), { recursive: true, mode: 0o700 });
  const next = `${file}.${process.pid}.next`;
  writeFileSync(next, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(next, file);
};
// The values of the .json files of a folder, by name, so the oldest first. A file that does not read is left out.
function read<T>(dir: string): T[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((name) => name.endsWith(".json")).sort().flatMap((name) => {
    try { return [JSON.parse(readFileSync(resolve(dir, name), "utf8")) as T]; } catch { return []; }
  });
}

export const addMark = (root: string, mark: Pick<AutoMark, "session" | "file" | "reason">): void => {
  const id = newId();
  write(inAuto(root, `${id}.json`), { id, ...mark, at: new Date().toISOString(), tries: 0 } satisfies AutoMark);
};
export const addStart = (root: string, session: string): void => {
  const id = newId();
  write(inAuto(root, "start", `${id}.json`), { id, session, at: new Date().toISOString() } satisfies AutoStart);
};
export const waiting = (root: string): AutoMark[] => read<AutoMark>(autoFolder(root));
export const running = (root: string): AutoMark[] => read<AutoMark>(inAuto(root, "running"));
export const settled = (root: string): AutoSettled[] => read<AutoSettled>(inAuto(root, "settled"));
export const newResults = (root: string): AutoResult[] => read<AutoResult>(inAuto(root, "results"));
export const shownResults = (root: string): AutoResult[] => read<AutoResult>(inAuto(root, "shown"));
export const catchUpWaits = (root: string): number => {
  try { return Number((JSON.parse(readFileSync(inAuto(root, "catch-up", "status.json"), "utf8")) as { waits?: unknown }).waits) || 0; } catch { return 0; }
};
export const setCatchUpWaits = (root: string, waits: number): void => write(inAuto(root, "catch-up", "status.json"), { waits });

// The starts that no worker took yet. The worker takes them: they move to start/taken/.
export function takeStarts(root: string): AutoStart[] {
  return read<AutoStart>(inAuto(root, "start")).filter((start) => move(inAuto(root, "start", `${start.id}.json`), inAuto(root, "start", "taken", `${start.id}.json`)));
}
export const startsWait = (root: string): boolean => read(inAuto(root, "start")).length > 0;
function move(from: string, to: string): boolean {
  mkdirSync(resolve(to, ".."), { recursive: true, mode: 0o700 });
  try { renameSync(from, to); return true; } catch { return false; }
}

// The worker takes a mark: one more try. It is in running/ until putBack or settle.
export function takeMark(root: string, mark: AutoMark): AutoMark {
  const taken = { ...mark, tries: mark.tries + 1, tried: new Date().toISOString() };
  delete taken.retryAfter;
  delete taken.dir;
  delete taken.error;
  write(inAuto(root, `${mark.id}.json`), taken);
  move(inAuto(root, `${mark.id}.json`), inAuto(root, "running", `${mark.id}.json`));
  return taken;
}
export function putBack(root: string, mark: AutoMark): void {
  write(inAuto(root, "running", `${mark.id}.json`), mark);
  move(inAuto(root, "running", `${mark.id}.json`), inAuto(root, `${mark.id}.json`));
}
// The end of a mark. keep: the record of the session at this time, so no start makes a new mark of it until it changes.
export function settle(root: string, mark: AutoMark, end: Pick<AutoSettled, "state" | "why" | "dir">, keep?: RecordKey): void {
  const from = existsSync(inAuto(root, "running", `${mark.id}.json`)) ? inAuto(root, "running", `${mark.id}.json`) : inAuto(root, `${mark.id}.json`);
  write(from, { ...mark, ...end, ended: new Date().toISOString() } satisfies AutoSettled);
  move(from, inAuto(root, "settled", `${mark.id}.json`));
  if (keep) write(recordFile(root, mark.file), keep);
}

export type RecordKey = { size: number; mtimeMs: number };
const recordFile = (root: string, file: string) => inAuto(root, "records", `${createHash("sha256").update(file).digest("hex").slice(0, 32)}.json`);
export function settledRecord(root: string, file: string): RecordKey | undefined {
  try { return JSON.parse(readFileSync(recordFile(root, file), "utf8")) as RecordKey; } catch { return undefined; }
}

export function addResult(root: string, result: Omit<AutoResult, "id" | "ended">): void {
  const id = newId();
  write(inAuto(root, "results", `${id}.json`), { id, ...result, ended: new Date().toISOString() } satisfies AutoResult);
}
// The start line shows a result one time: the move says which start shows it. false: another start took it.
export const showResult = (root: string, result: AutoResult): boolean => move(inAuto(root, "results", `${result.id}.json`), inAuto(root, "shown", `${result.id}.json`));

export function logLine(root: string, text: string): void {
  mkdirSync(autoFolder(root), { recursive: true, mode: 0o700 });
  appendFileSync(inAuto(root, "log.txt"), `${new Date().toISOString()} ${text.replace(/\s+/g, " ").trim()}\n`, { mode: 0o600 });
}

// true: gcontext off (or gcontext load --off) switched the hooks of the project off. The marks wait, and no capture starts.
export function switchedOff(root: string): boolean {
  try { return (JSON.parse(readFileSync(resolve(root, "load", "config.json"), "utf8")) as { enabled?: unknown }).enabled === false; } catch { return false; }
}

export const workerRuns = (root: string): boolean => lockHeld(autoLock(root));

// The variable of the environment of the background process and of all that it starts. A hook that sees it does
// nothing: the calls of a capture never start hooks and captures again.
export const BACKGROUND = "GCONTEXT_BACKGROUND";
// The environment of the background process, and of the viewer that gcontext starts: the one of the hook or of the
// terminal, without what says that a Claude Code session runs around it (a nested claude -p then refuses, or looks like
// the session of a person). The login, the provider, and the
// proxy settings of Claude Code stay.
const KEPT = /^CLAUDE_CODE_(USE|SKIP|OAUTH|API|CLIENT|CERT|MAX|DISABLE)_(?!.*FILE_DESCRIPTOR)/;
export const outsideSession = (env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(env).filter(([key]) => key !== "CLAUDECODE" && key !== "CLAUDE_PROJECT_DIR" && key !== "CLAUDE_ENV_FILE" && (!key.startsWith("CLAUDE_CODE_") || KEPT.test(key))));
export function backgroundEnv(root: string, env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return { ...outsideSession(env), GCONTEXT_DATA_DIR: resolve(root, ".."), [BACKGROUND]: "1" };
}
// One detached background process. It outlives the hook and the terminal: no pipe, its own session, not waited for.
export function startWorker(root: string, args: string[]): void {
  mkdirSync(autoFolder(root), { recursive: true, mode: 0o700 });
  startDetached(root, args);
}
export function startDetached(root: string, args: string[]): void {
  const child = spawn(process.execPath, args, { cwd: root, env: backgroundEnv(root), stdio: "ignore", detached: true });
  child.on("error", () => { /* The mark waits for the next start. */ });
  child.unref();
}
