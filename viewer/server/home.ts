// The first screen of the viewer for a handbook of the local version:
// where the handbook is, its files with the marks of the newest change, and the list of changes, newest first. Two
// actions read only (home, home-file), home-undo runs gcontext undo, and home-stamp is the state that the events of
// events.ts watch. No new stored data and no model call. An old handbook and gcontext serve have none of them.
//
// The list comes from what is saved already: the change records (src/gateway/edit/changes.ts: an accepted capture, a line
// of gcontext remember, a direct change), the capture folders (one that kept nothing, one that failed, and one that was
// accepted before there were records), and the marks of the local automatic capture (a failure with no capture folder).
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { z } from "zod";
import { MAX_TRIES, running as runningMarks, settled, waiting, workerRuns, type AutoMark } from "../../src/gateway/auto/marks.js";
import { proposalLooksSecret } from "../../src/gateway/proposal/secret.js";
import { additionLink, captureDir, captureId, titleOfCapture } from "../../src/gateway/capture-flow.js";
import { changedFileTexts, doneChanges, REMEMBER, undoable, undoLast, UNDO_BUSY, type DoneChange } from "../../src/gateway/edit/changes.js";
import { lineCounts } from "../../src/gateway/edit/line-counts.js";
import { included } from "../../src/gateway/state/handbook.js";
import { hasDashboard, hasHealthTool } from "../../src/local/health-tool.js";
import { projects, registration } from "../../src/local/registry.js";
import { localCapture } from "../../src/gateway/state/local.js";
import { lockHolder } from "../../src/gateway/state/lock.js";
import { existingInstance, rawSettings, sessionKey } from "../../src/gateway/state/paths.js";
import { readSettings } from "../../src/gateway/state/settings.js";
import type { HomeChange, HomeFile, HomeText, HomeView } from "./contract.js";
import { captureFolders } from "./handbook-changes.js";
import { handbookFiles } from "./handbook-files.js";

// true: the handbook has the first screen. The catalog says it too.
export const hasHome = (instance: string): boolean => process.env.GCONTEXT_SERVE !== "1" && localCapture(rawSettings(existingInstance(instance).root));
function homeRoot(instance: string): string {
  if (!hasHome(instance)) throw new Error("This handbook has no such page.");
  return existingInstance(instance).root;
}

const json = <T>(file: string): T | undefined => { try { return JSON.parse(readFileSync(file, "utf8")) as T; } catch { return undefined; } };
const text = (file: string) => { try { return readFileSync(file, "utf8"); } catch { return null; } };
const oneLine = (value: string, size: number) => { const line = value.replace(/\s+/g, " ").trim(); return line.length > size ? `${line.slice(0, size - 1)}…` : line; };
const isGuide = (path: string) => basename(path) === "index.md";

// A capture runs: the worker has a mark (it waits 2 seconds after a session ends), or a command made a capture folder.
function reads(instance: string, root: string): boolean {
  if (workerRuns(root) && (runningMarks(root).length > 0 || waiting(root).some((mark) => !mark.tries))) return true;
  return !!lockHolder(existingInstance(instance).lock)?.trace;
}

// ---------- the list ----------

// The words that this screen does not use, in the reason of a failure.
const plainReason = (error: string) => oneLine(error.replace(/\bcaptures\b/gi, "sessions").replace(/\bcapture\b/gi, "session").replace(/\bproposals?\b/gi, "change").replace(/\baccept(ed)?\b/gi, "saved"), 160);
const again = (tries: number) => tries < MAX_TRIES ? "gcontext tries again at the next start of Claude Code." : "gcontext tries again when the session has new messages.";

