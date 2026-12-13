// Direct changes of a handbook ("no edit mode, direct changes"): an agent
// with the switch Change files on (its agent file, src/gateway/agents/presets.ts) changes the handbook files at once,
// through the write tools of its MCP door (src/gateway/server/mcp.ts). Each change has a record in the state folder,
// never in the handbook folder:
//   <state folder>/changes/<id>/change.json   the time, the agent, the kind (new, changed, moved, removed), the paths,
//                                              for a move from and to, for a folder its files, the time done, and the
//                                              time undone after an Undo
//   <state folder>/changes/<id>/before/       the touched files before the change, at their paths in the handbook
//   <state folder>/changes/<id>/after/        the touched files after the change, at their paths in the handbook
// A save of the agent that replaces the rules (PUT /rules/<name>, src/gateway/server/rules-route.ts) has a record of the
// kind rules: its path is rules.md of the state folder, not a file of the handbook, and before/ and after/ hold that
// file. Its Undo takes the lock of the handbook, as a save of the Rules page: a capture reads the rules.
// An accepted capture of a handbook of the local version (state/local.ts) has a record of the kind capture: its files
// before and after, as lists, its title, its capture folder, its lines per file, and facts-before.json: what the fact
// index knew of these files. The Accept makes it (recordCapture), also the Accept of the page. The Changes list does not
// show it: it shows the accepted captures already. gcontext undo (undoLast) takes back the newest record that is not
// undone, a capture or a direct change, and puts the fact index back by code.
// The id starts with the time, so the folder names sort by time. The tool call saves the record and the before copies
// first, then changes the files, then saves the after copies and the time done. A change that fails leaves no record.
// Undo of one change puts its before copies back, only while every path is still as that change left it.
// No model call here. A move or a remove updates the fact index by code, only when the lock of the handbook is free at
// once: a capture or a build that runs makes it skip, and the next build reads those files. The tool call never waits.
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { promptFile } from "../prompt.js";
import { hash, isIndex, load, save, type Entry, type FileRecord, type Ledger } from "../facts/ledger.js";
import { factIndexMode, indexMetadata } from "../facts/preparation.js";
import { handbookAgents, readAgent, reads } from "../agents/presets.js";
import { assertNoLink, included, paths, readSetup, stamp } from "../state/handbook.js";
import { lockHeld, takeLock } from "../state/lock.js";
import { existingInstance, instancePaths, savedCaptureId } from "../state/paths.js";
import { CAPTURE_RUNNING } from "../state/rules-text.js";
import { lineCounts } from "./line-counts.js";

// The prompt that the owner pastes into an agent with Change files on.
const PROMPT = promptFile(new URL("edit-prompt.md", import.meta.url));
export const editPrompt = (name: string) => PROMPT({ name });
// The answers of a write tool of the door that does not change files: the switch of the agent is off, or the address of
// the door names no agent.
const OFF = promptFile(new URL("change-off.md", import.meta.url));
const NO_AGENT = promptFile(new URL("change-no-agent.md", import.meta.url));
// The refusal of an Undo when a newer change touched a path of the change.
export const CHANGED_LATER = "Changed again later. Undo the newer change first.";

// The agent of the record of gcontext remember (remember.ts): the person asked for the line.
export const REMEMBER = "remember";

export type ChangeKind = "new" | "changed" | "moved" | "removed" | "rules" | "capture";
export type ChangedLines = { path: string; added: number; removed: number };
// What a write tool is about to do. A folder move or a folder remove names the files of the folder now (files), as paths
// of the handbook. A folder path has no "/" at the end here.
export type Planned =
  | { kind: "new" | "changed"; path: string }
  | { kind: "rules"; path: "rules.md" }
  | { kind: "moved"; from: string; to: string; files?: string[] }
  | { kind: "removed"; path: string; files?: string[] };
