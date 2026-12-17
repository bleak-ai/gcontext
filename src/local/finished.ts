import { randomUUID } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { hostStore, transcript } from "../cli/setup/usage.js";
import { waitingNotes, withQueueLock } from "../../health/src/check-queue.mjs";
import { takeLock } from "../gateway/state/lock.js";
import { QUIET_MS } from "../readers/claude-code/cuts.js";
import { configRoot, type Host } from "./install.js";
import { autoOf, healthData, healthKey, healthToolRoot, requestCheck } from "./health-tool.js";
import { endSession } from "./events.js";
import { inside, json, keyOf, local, plain, projects, record, registered, registration, safe, sha, type Project } from "./registry.js";

export type Start = {
  id: string; session: string; start: string; ended: boolean; endedAt?: string; background?: boolean; found?: boolean;
  host?: Host; first?: string; last?: string; fileTime?: number; fileSize?: number; writtenAt?: number; empty?: boolean;
};

export function reopenIfGrew(path: string, old: Start, fileTime?: number, fileSize?: number): Start {
  if (!old.ended || !old.endedAt || !Number.isFinite(fileTime) || !Number.isFinite(fileSize)) return old;
  if (fileSize === old.fileSize) return old;
  if (fileTime! <= Date.parse(old.endedAt) + 10000) {
    if (typeof old.fileSize === "number") return old;
    const same = { ...old, fileTime, fileSize };
    record(path, same);
    return same;
  }
  const next: Start = {
    id: randomUUID(),
    session: old.session,
    ...(old.host && { host: old.host }),
    start: new Date().toISOString(),
    ended: false,
    ...(old.found && { found: true }),
  };
  record(path, next);
  return next;
}

type Finished = {
  root: string;
  host: Host;
  session: string;
  file?: string;
  reason: "ended" | "quiet";
  waitMs?: number;
  capture?: boolean;
  check?: boolean;
  startCheck?: boolean;
};

type Older = { file: string; size: number; mtime: number; capture: boolean; check: boolean };
type CheckQueue = {
  version: number;
  sessions: Record<string, unknown>;
  runs: unknown[];
  baseline?: string;
  older?: Record<string, Older>;
};

const emptyQueue = (): CheckQueue => ({ version: 1, sessions: {}, runs: [] });
const queueFile = (folder: string) => join(folder, "check-queue.json");
const readQueue = (folder: string): CheckQueue => existsSync(queueFile(folder)) ? { ...emptyQueue(), ...json<CheckQueue>(queueFile(folder)) } : emptyQueue();
const writeQueue = (folder: string, queue: CheckQueue) => record(queueFile(folder), queue);
const startFile = (root: string, session: string) => join(registration(root), "starts", sha("claude\0" + session) + ".json");

function sessionFiles(root: string): Array<{ session: string; file: string; size: number; mtime: number }> {
  const folder = hostStore("claude", root);
  if (!existsSync(folder)) return [];
  let names: string[];
  try { names = readdirSync(plain(folder)).filter(name => name.endsWith(".jsonl")); } catch { return []; }
  return names.flatMap(name => {
    try {
      const file = safe(folder, name), stat = lstatSync(file);
      if (!stat.isFile() || stat.nlink !== 1) return [];
      return [{ session: name.slice(0, -6), file, size: stat.size, mtime: stat.mtimeMs }];
    } catch { return []; }
  });
}

async function sessionKind(file: string): Promise<{ capture: boolean; check: boolean }> {
  const tool = healthToolRoot();
  if (!tool) return { capture: false, check: false };
  const modulePath = pathToFileURL(join(tool, "src", "rule-check.mjs")).href;
  const { readSession } = await import(modulePath) as { readSession: (path: string) => { headless: boolean; users: number } };
  try {
    const session = readSession(file);
    return { capture: !session.headless && session.users >= 1, check: !session.headless && session.users >= 2 };
  } catch { return { capture: false, check: false }; }
}

async function ensureBaseline(folder: string, files: ReturnType<typeof sessionFiles>, captureAllowed: boolean): Promise<boolean> {
  if (readQueue(folder).baseline) return false;
  const baseline = new Date().toISOString(), older: Record<string, Older> = {};
  for (const item of files) {
    const kind = await sessionKind(item.file), capture = captureAllowed && kind.capture;
    if (capture || kind.check) older[item.session] = { file: item.file, size: item.size, mtime: item.mtime, capture, check: kind.check };
  }
  return withQueueLock(folder, () => {
    const queue = readQueue(folder);
    if (queue.baseline) return false;
    for (const [id, item] of Object.entries(older)) {
      const saved = queue.sessions[id] as { size?: number } | undefined;
      const note = join(folder, "finished", id + ".json");
      if (saved?.size === item.size || (existsSync(note) && json<{ size?: number }>(note).size === item.size)) delete older[id];
    }
    writeQueue(folder, { ...queue, baseline, older });
    return true;
  });
}