function recordFiles({ change, before, after }: DoneChange, dir: string): HomeFile[] {
  const side = (name: string, path: string) => text(join(dir, name, ...path.split("/")));
  if (change.kind === "moved") return [{ path: change.from!, to: change.to!, added: 0, removed: 0, state: "changed" }];
  const had = new Set(before), has = new Set(after);
  const all = [...new Set([...before, ...after])].sort().map((path): HomeFile => ({
    path, ...(change.lines?.find((item) => item.path === path) ?? lineCounts(had.has(path) ? side("before", path) : null, has.has(path) ? side("after", path) : null)),
    state: !had.has(path) ? "new" : !has.has(path) ? "removed" : "changed",
  }));
  // The line of a guide that names a new file is no row of its own.
  return all.some((file) => file.state === "new" && !isGuide(file.path)) ? all.filter((file) => !isGuide(file.path)) : all;
}
function recordTitle({ change }: DoneChange, dir: string): string {
  if (change.kind === "capture") return change.title ?? "A session";
  if (change.agent === REMEMBER) return `Remembered: ${oneLine((text(join(dir, "after", ...(change.path ?? "").split("/"))) ?? "").trimEnd().split(/\r?\n/).at(-1)!.replace(/^[-*+]\s+/, ""), 120)}`;
  return `${change.label} ${change.kind === "new" ? "made" : change.kind === "moved" ? "moved" : change.kind === "removed" ? "removed" : "changed"} ${change.files ? "a folder" : change.kind === "rules" ? "the rules" : "a file"}`;
}

// The title of a session: the one of its capture folder, else the start of its first words (a capture that died early).
function sessionTitle(dir: string): string {
  const first = json<{ paragraphs?: Array<{ text?: unknown }> }>(join(dir, "source.json"))?.paragraphs?.[0]?.text;
  return titleOfCapture(dir) ?? (typeof first === "string" && first.trim() ? oneLine(first, 80) : "A session");
}

type Status = { status?: string; changed?: string[]; written?: string[]; removed?: string[]; accepted_at?: string };
type Empty = { time: string; session: string };
type Read = { changes: HomeChange[]; empty: Empty[]; waits: number; secretWait: boolean };

