import { readFileSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { link, open, readFile, rename, writeFile } from "node:fs/promises";
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";

// A caller can group sequential reads into one snapshot. Nested operations reuse only that
// callback's lock, never a lock owned by another concurrent request in the same process.
const held = new AsyncLocalStorage<ReadonlyMap<string, { active: boolean }>>();
export async function withLock<T>(path: string, run: () => Promise<T>, waitMs?: number, trace?: string): Promise<T> {
  const key = resolve(path);
  if (held.getStore()?.get(key)?.active) return run();
  const lock = await takeLock(key, waitMs);
  const owner = { active: true };
  try { if (trace) await lock.name(trace); return await held.run(new Map([...(held.getStore() ?? []), [key, owner]]), run); }
  finally { owner.active = false; await lock.release(); }
}

// True when the process of this ID is gone. EPERM: the process runs under another user, so it is alive.
export function processGone(pid: unknown): boolean {
  if (!Number.isInteger(pid) || (pid as number) <= 0) return false;
  try { process.kill(pid as number, 0); return false; }
  catch (error) { return (error as NodeJS.ErrnoException).code === "ESRCH"; }
}
function processStart(pid: number): string | undefined {
  if (processGone(pid)) return undefined;
  const run = spawnSync("ps", ["-o", "lstart=", "-p", String(pid)], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" } });
  const value = run.status === 0 ? run.stdout.trim().replace(/\s+/g, " ") : "";
  return value || undefined;
}
// A broken lock gets ten seconds for its first write. A lock with the old form, with a live PID and no start time,
// keeps working as before.
function deadText(path: string, text: string): boolean {
  try {
    const saved = JSON.parse(text) as { pid?: unknown; start?: unknown };
    if (processGone(saved.pid)) return true;
    if (typeof saved.start !== "string" || typeof saved.pid !== "number") return false;
    const current = processStart(saved.pid);
    if (current === undefined) return false;
    const left = Date.parse(saved.start), right = Date.parse(current);
    return Number.isFinite(left) && Number.isFinite(right) ? Math.abs(left - right) > 2000 : current !== saved.start;
  } catch {
    try { return Date.now() - statSync(path).mtimeMs > 10_000; } catch { return true; }
  }
}
// The holder of a lock: its PID, its time, and its trace, or null when no lock is there or its process is gone.
// A lock that does not read yet counts as held.
export function lockHolder(path: string): { pid?: number; time?: string; start?: string; trace?: string } | null {
  let text: string;
  try { text = readFileSync(path, "utf8"); } catch { return null; }
  if (deadText(path, text)) return null;
  try { return JSON.parse(text) as { pid?: number; time?: string; start?: string; trace?: string }; } catch { return {}; }
}
export const lockHeld = (path: string): boolean => lockHolder(path) !== null;

// A lock whose process is gone (a capture or a build that was killed, or a server that stopped) is free: the next taker
// moves it aside to <lock>.<id>.dead and takes the lock at once. Two takers can find the same dead lock: if the move
// took a newer lock, it goes back. Nothing is thrown away. true: try to take the lock again now.
async function freeDead(path: string): Promise<boolean> {
  let prior: string;
  const gone = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
  try { prior = await readFile(path, "utf8"); } catch (error) { return gone(error); }
  if (!deadText(path, prior)) return false;
  const aside = `${path}.${randomUUID()}.dead`;
  try { await rename(path, aside); } catch (error) { return gone(error); }
  const moved = await readFile(aside, "utf8").catch(() => prior);
  if (moved !== prior) await link(aside, path).catch(() => { /* A new lock is there already. */ });
  return true;
}

// The lock is a file made with the "wx" flag: only one process can make it. Release moves it
// aside to lock.released. Nothing is thrown away. A second capture waits until the lock is free.
// The lock holds { pid, time }, and trace once the capture folder is open: name writes it, the id of the
// capture trace (<session>/capture-<time>). The viewer reads it. A lock whose PID is not alive is freed at once.
export async function takeLock(path: string, waitMs = Number(process.env.GCONTEXT_LOCK_WAIT_MS ?? 600000)): Promise<{ waitedMs: number; name: (trace: string) => Promise<void>; release: () => Promise<void> }> {
  const start = Date.now();
  // Read it before opening the file, so a reused PID cannot make a new lock look like the old process.
  const startTime = processStart(process.pid);
  for (;;) {
    try {
      const handle = await open(path, "wx");
      const time = new Date().toISOString();
      await handle.writeFile(JSON.stringify({ pid: process.pid, time, ...(startTime && { start: startTime }) }));
      await handle.close();
      return {
        waitedMs: Date.now() - start,
        name: (trace) => writeFile(path, JSON.stringify({ pid: process.pid, time, ...(startTime && { start: startTime }), trace })),
        release: () => rename(path, `${path}.released`),
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      if (await freeDead(path)) continue;
      if (Date.now() - start > waitMs) throw new Error(`The lock ${path} is busy after ${waitMs} ms. If no capture runs, move the file aside.`);
      await new Promise((done) => setTimeout(done, 50));
    }
  }
}