function removeOlder(folder: string, session: string) {
  const queue = readQueue(folder);
  if (!queue.older?.[session]) return;
  delete queue.older[session];
  writeQueue(folder, queue);
}

function sessionFile(input: Finished): string | undefined {
  if (input.file) {
    const root = hostStore(input.host, input.root);
    if (!inside(root, input.file) || input.file === root || !input.file.endsWith(".jsonl")) return;
    try { return safe(root, keyOf(root, input.file)); } catch { return; }
  }
  try { return transcript(input.host, input.root, input.session, input.file)?.file; } catch { return undefined; }
}

export async function sessionFinished(input: Finished): Promise<void> {
  const project: Project | undefined = registered(input.root);
  const captureId = input.capture !== false && project?.phase === "active"
    ? await endSession(project, input.host, input.session, input.file)
    : undefined;
  if (input.check === false || input.host !== "claude") return;
  const data = healthData();
  if (!data) return;
  const key = healthKey(input.root), folder = join(data, key);
  if (!existsSync(join(folder, "settings.json"))) return;
  await ensureBaseline(folder, sessionFiles(input.root), project?.phase === "active");
  const file = sessionFile(input);
  if (!file) return;
  const name = basename(input.session) === input.session && /^[A-Za-z0-9._-]+$/.test(input.session)
    ? input.session
    : sha(input.host + "\0" + input.session);
  const note = join(folder, "finished", name + ".json");
  const added = withQueueLock(folder, () => {
    const stat = lstatSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.nlink !== 1) return;
    removeOlder(folder, input.session);
    if (existsSync(note)) {
      const old = json<{ size?: number }>(note);
      if (old.size === stat.size) return;
    }
    record(note, {
      sessionId: input.session,
      host: input.host,
      file,
      reason: input.reason,
      finishedAt: new Date().toISOString(),
      size: stat.size,
      mtime: stat.mtimeMs,
      ...(captureId && { captureId }),
    });
    return true;
  });
  if (added && input.startCheck !== false) await requestCheck(input.root, input.waitMs);
}

const SWEEP_INTERVAL_MS = 60_000;
const EMPTY_MS = 24 * 60 * 60_000;
const BUSY_LIMIT_MS = 6 * 60 * 60_000;

function processAlive(pid: unknown): boolean {
  if (!Number.isSafeInteger(pid) || (pid as number) <= 1) return false;
  try { process.kill(pid as number, 0); return true; }
  catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
}

function busySessions(): Set<string> {
  const found = new Set<string>(), folder = join(configRoot("claude"), "sessions");
  if (!existsSync(folder)) return found;
  let names: string[];
  try { names = readdirSync(plain(folder)).filter(name => name.endsWith(".json")); } catch { return found; }
  for (const name of names) {
    try {
      const saved = json<{ sessionId?: unknown; pid?: unknown; status?: unknown }>(safe(folder, name));
      if (typeof saved.sessionId === "string" && saved.status !== "idle" && processAlive(saved.pid)) found.add(saved.sessionId);
    } catch { /* An unknown process file can only fail to delay a finish. */ }
  }
  return found;
}

function closeEmptyStarts(project: Project) {
  const folder = join(registration(project.project), "starts");
  if (!existsSync(folder)) return;
  for (const name of readdirSync(folder).filter(name => name.endsWith(".json"))) {
    const file = join(folder, name), start = json<Start>(file);
    const host = start.host ?? (name === sha("claude\0" + start.session) + ".json" ? "claude" : "codex");
    if (host !== "claude" || start.ended || start.found || Date.now() - Date.parse(start.start) < EMPTY_MS) continue;
    const transcriptFile = join(hostStore("claude", project.project), `${start.session}.jsonl`);
    if (!existsSync(transcriptFile)) record(file, { ...start, ended: true, endedAt: new Date().toISOString(), empty: true });
  }
}