function readChanges(instance: string, root: string): Read {
  const records = doneChanges(instance).filter(({ change }) => change.title !== "Handbook write and Undo");
  const holder = lockHolder(existingInstance(instance).lock), worker = workerRuns(root);
  const newest = records.find(({ change }) => undoable(change))?.change.id;
  const changes: HomeChange[] = records.map((item) => {
    const { change } = item, dir = join(root, "changes", change.id);
    return { id: change.id, kind: change.kind === "capture" ? "session" : change.agent === REMEMBER ? "remembered" : "direct", title: recordTitle(item, dir), time: change.done ?? change.time,
      files: recordFiles(item, dir), ...(change.undone && { undone: change.undone }), ...(change.id === newest && { undo: true as const }) };
  });
  const recorded = new Set(records.flatMap(({ change }) => change.capture ? [change.capture] : []));
  const empty: Empty[] = [], marks = waiting(root);
  // Each session with its tries: the newest failure shows, and only while nothing later took the session.
  const failed: Array<HomeChange & { session: string }> = [], later = new Map<string, string>();
  const took = (session: string, time: string) => { if (time > (later.get(session) ?? "")) later.set(session, time); };
  let waits = 0, secretWait = false;
  for (const dir of captureFolders(instance)) {
    const id = captureId(instance, dir), session = basename(dirname(dir));
    const trace = json<{ startedAt?: string; status?: string; error?: string; stoppedAfter?: string }>(join(dir, "trace.json")), link = additionLink(dir);
    const open = ["waiting", "running"].includes(link?.status ?? "");
    const time = trace?.startedAt ?? (() => { try { return statSync(dir).mtime.toISOString(); } catch { return ""; } })();
    if (holder?.trace === id || open && (!!holder || worker)) { took(session, "9"); continue; }
    if (!trace && !link || trace?.stoppedAfter === "user") continue;
    if (recorded.has(id)) { took(session, time); continue; }
    if (link?.status === "accepted") {
      const status = json<Status>(join(dir, "addition", "status.json")) ?? {}, gone = new Set(status.removed ?? []);
      const paths = [...new Set([...status.written ?? status.changed ?? [], ...gone])].sort();
      const side = (name: string, path: string) => text(join(dir, "addition", name, path));
      const files = paths.map((path): HomeFile => ({ path, ...lineCounts(side("before", path), side("after", path)), state: gone.has(path) ? "removed" : side("before", path) === null ? "new" : "changed" }));
      if (files.length) changes.push({ id: `accepted:${id}`, kind: "session", title: titleOfCapture(dir) ?? "A session", time: status.accepted_at ?? time, files });
      else empty.push({ time, session });
      took(session, time);
    } else if (link?.status === "no-change") {
      // An automated session, or one with no prompt, is no news for a person (worker.ts).
      if (link.stopReason !== "automated run" && link.stopReason !== "no prompt of the person") empty.push({ time, session });
      took(session, time);
    } else if (link?.status === "proposed") {
      waits += 1;
      try { secretWait ||= proposalLooksSecret(join(dir, "addition")); } catch { /* One unreadable capture does not hide the others. */ }
      took(session, time);
    }
    else if (link?.status === "failed" || open || !link && trace) {
      const error = link?.error ?? trace?.error ?? (open ? "The session was not read to its end." : "");
      const mark = marks.find((item) => item.dir === id);
      failed.push({ id: `failed:${id}`, kind: "failed", title: sessionTitle(dir), time, files: [], session, dir,
        reason: plainReason(error), ...(mark && { again: again(mark.tries) }) });
    } else took(session, time);
  }
  const lost = (mark: AutoMark, time: string, why: string | undefined) => failed.push({ id: `failed:${mark.id}`, kind: "failed", title: "A session", time, files: [], session: sessionKey(mark.session), reason: plainReason(why ?? ""), again: again(mark.tries) });
  for (const mark of settled(root)) if (mark.state === "failed" && !mark.dir) lost(mark, mark.ended, mark.why);
  for (const mark of marks) if (mark.tries && mark.error && !mark.dir) lost(mark, mark.tried ?? mark.at, mark.error);
  const seen = new Set<string>();
  for (const { session, ...item } of failed.sort((a, b) => b.time.localeCompare(a.time))) {
    if (seen.has(session) || (later.get(session) ?? "") > item.time) continue;
    seen.add(session);
    changes.push(item);
  }
  // A record ID is its time, so two records of one moment stay in their order.
  const order = new Map(records.map(({ change }, index) => [change.id, index]));
  changes.sort((a, b) => b.time.localeCompare(a.time) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return { changes, empty, waits, secretWait };
}

// The marks of the map: what the newest accepted capture that is not undone made and changed. A guide marks its folder:
// its path with "/" at the end, "/" for the top.
function marksOf(instance: string): HomeView["marks"] {
  const found = doneChanges(instance).find(({ change }) => change.kind === "capture" && !change.undone);
  if (!found) return {};
  const had = new Set(found.before);
  return Object.fromEntries(found.after.map((path) => [isGuide(path) ? `${dirname(path) === "." ? "" : dirname(path)}/` : path, had.has(path) ? "changed" as const : "new" as const]));
}

// ---------- where the handbook is ----------

const homePath = (path: string) => { const home = homedir(); return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path; };
const git = (folder: string, ...args: string[]): Promise<{ code: number; out: string }> => new Promise((done) => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
  execFile("git", ["-C", folder, ...args], { env, timeout: 3000 }, (error, out) => done({ code: error ? typeof error.code === "number" ? error.code : -1 : 0, out: out.trim() }));
});
// true: in a git work tree, and not ignored. A guide of an ignored folder is ignored, unless git tracks it.
async function inGit(folder: string): Promise<boolean> {
  if ((await git(folder, "rev-parse", "--is-inside-work-tree")).out !== "true") return false;
  return (await git(folder, "check-ignore", "-q", "--", "index.md")).code === 1;
}

// ---------- the actions ----------

