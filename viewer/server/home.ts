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
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { sessionProblems } from "./session-problems.js";
import { problemText } from "../../src/local/problem.js";
import { queued, receiptOfChange, savedReceipt, savedReceipts, stoppedResults } from "../../src/local/recent.js";
import { sessionChange } from "../../src/local/session-change.js";
import { savedCaptureId } from "../../src/gateway/state/paths.js";
import { z } from "zod";
import { MAX_TRIES, running as runningMarks, settled, waiting, workerRuns, type AutoMark } from "../../src/gateway/auto/marks.js";
import { proposalLooksSecret } from "../../src/gateway/proposal/secret.js";
import { additionLink, captureDir, captureId, titleOfCapture } from "../../src/gateway/capture-flow.js";
import { changedFileTexts, doneChanges, findSavedCapture, REMEMBER, savedCapture, undoable, undoLast, undoTarget, UndoError, UNDO_BUSY, type DoneChange } from "../../src/gateway/edit/changes.js";
import { lineCounts } from "../../src/gateway/edit/line-counts.js";
import { included } from "../../src/gateway/state/handbook.js";
import { hasDashboard, hasHealthTool, healthKey } from "../../src/local/health-tool.js";
import { projects, registration, type Project } from "../../src/local/registry.js";
import { localCapture } from "../../src/gateway/state/local.js";
import { lockHolder } from "../../src/gateway/state/lock.js";
import { existingInstance, rawSettings, sessionKey } from "../../src/gateway/state/paths.js";
import { readSettings } from "../../src/gateway/state/settings.js";
import type { HomeChange, HomeFile, HomeMarks, HomeQuietResult, HomeText, HomeView } from "./contract.js";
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
  if (workerRuns(root) && (runningMarks(root).length > 0 || waiting(root).some((mark) => !mark.tries && !mark.patientTries))) return true;
  return !!lockHolder(existingInstance(instance).lock)?.trace;
}

// ---------- the list ----------

// The words that this screen does not use, in the reason of a failure.
const plainReason = (error: string) => oneLine(error.replace(/\bcaptures\b/gi, "sessions").replace(/\bcapture\b/gi, "session").replace(/\bproposals?\b/gi, "change").replace(/\baccept(ed)?\b/gi, "saved"), 160);
const newMessages = "Continue this session with new messages so gcontext can try again.";
function again(mark: AutoMark): string {
  if (mark.patientTries && mark.retryAfter && (!mark.tried || mark.retryAfter >= mark.tried)) {
    return `gcontext can try again at a project start at or after ${mark.retryAfter}.`;
  }
  return mark.tries < MAX_TRIES ? "gcontext tries again at the next start of Claude Code." : newMessages;
}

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
type Empty = { time: string; session: string; result?: HomeQuietResult };
type Read = { retryReason?: string; sessionQueued: boolean; changes: HomeChange[]; empty: Empty[]; waits: number; waitingCapture?: string; secretWait: boolean };