function knownProjects(onlyRoot?: string): Array<{ root: string; project?: Project; folder: string }> {
  const data = healthData();
  if (!data) return [];
  const registeredByRoot = new Map(projects().map(project => [project.project, project]));
  const roots = new Map<string, { root: string; project?: Project; folder: string }>();
  for (const project of registeredByRoot.values()) {
    if (project.phase !== "active" || !existsSync(project.project)) continue;
    roots.set(project.project, { root: project.project, project, folder: join(data, healthKey(project.project)) });
  }
  if (existsSync(data)) for (const name of readdirSync(data)) {
    const settings = join(data, name, "settings.json");
    if (!existsSync(settings)) continue;
    let root: unknown;
    try { root = json<{ root?: unknown }>(settings).root; } catch { continue; }
    if (typeof root !== "string" || healthKey(root) !== name || !existsSync(root)) continue;
    const project = registeredByRoot.get(root);
    if (project && project.phase !== "active") continue;
    if (autoOf(name).on === false) continue;
    roots.set(root, { root, project, folder: join(data, name) });
  }
  const wanted = onlyRoot ? resolve(onlyRoot) : null;
  return [...roots.values()].sort((a, b) => Number(b.root === wanted) - Number(a.root === wanted));
}

async function sweepProject(item: { root: string; project?: Project; folder: string }) {
  const files = sessionFiles(item.root);
  if (await ensureBaseline(item.folder, files, item.project?.phase === "active")) {
    if (item.project) closeEmptyStarts(item.project);
    return;
  }
  if (item.project) closeEmptyStarts(item.project);
  const baseline = Date.parse(readQueue(item.folder).baseline ?? ""), quietMs = Number(process.env.GCONTEXT_QUIET_MS ?? QUIET_MS);
  const busy = busySessions();
  for (const session of files) {
    if (!Number.isFinite(baseline) || session.mtime <= baseline || Date.now() - session.mtime < quietMs) continue;
    const note = join(item.folder, "finished", `${session.session}.json`);
    if (existsSync(note) && json<{ size?: number }>(note).size === session.size) continue;
    if (busy.has(session.session) && Date.now() - session.mtime < BUSY_LIMIT_MS) continue;
    const tracking = item.project ? startFile(item.root, session.session) : "";
    const start = tracking && existsSync(tracking) ? json<Start>(tracking) : undefined;
    const capture = !!start && !start.found;
    const check = existsSync(join(item.folder, "settings.json")) && (await sessionKind(session.file)).check;
    if (!capture && !check) continue;
    await sessionFinished({ root: item.root, host: "claude", session: session.session, file: session.file,
      reason: "quiet", capture, check, startCheck: false });
  }
}

export async function sweepFinished(onlyRoot?: string): Promise<void> {
  const lock = join(local(), "locks", "sweep"), mark = join(local(), "sweep.json");
  mkdirSync(join(local(), "locks"), { recursive: true });
  let held;
  try { held = await takeLock(lock, 1000); }
  catch (error) {
    if (error instanceof Error && error.message.startsWith(`The lock ${lock} is busy`)) return;
    throw error;
  }
  try {
    const interval = Number(process.env.GCONTEXT_SWEEP_MS ?? SWEEP_INTERVAL_MS);
    const last = existsSync(mark) ? Date.parse(json<{ at: string }>(mark).at) : NaN;
    if (Number.isFinite(last) && Date.now() - last < interval) return;
    record(mark, { at: new Date().toISOString() });
    for (const item of knownProjects(onlyRoot)) {
      try {
        await sweepProject(item);
        if (autoOf(healthKey(item.root)).on !== false && waitingNotes(item.folder).length) await requestCheck(item.root, 1000);
      } catch (error) { console.error(`Sweep failed for ${item.root}`, error); }
    }
  } finally { await held.release(); }
}

export function olderCount(root: string): number {
  const data = healthData();
  if (!data) return 0;
  return Object.keys(readQueue(join(data, healthKey(resolve(root)))).older ?? {}).length;
}

export async function readOlder(root: string): Promise<{ sessions: number }> {
  root = resolve(root);
  const data = healthData();
  if (!data) return { sessions: 0 };
  const folder = join(data, healthKey(root)), older = Object.entries(readQueue(folder).older ?? {})
    .sort((a, b) => b[1].mtime - a[1].mtime);
  const project = registered(root);
  if (older.some(([, item]) => item.capture) && project?.phase !== "active") throw new Error("Turn gcontext on before you read the older sessions.");
  const checked = new Set(older.filter(([, item]) => item.check).slice(0, 10).map(([session]) => session));
  for (const [session, item] of older) {
    const check = checked.has(session);
    await sessionFinished({ root, host: "claude", session, file: item.file, reason: "quiet", waitMs: 1000,
      capture: item.capture, check, startCheck: false });
    if (!check) withQueueLock(folder, () => removeOlder(folder, session));
  }
  if (checked.size > 0) await requestCheck(root, 1000);
  return { sessions: older.length };
}