// One record. paths: every file that the change touches, before and after. agent: the ID, label: the name that a person
// sees, or "an agent" when the agent did not say its ID. index: for a move or a remove, the fact index took it by code (updated), or it was busy (skipped).
export type Change = {
  id: string; time: string; agent: string; label: string; kind: ChangeKind; paths: string[];
  path?: string; from?: string; to?: string; files?: string[];
  done?: string; undone?: string; index?: "updated" | "skipped";
  // Of a capture: the files before and after, the title, the capture folder (its path under traces/), and the lines.
  before?: string[]; after?: string[]; title?: string; capture?: string; lines?: ChangedLines[];
};
// A row of the list: blocked, the change is not undone and a newer change touched one of its paths.
export type DirectKind = Exclude<ChangeKind, "capture">;
export type ChangeRow = Omit<Change, "kind"> & { kind: DirectKind; blocked?: true };

const folder = (name: string) => instancePaths(name).changes;
const handbookRoot = (name: string) => realpathSync(readSetup(name).handbook);
const at = (root: string, path: string) => join(root, ...path.split("/"));
// The folder that the paths of a change are in: the state folder for the rules, else the handbook folder.
const rootOf = (name: string, kind: ChangeKind) => kind === "rules" ? dirname(instancePaths(name).rules) : handbookRoot(name);

// The refusal of a write tool of the door, or undefined when the agent of the address may change files.
export function changeRefusal(name: string, agent?: string): string | undefined {
  if (!agent) return NO_AGENT({ name });
  let found;
  try { found = readAgent(name, agent); } catch { found = undefined; }
  return found && found.changeFiles === true && reads(found) ? undefined : OFF({ name });
}

// The count of the agents of a handbook that can change files: the switch on, and the agent reads.
export const writers = (name: string) => handbookAgents(name).agents.filter((agent) => agent.changeFiles === true && reads(agent)).length;

// The files before and after a change, as paths of the handbook.
type Shape = { kind: ChangeKind; path?: string; from?: string; to?: string; files?: string[]; before?: string[]; after?: string[] };
function sides(change: Shape): { before: string[]; after: string[] } {
  if (change.kind === "capture") return { before: change.before ?? [], after: change.after ?? [] };
  if (change.kind === "new") return { before: [], after: [change.path!] };
  if (change.kind === "changed" || change.kind === "rules") return { before: [change.path!], after: [change.path!] };
  if (change.kind === "removed") return { before: change.files ?? [change.path!], after: [] };
  const from = change.from!.replace(/\/$/, ""), to = change.to!.replace(/\/$/, "");
  if (!change.files) return { before: [from], after: [to] };
  return { before: change.files, after: change.files.map((file) => `${to}${file.slice(from.length)}`) };
}

// A new record folder: the time first, then a number for two changes in the same millisecond.
function newRecord(name: string): { id: string; dir: string } {
  mkdirSync(folder(name), { recursive: true });
  const time = stamp();
  for (let count = 1; ; count += 1) {
    const id = `${time}-${String(count).padStart(2, "0")}`;
    const dir = join(folder(name), id);
    try { mkdirSync(dir); return { id, dir }; }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error; }
  }
}

const writeRecord = (dir: string, change: Change) => {
  writeFileSync(join(dir, "change.json.next"), `${JSON.stringify(change, null, 2)}\n`);
  renameSync(join(dir, "change.json.next"), join(dir, "change.json"));
};
function copyFiles(root: string, list: string[], to: string) {
  for (const path of list) {
    mkdirSync(dirname(at(to, path)), { recursive: true });
    cpSync(at(root, path), at(to, path));
  }
}