export const PAGE = 10;
const HomeRequest = z.object({ instance: z.string().min(1), limit: z.number().int().min(1).max(1000).optional() });
export async function homeView(body: unknown): Promise<HomeView> {
  const { instance, limit = PAGE } = HomeRequest.parse(body), root = homeRoot(instance), settings = readSettings(instance);
  // First the stamp: a change that comes while this reads gives an event.
  const stamp = homeStamp({ instance });
  const { changes, empty, waits, secretWait } = readChanges(instance, root);
  const shown = changes.slice(0, limit), last = changes.length > shown.length ? shown.at(-1)!.time : "";
  // The sessions that kept nothing: one line for each gap between two changes.
  const quiet = new Map<string, { after: string; time: string; sessions: Set<string> }>();
  for (const item of empty) {
    if (item.time < last) continue;
    const after = shown.findLast((change) => change.time > item.time)?.id ?? "";
    const line = quiet.get(after) ?? { after, time: item.time, sessions: new Set<string>() };
    line.sessions.add(item.session);
    if (item.time > line.time) line.time = item.time;
    quiet.set(after, line);
  }
  let files: HomeView["files"] = [], problem: string | undefined;
  try { files = await handbookFiles(settings.handbook, included(settings), new Map()); } catch { problem = "gcontext cannot read this folder."; }
  return {
    name: instance, traces: existingInstance(instance).traces, handbook: settings.handbook, path: homePath(settings.handbook), home: homedir(), git: await inGit(settings.handbook),
    running: reads(instance, root), reader: settings.reader.name, files, marks: marksOf(instance), changes: shown, older: changes.length - shown.length,
    quiet: [...quiet.values()].map(({ after, time, sessions }) => ({ after, time, sessions: sessions.size })), waits, ...(secretWait && { secretWait: true as const }), stamp: stamp.stamp, ...(hasDashboard() && { dashboard: true as const }), ...(hasHealthTool() && { health: true as const }), ...(problem && { problem }),
  };
}

// The text of one file of a change, with the lines that the change added (1 is the first line). An undone change, and a
// file that is gone, show the saved text with a word. Else the file as it is now. No id: a file of the handbook, also while
// the rules do not parse.
const FileRequest = z.object({ instance: z.string().min(1), id: z.string().min(1).max(400).optional(), path: z.string().min(1).max(1000) });
export function homeFile(body: unknown): HomeText {
  const { instance, id, path } = FileRequest.parse(body);
  homeRoot(instance);
  const now = () => { const settings = readSettings(instance); return included(settings).includes(path) ? text(join(settings.handbook, path)) : null; };
  if (id === undefined) {
    const found = now();
    if (found === null) throw new Error("This file is not in the handbook now.");
    return { path, text: found, added: [] };
  }
  let sides: ReturnType<typeof changedFileTexts>;
  if (id.startsWith("accepted:")) {
    const dir = captureDir(instance, join(existingInstance(instance).traces, id.slice("accepted:".length))), status = json<Status>(join(dir, "addition", "status.json"));
    if (status?.status !== "accepted" || ![...status.written ?? status.changed ?? [], ...status.removed ?? []].includes(path)) throw new Error("This change has no such file.");
    const side = (name: string) => text(join(dir, "addition", name, path));
    sides = { before: side("before"), after: status.removed?.includes(path) ? null : side("after"), now: now(), undone: false };
  } else sides = changedFileTexts(instance, id, path);
  const { before, after, now: current, undone } = sides;
  if (after === null) return { path, text: before ?? "", added: [], word: undone ? "Undone" : "Removed" };
  const mine = addedLines(before, after);
  if (undone) return { path, text: after, added: mine, word: "Undone" };
  if (current === null) return { path, text: after, added: mine, word: "Removed later" };
  const added = new Set(mine);
  return { path, text: current, added: current === after ? mine : pairs(after, current).filter(([from]) => added.has(from + 1)).map(([, to]) => to + 1) };
}

