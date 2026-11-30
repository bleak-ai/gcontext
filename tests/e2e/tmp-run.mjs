import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, sep } from "node:path";

const runs = [];
const cleanup = [];
let failed = false;
let finished = false;

function inside(folder, parent) {
  const path = relative(parent, folder);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

function stopDescendants() {
  const result = spawnSync("/bin/ps", ["-ax", "-o", "pid=,ppid="], { encoding: "utf8" });
  if (result.status !== 0) return;
  const children = new Map();
  for (const line of result.stdout.split("\n")) {
    const [pidText, parentText] = line.trim().split(/\s+/);
    const pid = Number(pidText), parent = Number(parentText);
    if (!pid || !parent) continue;
    const row = children.get(parent) ?? [];
    row.push(pid);
    children.set(parent, row);
  }
  const descendants = [], pending = [process.pid];
  for (const parent of pending) for (const pid of children.get(parent) ?? []) {
    descendants.push(pid);
    pending.push(pid);
  }
  for (const pid of descendants.reverse()) {
    try { process.kill(pid, "SIGTERM"); } catch { /* already stopped */ }
  }
  if (descendants.length) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  for (const pid of descendants) {
    try { process.kill(pid, 0); process.kill(pid, "SIGKILL"); } catch { /* stopped */ }
  }
}

function finish(code, signal = false) {
  if (finished) return;
  finished = true;
  for (const stop of cleanup.toReversed()) stop();
  stopDescendants();
  const keep = process.env.GCONTEXT_E2E_KEEP === "1" || (!signal && (failed || code !== 0));
  for (const run of runs.toReversed()) {
    if (!existsSync(run.path)) continue;
    if (keep) {
      process.stderr.write(`kept: ${run.path}\n`);
      continue;
    }
    const actual = realpathSync(run.path);
    if (!inside(actual, run.tmp) || basename(run.path).startsWith(run.prefix) === false) {
      throw new Error(`Refused to remove unsafe E2E temp folder: ${run.path}`);
    }
    rmSync(run.path, { recursive: true, force: true, maxRetries: 3 });
  }
}

function handleSignal(signal) {
  finish(0, true);
  process.removeAllListeners(signal);
  process.kill(process.pid, signal);
}

process.on("uncaughtExceptionMonitor", () => { failed = true; });
process.on("exit", code => finish(code));
process.on("SIGINT", () => handleSignal("SIGINT"));
process.on("SIGTERM", () => handleSignal("SIGTERM"));

export function makeTempRun(prefix) {
  if (!prefix.startsWith("gcontext-") || !prefix.endsWith("-") || basename(prefix) !== prefix) {
    throw new Error(`Invalid E2E temp prefix: ${prefix}`);
  }
  const tmp = realpathSync(tmpdir());
  const owner = process.env.GCONTEXT_E2E_PARENT_DIR;
  const base = owner ? realpathSync(owner) : tmp;
  if (owner && (!inside(base, tmp) || !basename(base).startsWith("gcontext-"))) {
    throw new Error(`Unsafe E2E parent folder: ${base}`);
  }
  const path = realpathSync(mkdtempSync(join(base, prefix)));
  if (!inside(path, tmp) || !basename(path).startsWith(prefix)) {
    throw new Error(`Unsafe E2E temp folder: ${path}`);
  }
  runs.push({ path, prefix, tmp });
  return path;
}

export function onTempCleanup(stop) {
  cleanup.push(stop);
}

// A child benchmark can leave files for its caller to read. KEEP applies only
// in the child. GCONTEXT_E2E_PARENT_DIR puts its folders under a registered
// run without changing os.tmpdir(), which also guards reads of other fixtures.
// The parent thus owns the files even if the child never reports their path.
export function childRunEnv(parent) {
  if (!runs.some(run => run.path === parent)) throw new Error("Expected a registered parent run");
  return { ...process.env, GCONTEXT_E2E_PARENT_DIR: parent, GCONTEXT_E2E_KEEP: "1" };
}