// One change of a write tool. The record and the before copies first, then apply (the change of the files), then the
// after copies, the fact index for a move or a remove, and the time done. A change that throws leaves no record.
export async function recordChange<T>(name: string, agent: string, planned: Planned, apply: () => T): Promise<T> {
  const root = rootOf(name, planned.kind);
  const { id, dir } = newRecord(name);
  const { before, after } = sides(planned);
  let label = agent || "an agent";
  try { if (agent) label = readAgent(name, agent)?.label ?? agent; } catch { label = agent; }
  const change: Change = {
    id, time: new Date().toISOString(), agent, label, kind: planned.kind, paths: [...new Set([...before, ...after])],
    ...(planned.kind === "moved" ? { from: planned.from + (planned.files ? "/" : ""), to: planned.to + (planned.files ? "/" : "") } : { path: planned.path + ((planned as Shape).files ? "/" : "") }),
    ...((planned as Shape).files && { files: (planned as Shape).files }),
  };
  let result: T;
  try {
    copyFiles(root, before, join(dir, "before"));
    writeRecord(dir, change);
    result = apply();
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  copyFiles(root, after, join(dir, "after"));
  const index = planned.kind === "moved" || planned.kind === "removed"
    ? await factsByCode(name, planned.kind === "moved" ? before.map((path, i) => [path, after[i]!] as [string, string]) : [], planned.kind === "removed" ? before : [])
    : undefined;
  writeRecord(dir, { ...change, done: new Date().toISOString(), ...(index && { index }) });
  return result;
}

// The fact index by code: a moved file takes its facts, its record, and its guide fingerprint to its new path. A removed
// file loses them. Only when the lock of the handbook is free now: a wait of -1 ms makes takeLock throw at once when a
// capture or a build holds it. No fact index: nothing to update. No model call.
async function factsByCode(name: string, moves: Array<[string, string]>, gone: string[], locked = false): Promise<"updated" | "skipped" | undefined> {
  let lock: Awaited<ReturnType<typeof takeLock>> | undefined;
  if (!locked) try { lock = await takeLock(existingInstance(name).lock, -1); } catch { return "skipped"; }
  try {
    const file = paths(name).ledger;
    const ledger = load(file);
    if (!ledger) return undefined;
    const guides = ledger.preparation?.guides;
    for (const [from, to] of moves) {
      for (const entry of ledger.entries) if (entry.file === from) entry.file = to;
      if (ledger.files[from]) { ledger.files[to] = ledger.files[from]!; delete ledger.files[from]; }
      if (guides && guides[from] !== undefined) { guides[to] = guides[from]!; delete guides[from]; }
    }
    const lost = new Set(gone);
    ledger.entries = ledger.entries.filter((entry) => !lost.has(entry.file));
    for (const path of lost) { delete ledger.files[path]; if (guides) delete guides[path]; }
    save(file, ledger);
    return "updated";
  } catch { return "skipped"; }
  finally { await lock?.release(); }
}

function readRecord(name: string, id: string): { change: Change; dir: string } | undefined {
  if (!/^[0-9TZ-]+$/.test(id)) return undefined;
  const dir = join(folder(name), id);
  try { return { change: JSON.parse(readFileSync(join(dir, "change.json"), "utf8")) as Change, dir }; } catch { return undefined; }
}

export function findSavedCapture(name: string, id: string) {
  const found = readRecord(name, id);
  return found?.change.done && found.change.kind === "capture" && found.change.id === id ? found : undefined;
}

export function savedCapture(name: string, id: string) {
  const found = findSavedCapture(name, id);
  if (!found) throw new Error("No saved session change with this ID.");
  return found;
}

// The kind of what is at a path of the handbook now: a file, something else, or nothing. A link on the way is not a file.
function state(root: string, path: string): "file" | "other" | "none" {
  let real = root;
  const parts = path.split("/");
  for (const [index, part] of parts.entries()) {
    real = join(real, part);
    let stat;
    try { stat = lstatSync(real); } catch { return "none"; }
    if (stat.isSymbolicLink()) return "other";
    if (index === parts.length - 1) return stat.isFile() ? "file" : "other";
    if (!stat.isDirectory()) return "other";
  }
  return "none";
}

// The paths that are not as the change left them. An after path holds the after copy; a path that the change emptied (a
// removed file, the old path of a move) is still absent.
function changedSince(root: string, dir: string, change: Change): string[] {
  const { before, after } = sides(change);
  const kept = new Set(after);
  return [
    ...after.filter((path) => state(root, path) !== "file" || !readFileSync(at(root, path)).equals(readFileSync(at(join(dir, "after"), path)))),
    ...before.filter((path) => !kept.has(path) && state(root, path) !== "none"),
  ];
}
const asLeft = (root: string, dir: string, change: Change): boolean => !changedSince(root, dir, change).length;

// The direct changes of a handbook that are done, newest first. A capture record is not one.
export function directChanges(name: string): ChangeRow[] {
  existingInstance(name);
  if (!existsSync(folder(name))) return [];
  const roots = new Map<ChangeKind, string>();
  const root = (kind: ChangeKind) => roots.get(kind) ?? roots.set(kind, rootOf(name, kind)).get(kind)!;
  return readdirSync(folder(name)).sort().reverse().flatMap((id): ChangeRow[] => {
    const found = readRecord(name, id);
    const kind = found?.change.kind;
    if (!found?.change.done || kind === undefined || kind === "capture") return [];
    return [{ ...found.change, kind, ...(!found.change.undone && !asLeft(root(found.change.kind), found.dir, found.change) && { blocked: true as const }) }];
  });
}

// The text of a change before and after. A folder change shows its files, one path for each line. null: no such side.
export function changeTexts(name: string, id: string): { before: string | null; after: string | null } {
  const found = readRecord(name, id);
  if (!found?.change.done) throw new Error("No such direct change.");
  const { before, after } = sides(found.change);
  if (found.change.files) return { before: before.join("\n"), after: after.length ? after.join("\n") : null };
  const read = (side: string, list: string[]) => list.length ? readFileSync(at(join(found.dir, side), list[0]!), "utf8") : null;
  return { before: read("before", before), after: read("after", after) };
}

// The folders that hold nothing after an Undo go, up to the root of the handbook.
function prune(root: string, at: string) {
  for (let place = at; place.startsWith(`${root}${sep}`) && existsSync(place) && !readdirSync(place).length; place = dirname(place)) rmdirSync(place);
}

// Undo of one change: its paths must be as it left them, else CHANGED_LATER. A path that the change made goes, and the
// before copies come back. The fact index takes the reverse of a move, and loses the facts of a file that the change
// made, by code, as for a change. The record gets the time undone. The Undo of the rules takes the lock with no wait, as
// a save of the Rules page: a running capture makes it refuse with CAPTURE_RUNNING.
export async function undoChange(name: string, id: string): Promise<Change> {
  const paths = existingInstance(name);
  const found = readRecord(name, id);
  if (!found?.change.done || found.change.kind === "capture") throw new Error("No such direct change.");
  if (found.change.kind !== "rules") return undoFiles(name, found.change, found.dir);
  let lock: Awaited<ReturnType<typeof takeLock>>;
  try { lock = await takeLock(paths.lock, 0); }
  catch (error) { if (lockHeld(paths.lock)) throw new Error(CAPTURE_RUNNING); throw error; }
  try { return await undoFiles(name, found.change, found.dir); } finally { await lock.release(); }
}
// locked: the caller holds the lock of the handbook.
async function undoFiles(name: string, change: Change, dir: string, locked = false): Promise<Change> {
  if (change.undone) throw new Error("This change is undone already.");
  const root = rootOf(name, change.kind);
  if (!asLeft(root, dir, change)) throw new Error(CHANGED_LATER);
  const { before, after } = sides(change);
  if (change.kind !== "rules") {
    // The change itself was checked when it was made, and a moved folder can hold files that are not Markdown.
    for (const path of new Set([...before, ...after])) assertNoLink(root, path);
  }
  const had = new Set(before);
  for (const path of after) if (!had.has(path)) { unlinkSync(at(root, path)); prune(root, dirname(at(root, path))); }
  for (const path of before) {
    const target = at(root, path);
    mkdirSync(dirname(target), { recursive: true });
    cpSync(at(join(dir, "before"), path), `${target}.gcontext-undo`);
    renameSync(`${target}.gcontext-undo`, target);
  }
  if (change.kind === "moved") await factsByCode(name, after.map((path, i) => [path, before[i]!] as [string, string]), [], locked);
  if (change.kind === "new") await factsByCode(name, [], after, locked);
  if (change.kind === "capture") factsBack(name, dir, [...new Set([...before, ...after])]);
  const next = { ...change, undone: new Date().toISOString() };
  writeRecord(dir, next);
  return next;
}

// The record of an accepted capture of a handbook of the local version. accept writes the files of the proposal; its
// caller holds the lock of the handbook. changed: the files that the proposal changes. The before copies and the facts
// first, then accept, then the after copies. An Accept that throws leaves no record, and one that writes nothing too.
// facts-before.json: the entries, the records, and the guide fingerprints of the fact index that this Accept replaces.
type FactsBefore = { entries: Entry[]; files: Record<string, FileRecord>; guides: Record<string, [before: string | null, after: string | null]> };
export async function recordCapture<T extends { written: string[]; removed: string[] }>(name: string, capture: string, title: string | undefined, changed: string[], accept: () => Promise<T>): Promise<T> {
  const root = handbookRoot(name), ledgerFile = paths(name).ledger;
  const { id, dir } = newRecord(name);
  let result: T;
  let known: Ledger | undefined;
  const present = changed.filter((path) => state(root, path) === "file");
  const change: Change = { id, time: new Date().toISOString(), agent: "", label: "gcontext", kind: "capture", paths: changed, before: present, after: changed, capture, ...(title && { title }) };
  try {
    copyFiles(root, present, join(dir, "before"));
    known = load(ledgerFile);
    writeRecord(dir, change);
    result = await accept();
  } catch (error) {
    rmSync(dir, { recursive: true, force: true });
    throw error;
  }
  // A trimmed Accept leaves files out.
  const touched = new Set([...result.written, ...result.removed]);
  if (!touched.size) { rmSync(dir, { recursive: true, force: true }); return result; }
  const before = present.filter((path) => touched.has(path)), after = [...new Set(result.written)];
  finishCapture(root, ledgerFile, dir, change, known, before, after, touched);
  return result;
}
function finishCapture(root:string, ledgerFile:string, dir:string, change:Change, known:Ledger|undefined,
  before:string[], after:string[], touched:Set<string>) {
  copyFiles(root, after, join(dir, "after"));
  const now = load(ledgerFile)?.preparation?.guides ?? {}, old = known?.preparation?.guides ?? {};
  const facts: FactsBefore = {
    entries: (known?.entries ?? []).filter((entry) => touched.has(entry.file)),
    files: Object.fromEntries(Object.entries(known?.files ?? {}).filter(([path]) => touched.has(path))),
    guides: Object.fromEntries([...new Set([...Object.keys(old), ...Object.keys(now)])].filter((path) => old[path] !== now[path]).map((path) => [path, [old[path] ?? null, now[path] ?? null]])),
  };
  writeFileSync(join(dir, "facts-before.json"), `${JSON.stringify(facts)}\n`);
  const text = (side: string, path: string) => { try { return readFileSync(at(join(dir, side), path), "utf8"); } catch { return null; } };
  const lines = [...touched].sort().map((path) => ({ path, ...lineCounts(before.includes(path) ? text("before", path) : null, after.includes(path) ? text("after", path) : null) }));
  writeRecord(dir, { ...change, paths: [...new Set([...before, ...after])], before, after, lines, done: new Date().toISOString() });
}

// A killed helper can leave the test page between its write and recording the after copy.
// Only the change of an actual test request can be finished here. The test never changes the index.
export function interruptedTestPage(name:string, requests:Set<string>, page:string, expected:Buffer) {
  const root = handbookRoot(name);
  if (!existsSync(folder(name)) || !readFileSync(at(root,page)).equals(expected)) return;
  for (const id of readdirSync(folder(name)).sort().reverse()) {
    const found = readRecord(name,id);
    const change = found?.change;
    if (!found || !change?.capture || !requests.has(change.capture) || change.kind !== "capture" || change.undone ||
        change.before?.length !== 0 || change.paths.length !== 1 || change.paths[0] !== page) continue;
    if (!change.done) {
      const ledger = paths(name).ledger;
      finishCapture(root, ledger, found.dir, change, load(ledger), [], [page], new Set([page]));
    }
    return id;
  }
}

// The fact index of the files of an undone capture, by code: the entries and the records that it had before the Accept.
// A guide fingerprint comes back only when it is still the one of the Accept. The vectors stay: their cache has the text
// of each fact as its key, and the next capture adds what is missing. The caller holds the lock of the handbook.
function factsBack(name: string, dir: string, touched: string[]): void {
  const file = paths(name).ledger, ledger = load(file);
  if (!ledger) return;
  const facts = JSON.parse(readFileSync(join(dir, "facts-before.json"), "utf8")) as FactsBefore;
  const list = new Set(touched);
  ledger.entries = [...ledger.entries.filter((entry) => !list.has(entry.file)), ...facts.entries];
  for (const path of list) delete ledger.files[path];
  Object.assign(ledger.files, facts.files);
  const guides = ledger.preparation?.guides;
  if (guides) for (const [path, [before, after]] of Object.entries(facts.guides)) {
    if ((guides[path] ?? null) !== after) continue;
    if (before === null) delete guides[path]; else guides[path] = before;
  }
  save(file, ledger);
}

// The records of the accepted captures, newest first: for gcontext log and the start line.
export function* savedCaptures(name: string): Generator<Change> {
  const dir = folder(name);
  if (!existsSync(dir)) return;
  for (const id of readdirSync(dir).sort().reverse()) {
    const change = readRecord(name, id)?.change;
    if (change?.kind === "capture" && change.done) {
      yield { ...change, ...(change.capture && { capture: savedCaptureId(change.capture) }) };
    }
  }
}

export function captureRecords(name: string): Change[] {
  return [...savedCaptures(name)];
}

// Every change that is done, newest first, also the captures and the rules: for the first screen of the viewer
// (viewer/server/home.ts). before, after: the files of each side.
export type DoneChange = { change: Change; before: string[]; after: string[] };
export function doneChanges(name: string): DoneChange[] {
  if (!existsSync(folder(name))) return [];
  return readdirSync(folder(name)).sort().reverse().flatMap((id): DoneChange[] => {
    const change = readRecord(name, id)?.change;
    return change?.done ? [{ change: { ...change, ...(change.capture && { capture: savedCaptureId(change.capture) }) }, ...sides(change) }] : [];
  });
}
// One file of a change: its text before and after (null: no file on that side), and its text in the handbook now.
export function changedFileTexts(name: string, id: string, path: string): { before: string | null; after: string | null; now: string | null; undone: boolean } {
  const found = readRecord(name, id);
  if (!found?.change.done || !found.change.paths.includes(path)) throw new Error("This change has no such file.");
  const { before, after } = sides(found.change), root = rootOf(name, found.change.kind);
  const read = (side: "before" | "after", list: string[]) => list.includes(path) ? readFileSync(at(join(found.dir, side), path), "utf8") : null;
  return { before: read("before", before), after: read("after", after), now: state(root, path) === "file" ? readFileSync(at(root, path), "utf8") : null, undone: !!found.change.undone };
}

// The lines of gcontext remember, newest first, for gcontext log. line: the last line of the file after it.
export function rememberedLines(name: string): Array<{ time: string; path: string; line: string; undone: boolean; lines: ChangedLines }> {
  if (!existsSync(folder(name))) return [];
  return readdirSync(folder(name)).sort().reverse().flatMap((id) => {
    const found = readRecord(name, id), change = found?.change;
    if (!change?.done || change.agent !== REMEMBER || change.kind !== "new" && change.kind !== "changed") return [];
    const { before, after } = changeTexts(name, id);
    return [{ time: change.time, path: change.path!, line: (after ?? "").trimEnd().split(/\r?\n/).at(-1)!.replace(/^[-*+]\s+/, ""), undone: !!change.undone, lines: { path: change.path!, ...lineCounts(before, after) } }];
  });
}

// What an Undo takes back, as a person reads it: the title of the capture, or the change of one file.
export const changeTitle = (change: Change): string => change.kind === "capture" ? change.title ?? change.capture ?? change.id
  : change.agent === REMEMBER ? `the line of gcontext remember in ${change.path}`
  : change.kind === "moved" ? `${change.from} moved to ${change.to}` : `${change.path} ${change.kind}`;

// true: gcontext undo takes it, when it is the newest one.
export const undoable = (change: Change): boolean => !!change.done && !change.undone && change.kind !== "rules";

// gcontext undo: the newest change that is not undone, a capture or a direct change, never a change of the rules. With
// the lock of the handbook, with no wait. undefined: nothing to undo. A file that is not as the change left it: the
// refusal names it, and nothing changes. The session of a capture stays captured.
// expected: the change that the person sees as the newest one (the Undo of the viewer). Another one: UNDO_OTHER.
export const UNDO_BUSY = "A capture runs. Try again when it ends.";
export const UNDO_OTHER = "The handbook changed again. Look at the newest change first.";
export class UndoError extends Error {
  constructor(readonly code: "changed" | "later" | "busy", message: string, readonly files: string[] = []) { super(message); }
}
async function undoLock(name: string) {
  const path = existingInstance(name).lock;
  try { return await takeLock(path, 0); }
  catch (error) { if (lockHeld(path)) throw new UndoError("busy", UNDO_BUSY); throw error; }
}
export async function undoTarget(name: string, id: string): Promise<Change> {
  const lock = await undoLock(name);
  try {
    const rows = doneChanges(name);
    const index = rows.findIndex(r => r.change.id === id);
    if (index < 0) throw Error("Unknown change ID.");
    const selected = rows[index]!.change;
    if (selected.kind !== "capture" || selected.undone) throw Error("Choose an active capture change.");
    for (const row of rows.slice(0, index)) {
      if (row.change.undone) continue;
      const path = row.change.paths.find(p => selected.paths.includes(p));
      if (path) throw new UndoError("later", path + " changed again in " + row.change.id, [path]);
    }
    const found = readRecord(name, id)!;
    const moved = changedSince(rootOf(name, selected.kind), found.dir, selected);
    if (moved.length) throw new UndoError("changed", "Changed since capture: " + moved.join(", "), moved);
    return await undoFiles(name, selected, found.dir, true);
  } finally {
    await lock.release();
  }
}
export async function undoLast(name: string, expected?: string): Promise<Change | undefined> {
  const lock = await undoLock(name);
  try {
    const ids = existsSync(folder(name)) ? readdirSync(folder(name)).sort().reverse() : [];
    const found = ids.map((id) => readRecord(name, id)).find((item) => item && undoable(item.change));
    if (expected !== undefined && found?.change.id !== expected) throw new Error(UNDO_OTHER);
    if (!found) return undefined;
    const moved = changedSince(rootOf(name, found.change.kind), found.dir, found.change);
    if (moved.length) throw new UndoError("changed", `${moved.length === 1 ? "This file" : "These files"} changed after "${changeTitle(found.change)}": ${moved.join(", ")}. Nothing is undone. Use git to take the change back.`, moved);
    return await undoFiles(name, found.change, found.dir, true);
  } finally { await lock.release(); }
}

// The count of the files that direct changes touched and that the fact index does not know as they are now: a file
// with another text, a new file, a file that is gone, or a guide index.md with another text. A moved file counts one
// time, by its new path, also when its old path is behind too. 0 with no fact index.
export function behindFiles(name: string): number {
  existingInstance(name);
  if (!existsSync(folder(name))) return 0;
  let ledger;
  try { ledger = load(paths(name).ledger); } catch { return 0; }
  if (!ledger) return 0;
  const setup = readSetup(name);
  const all = included(setup), now = new Set(all);
  const metadata = indexMetadata(setup.handbook, all, factIndexMode(setup));
  const behind = (path: string): boolean => {
    const here = now.has(path);
    if (!isIndex(path)) return here ? ledger.files[path]?.hash !== hash(readFileSync(join(setup.handbook, path), "utf8")) : ledger.files[path] !== undefined;
    if (!here) return false;
    const print = hash(`${path}\n${readFileSync(join(setup.handbook, path), "utf8")}`);
    // A guide is behind when it guides files and the fact index knows its text for none of them.
    const guided = Object.entries(metadata.guides).filter(([, guide]) => guide === print).map(([file]) => file);
    return guided.length > 0 && !guided.some((file) => ledger.preparation?.guides[file] === print);
  };
  // Each unit is one file: a path, or the old and the new path of a moved file, named by the new path.
  const units = new Map<string, string[]>();
  for (const change of directChanges(name)) {
    if (change.kind === "rules") continue;
    const { before, after } = sides(change);
    if (change.kind === "moved") before.forEach((path, i) => units.set(after[i]!, [...new Set([...(units.get(after[i]!) ?? []), path, after[i]!])]));
    else for (const path of change.paths) units.set(path, [...new Set([...(units.get(path) ?? []), path])]);
  }
  const counted = new Set<string>();
  let count = 0;
  for (const [key, list] of units) {
    if (counted.has(key)) continue;
    if (list.some(behind)) { count += 1; list.forEach((path) => counted.add(path)); }
  }
  return count;
}