// The lines that stay, as pairs of line numbers from 0: the longest common list of lines. The equal start and end go
// first, so a large file with a small change is cheap. Over the limit the middle has no pair.
const LIMIT = 4_000_000;
const linesOf = (value: string) => value.split(/\r?\n/);
export function pairs(before: string, after: string): Array<[number, number]> {
  const a = linesOf(before), b = linesOf(after), out: Array<[number, number]> = [], tail: Array<[number, number]> = [];
  let start = 0, endA = a.length, endB = b.length;
  while (start < endA && start < endB && a[start] === b[start]) { out.push([start, start]); start += 1; }
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA -= 1; endB -= 1; tail.unshift([endA, endB]); }
  const rows = endA - start, cols = endB - start;
  if (rows && cols && rows * cols <= LIMIT) {
    const best = new Uint32Array((rows + 1) * (cols + 1)), at = (i: number, j: number) => i * (cols + 1) + j;
    for (let i = rows - 1; i >= 0; i--) for (let j = cols - 1; j >= 0; j--) best[at(i, j)] = a[start + i] === b[start + j] ? best[at(i + 1, j + 1)]! + 1 : Math.max(best[at(i + 1, j)]!, best[at(i, j + 1)]!);
    for (let i = 0, j = 0; i < rows && j < cols;) {
      if (a[start + i] === b[start + j]) out.push([start + i++, start + j++]);
      else if (best[at(i + 1, j)]! >= best[at(i, j + 1)]!) i += 1; else j += 1;
    }
  }
  return [...out, ...tail];
}
// The lines of the text after that the text before does not have. An empty line is no line.
export function addedLines(before: string | null, after: string): number[] {
  const kept = new Set(before === null ? [] : pairs(before, after).map(([, to]) => to));
  return linesOf(after).flatMap((line, index) => line.trim() && !kept.has(index) ? [index + 1] : []);
}

// Undo of the newest change: the code of gcontext undo, with its lock and its refusals. id: the change that the person
// sees as the newest one.
const UndoRequest = z.object({ instance: z.string().min(1), id: z.string().min(1).max(200) });
export async function homeUndo(body: unknown): Promise<{ undone: string }> {
  const { instance, id } = UndoRequest.parse(body);
  homeRoot(instance);
  try { return { undone: (await undoLast(instance, id))!.id }; }
  catch (error) { throw error instanceof Error && error.message === UNDO_BUSY ? new Error("gcontext reads a session now. Try again when it ends.") : error; }
}

// What the screen shows, as one short text: another text means that the screen must read again. folders: the folders to
// watch. It reads names and times only. A capture starts and ends with a mark or with the lock of the handbook.
export function homeStamp(body: unknown): { stamp: string; folders: string[] } {
  const { instance } = z.object({ instance: z.string().min(1) }).passthrough().parse(body), root = homeRoot(instance);
  const parts: unknown[] = [reads(instance, root)];
  const look = (file: string) => { try { const { mtimeMs, ctimeMs, size } = statSync(file); return [mtimeMs, ctimeMs, size]; } catch { return null; } };
  const names = (folder: string) => { try { return readdirSync(folder).sort(); } catch { return null; } };
  for (const folder of ["auto", "auto/running", "auto/settled"]) parts.push((names(join(root, folder)) ?? []).filter((name) => name.endsWith(".json")));
  for (const mark of waiting(root)) parts.push([mark.id, mark.tries, mark.error, mark.dir]);
  parts.push(names(join(root, "changes"))?.map((name) => [name, look(join(root, "changes", name, "change.json"))?.[0]]), look(join(root, "lock.released")), look(join(root, "settings.json")));
  let folder = "";
  try {
    const settings = readSettings(instance);
    folder = settings.handbook;
    parts.push(included(settings).map((path) => [path, look(join(folder, path))?.filter((_, index) => index !== 1)]));
  } catch { parts.push("not read"); }
  const project = projects().find(p => p.name === instance && p.phase === "active");
  const localFolders = project ? ["starts", "queue", "results"].map(key => join(registration(project.project), key)) : [];
  for (const dir of localFolders) parts.push((names(dir) ?? []).filter(f => f.endsWith(".json")).map(f => [f, look(join(dir, f))]));
  return { stamp: createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24), folders: [folder, join(root, "auto"), join(root, "changes"), ...localFolders].filter(Boolean) };
}