function readChanges(instance: string, root: string, project: Project | undefined): Read {
  const records = doneChanges(instance).filter(({ change }) => change.title !== "Handbook write and Undo");
  const holder = lockHolder(existingInstance(instance).lock), worker = workerRuns(root);
  const newest = records.find(({ change }) => undoable(change))?.change.id;
  const changes: HomeChange[] = records.map((item) => {
    const { change } = item, dir = join(root, "changes", change.id);
    return { id: change.id, kind: change.kind === "capture" ? "session" : change.agent === REMEMBER ? "remembered" : "direct", title: recordTitle(item, dir), time: change.done ?? change.time,
      files: recordFiles(item, dir), ...(change.undone && { undone: change.undone }), ...(change.id === newest && { undo: true as const }) };
  });
  const recorded = new Set(records.flatMap(({ change }) => change.capture ? [change.capture] : []));
  const empty: Empty[] = [];
  const folders = captureFolders(instance).map(dir => ({ dir, id: captureId(instance, dir) }));
  const localSessions = new Map<string, string>();
  const quietResults = new Map<string, HomeQuietResult>();
  const captured = new Set(folders.map(folder => folder.id));
  let retryReason: string | undefined;
  let sessionQueued = false;
  if (project) {
    const pending = queued(project);
    if (project.phase === "active") {
      const unfinished = pending.filter(end => !end.background && !existsSync(join(registration(project.project), "results", end.id + ".json")));
      sessionQueued = unfinished.some(end => !end.error && !end.code && !end.attempts);
      const retry = unfinished.find(end => end.error && (end.attempts ?? 0) < 8);
      if (retry) retryReason = problemText(retry.code, retry.host);
    }
    const changeIds = new Set(records.map(({ change }) => change.id));
    for (const receipt of savedReceipts(project)) {
      const key = JSON.stringify([receipt.host, receipt.session]);
      localSessions.set(receipt.id, key);
      if (!receipt.change) {
        const result = { receipt: receipt.id, title: receipt.title, time: receipt.time };
        quietResults.set(receipt.capture, result);
        if (!captured.has(receipt.capture) && !recorded.has(receipt.capture)) empty.push({ time: receipt.time, session: key, result });
        continue;
      }
      if (changeIds.has(receipt.change) || recorded.has(receipt.capture)) continue;
      changes.push({ id: receipt.change, receipt: receipt.id, kind: "session", title: receipt.title, time: receipt.time, files: [] });
      recorded.add(receipt.capture);
      changeIds.add(receipt.change);
    }
    for (const result of stoppedResults(project, pending)) {
      changes.push({ id: result.id, kind: "failed", title: result.title, time: result.time, files: [], reason: result.error });
    }
  }
  const byCapture = new Map<string, { reason?: string; again: string }>();
  // Each session with its tries: the newest failure shows, and only while nothing later took the session.
  const failed: Array<HomeChange & { session: string }> = [], later = new Map<string, string>();
  const took = (session: string, time: string) => { if (time > (later.get(session) ?? "")) later.set(session, time); };
  function retry(mark: AutoMark, time: string, reason: string | undefined, next: string) {
    if (mark.dir) byCapture.set(mark.dir, { reason, again: next });
    else {
      const key = sessionKey(mark.session);
      const title = key === mark.session ? `Session ID: ${mark.session}` : "A session";
      failed.push({ id: `failed:${mark.id}`, kind: "failed", title, time, files: [], session: key, reason: plainReason(reason ?? ""), again: next });
    }
  }
  for (const mark of waiting(root)) if ((mark.tries || mark.patientTries) && mark.error) retry(mark, mark.tried ?? mark.at, mark.error, again(mark));
  for (const mark of settled(root)) if (mark.state === "failed") retry(mark, mark.ended, mark.why,
    project && !mark.dir ? newMessages + " In the project folder, run gcontext log --all to see how many times it tried." : newMessages);
  let waitingCapture: string | undefined;
  let waits = 0, secretWait = false;
  for (const { id, dir } of folders) {
    const session = basename(dirname(dir));
    const trace = json<{ startedAt?: string; status?: string; error?: string; stoppedAfter?: string }>(join(dir, "trace.json")), link = additionLink(dir);
    const open = ["waiting", "running"].includes(link?.status ?? "");
    const time = trace?.startedAt ?? (() => { try { return statSync(dir).mtime.toISOString(); } catch { return ""; } })();
    if (holder?.trace === id || open && (!!holder || worker)) { took(session, "9"); continue; }
    if (!trace && !link || trace?.stoppedAfter === "user") continue;
    if (recorded.has(id)) { took(session, time); continue; }
    const detail = byCapture.get(id);
    if (detail || link?.status === "failed" || open || !link && trace) {
      const error = detail?.reason ?? link?.error ?? trace?.error ?? (open ? "The session was not read to its end." : "");
      failed.push({ id: `failed:${id}`, kind: "failed", title: sessionTitle(dir), time, files: [], session, dir,
        reason: plainReason(error), ...(detail && { again: detail.again }) });
      continue;
    }
    if (link?.status === "accepted") {
      const status = json<Status>(join(dir, "addition", "status.json")) ?? {}, gone = new Set(status.removed ?? []);
      const paths = [...new Set([...status.written ?? status.changed ?? [], ...gone])].sort();
      const side = (name: string, path: string) => text(join(dir, "addition", name, path));
      const files = paths.map((path): HomeFile => ({ path, ...lineCounts(side("before", path), side("after", path)), state: gone.has(path) ? "removed" : side("before", path) === null ? "new" : "changed" }));
      if (files.length) changes.push({ id: `accepted:${id}`, kind: "session", title: titleOfCapture(dir) ?? "A session", time: status.accepted_at ?? time, files, dir });
      else empty.push({ time, session: localSessions.get(session) ?? session, result: quietResults.get(id) });
      took(session, time);
    } else if (link?.status === "no-change") {
      // An automated session, or one with no prompt, is no news for a person (worker.ts).
      if (link.stopReason !== "automated run" && link.stopReason !== "no prompt of the person") empty.push({ time, session: localSessions.get(session) ?? session, result: quietResults.get(id) });
      took(session, time);
    } else if (link?.status === "proposed") {
      waits += 1;
      waitingCapture = waits === 1 ? dir : undefined;
      try { secretWait ||= proposalLooksSecret(join(dir, "addition")); } catch { /* One unreadable capture does not hide the others. */ }
      took(session, time);
    }
    else took(session, time);
  }
  const seen = new Set<string>();
  for (const { session, ...item } of failed.sort((a, b) => b.time.localeCompare(a.time))) {
    if (seen.has(session) || (later.get(session) ?? "") > item.time) continue;
    seen.add(session);
    changes.push(item);
  }
  // A record ID is its time, so two records of one moment stay in their order.
  const order = new Map(records.map(({ change }, index) => [change.id, index]));
  changes.sort((a, b) => b.time.localeCompare(a.time) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  return { retryReason, sessionQueued, changes, empty, waits, waitingCapture, secretWait };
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

export async function homeChange(body: unknown) {
  const target = z.union([
    z.object({ instance: z.string().min(1), id: z.string().min(1) }).strict(),
    z.object({ instance: z.string().min(1), receipt: z.string().min(1) }).strict(),
  ]).parse(body);
  const { instance } = target;
  homeRoot(instance);
  const project = projects().find(p => p.name === instance);
  let receipt = "receipt" in target && project ? savedReceipt(project, target.receipt) : undefined;
  if ("receipt" in target && (!receipt || receipt.error)) throw new Error("No saved session result with this ID.");
  const id = "id" in target ? target.id : receipt?.change;
  const record = id ? findSavedCapture(instance, id) : undefined;
  if (id && !record && !receipt && project) receipt = savedReceipts(project).find(row => row.change === id);
  if (!record && !receipt) throw new Error("No saved session change with this ID.");
  const saved = id && record ? await sessionChange(instance, id, record) : undefined;
  const change = saved?.change;
  if (change && project) receipt = receiptOfChange(project, change);
  const capture = change?.capture ? savedCaptureId(change.capture) : receipt?.capture;
  const related = project && receipt?.host === "claude" ? await sessionProblems(project.project, receipt.session) : { problems: [] };
  const traces = existingInstance(instance).traces;
  let source: string | undefined;
  if (capture?.includes("/")) {
    try { source = captureDir(instance, join(traces, capture)); } catch { /* The saved change outlives its capture folder. */ }
  }
  return { id, missingRecord: !!id && !record, name: instance, project: project && healthKey(project.project), traces, title: receipt?.title ?? change?.title ?? "Session changes",
    time: change?.done ?? receipt!.time, undone: change?.undone, files: saved?.files ?? [], items: receipt?.items ?? [], left: receipt?.left ?? [],
    ...related, captureDir: source };
}
export type HomeChangeDetail = Awaited<ReturnType<typeof homeChange>>;

export const PAGE = 10;
const HomeRequest = z.object({ instance: z.string().min(1), limit: z.number().int().min(1).max(1000).optional() });
export async function homeView(body: unknown): Promise<HomeView> {
  const { instance, limit = PAGE } = HomeRequest.parse(body), root = homeRoot(instance), settings = readSettings(instance);
  // First the stamp: a change that comes while this reads gives an event.
  const stamp = homeStamp({ instance });
  const project = projects().find(p => p.name === instance);
  const { retryReason, sessionQueued, changes, empty, waits, waitingCapture, secretWait } = readChanges(instance, root, project);
  const shown = changes.slice(0, limit), last = changes.length > shown.length ? shown.at(-1)!.time : "";
  // The sessions that kept nothing: one line for each gap between two changes.
  const quiet = new Map<string, { after: string; time: string; sessions: Set<string>; results: HomeQuietResult[] }>();
  for (const item of empty) {
    if (item.time < last) continue;
    const after = shown.findLast((change) => change.time > item.time)?.id ?? "";
    const line = quiet.get(after) ?? { after, time: item.time, sessions: new Set<string>(), results: [] };
    line.sessions.add(item.session);
    if (item.result) line.results.push(item.result);
    if (item.time > line.time) line.time = item.time;
    quiet.set(after, line);
  }
  let files: HomeView["files"] = [], problem: string | undefined;
  try { files = await handbookFiles(settings.handbook, included(settings), new Map()); } catch { problem = "gcontext cannot read this folder."; }
  return {
    name: instance, traces: existingInstance(instance).traces, handbook: settings.handbook, path: homePath(settings.handbook), home: homedir(), git: await inGit(settings.handbook),
    projectPhase: project?.phase, retryReason, sessionQueued, running: reads(instance, root), reader: settings.reader.name, files, marks: marksOf(instance), changes: shown, older: changes.length - shown.length,
    quiet: [...quiet.values()].map(({ after, time, sessions, results }) => ({ after, time, sessions: sessions.size, ...(results.length && { results: results.sort((a, b) => b.time.localeCompare(a.time) || b.receipt.localeCompare(a.receipt)) }) })), waits, waitingCapture, ...(secretWait && { secretWait: true as const }), stamp: stamp.stamp, ...(hasDashboard() && { dashboard: true as const }), ...(hasHealthTool() && { health: true as const }), ...(problem && { problem }),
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

// The Files page: the text of one file of the handbook now, and for each change of the list (ids, the newest first, at most
// 5) the lines of that text that the change added. A change that is undone, that has not this file, or whose lines are
// not in the text of now gives no lines. One call for the page, and only reads.
const MarksRequest = z.object({ instance: z.string().min(1), path: z.string().min(1).max(1000), ids: z.array(z.string().min(1).max(400)).max(5) }).strict();
export function homeMarks(body: unknown): HomeMarks {
  homeRoot(z.object({ instance: z.string().min(1) }).passthrough().parse(body).instance);
  const { instance, path, ids } = MarksRequest.parse(body);
  const { text: now } = homeFile({ instance, path });
  const marks: HomeMarks["marks"] = [];
  for (const id of ids) {
    let found: HomeText;
    try { found = homeFile({ instance, id, path }); } catch { continue; }
    if (found.word || found.text !== now || !found.added.length) continue;
    marks.push({ id, added: found.added });
  }
  return { path, text: now, marks };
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
const UndoRequest = z.object({ instance: z.string().min(1), id: z.string().min(1).max(200), scope: z.literal("selected").optional() });
export async function homeUndo(body: unknown): Promise<{ undone: string; time?: string }> {
  const { instance, id, scope } = UndoRequest.parse(body);
  homeRoot(instance);
  try {
    if (scope === "selected") {
      const change = await undoTarget(instance, id);
      return { undone: change.id, time: change.undone };
    }
    return { undone: (await undoLast(instance, id))!.id };
  }
  catch (error) {
    // A repeat of the same request after a lost reply can report the completed Undo.
    if (scope === "selected") {
      const completed = savedCapture(instance, id).change.undone;
      if (completed) return { undone: id, time: completed };
      if (error instanceof UndoError && (error.code === "changed" || error.code === "later")) {
        throw new Error(`${error.message}. Choose Cancel, then compare the saved change above with the current file${error.files.length === 1 ? "" : "s"} before editing.`);
      }
    }
    throw error instanceof Error && error.message === UNDO_BUSY ? new Error("gcontext reads a session now. Try again when it ends.") : error;
  }
}

// What the screen shows, as one short text: another text means that the screen must read again. folders: the folders to
// watch. It reads names and times only. A capture starts and ends with a mark or with the lock of the handbook.
export function homeStamp(body: unknown): { stamp: string; folders: string[] } {
  const { instance } = z.object({ instance: z.string().min(1) }).passthrough().parse(body), root = homeRoot(instance);
  const parts: unknown[] = [reads(instance, root)];
  const look = (file: string) => { try { const { mtimeMs, ctimeMs, size } = statSync(file); return [mtimeMs, ctimeMs, size]; } catch { return null; } };
  const names = (folder: string) => { try { return readdirSync(folder).sort(); } catch { return null; } };
  for (const folder of ["auto", "auto/running", "auto/settled"]) parts.push((names(join(root, folder)) ?? []).filter((name) => name.endsWith(".json")));
  for (const mark of waiting(root)) parts.push([mark.id, mark.tries, mark.patientTries, mark.retryAfter, mark.tried, mark.error, mark.dir]);
  parts.push(names(join(root, "changes"))?.map((name) => [name, look(join(root, "changes", name, "change.json"))?.[0]]), look(join(root, "lock.released")), look(join(root, "settings.json")));
  let folder = "";
  try {
    const settings = readSettings(instance);
    folder = settings.handbook;
    parts.push(included(settings).map((path) => [path, look(join(folder, path))?.filter((_, index) => index !== 1)]));
  } catch { parts.push("not read"); }
  const project = projects().find(p => p.name === instance);
  parts.push(project?.phase);
  const localFolders = project?.phase === "active" ? ["starts", "queue", "results"].map(key => join(registration(project.project), key)) : [];
  for (const dir of localFolders) parts.push((names(dir) ?? []).filter(f => f.endsWith(".json")).map(f => [f, look(join(dir, f))]));
  return { stamp: createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 24), folders: [folder, join(root, "auto"), join(root, "changes"), ...localFolders].filter(Boolean) };
}
