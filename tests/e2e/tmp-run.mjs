import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, isAbsolute, join, relative, sep } from "node:path";

// Windows: the long form of a path (no RUNNER~1), the same form that git prints, and no ps.
const windows = process.platform === "win32";
const real = path => windows ? realpathSync.native(path) : realpathSync(path);
const runs = [];
const cleanup = [];
let failed = false;
let finished = false;

function inside(folder, parent) {
  const path = relative(parent, folder);
  return path !== "" && path !== ".." && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export function markFailed() {
  failed = true;
}

const waitBuffer = new Int32Array(new SharedArrayBuffer(4));

function signalTarget(pid, signal) {
  try { process.kill(pid, signal); return true; }
  catch (error) { if (error.code === "ESRCH") return false; throw error; }
}

function childPids() {
  const pids = new Set();
  for (const collect of cleanup) {
    for (const pid of collect()) {
      if (Number.isSafeInteger(pid) && pid > 1 && pid !== process.pid) pids.add(pid);
    }
  }
  if (windows) return [...pids];
  const ps = spawnSync("/bin/ps", ["-ax", "-o", "pid=,ppid="], { encoding: "utf8" });
  if (ps.status !== 0) throw new Error(`/bin/ps failed: ${ps.error?.message || ps.stderr || ps.status}`);
  const children = new Map();
  for (const line of ps.stdout.trim().split("\n")) {
    const [pid, parent] = line.trim().split(/\s+/).map(Number);
    if (pid === ps.pid) continue;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(pid);
  }
  for (const pid of children.get(process.pid) ?? []) pids.add(pid);
  for (const parent of pids) {
    for (const pid of children.get(parent) ?? []) pids.add(pid);
  }
  return [...pids];
}

function* stopping(pids) {
  if (pids.some(pid => !Number.isSafeInteger(pid) || pid <= 1 || pid === process.pid)) {
    throw new Error("Invalid child PID");
  }
  if (windows) {
    for (const pid of pids) spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    let live = [...pids];
    const until = Date.now() + 2000;
    while (live.length && Date.now() < until) { yield; live = live.filter(pid => signalTarget(pid, 0)); }
    if (live.length) throw new Error(`child processes still present: ${live.join(", ")}`);
    return;
  }
  // A detached leader has a process group with its PID. Ordinary children
  // have no such group, so also signal and check their individual PIDs.
  let live = [...pids].reverse().flatMap(pid => [-pid, pid]);
  for (const [signal, milliseconds] of [["SIGTERM", 1000], ["SIGKILL", 1000]]) {
    live = live.filter(pid => signalTarget(pid, signal));
    const until = Date.now() + milliseconds;
    while (live.length && Date.now() < until) {
      yield;
      live = live.filter(pid => signalTarget(pid, 0));
    }
  }
  if (live.length) throw new Error(`child processes still present: ${live.join(", ")}`);
}

export async function stopProcessGroups(pids) {
  for (const _ of stopping(pids)) await new Promise(done => setTimeout(done, 25));
}

function warnAndKeep(error) {
  markFailed();
  console.error(`Warning: E2E cleanup kept the folders: ${error.message}`);
}

function finishFolders(code) {
  if (finished) return;
  finished = true;
  for (const run of runs.toReversed()) {
    try {
      if (run.keep || process.env.GCONTEXT_E2E_KEEP === "1" || failed || code !== 0) {
        console.error(`kept: ${run.path}`);
        continue;
      }
      if (!existsSync(run.path)) continue;
      const actual = real(run.path);
      if (actual !== run.path || !inside(actual, run.tmp) || !basename(actual).startsWith(run.prefix)) {
        throw new Error("unsafe E2E temp folder");
      }
      rmSync(run.path, { recursive: true, force: true, maxRetries: 3 });
    } catch (error) {
      console.error(`Could not remove ${run.path}: ${error.message}`);
    }
  }
}

let pending;
function finish(code) {
  return pending ??= (async () => {
    try { await stopProcessGroups(childPids()); }
    catch (error) { warnAndKeep(error); }
    finishFolders(code);
  })();
}

export async function exitTempRun(code) {
  await finish(code);
  process.exit(code);
}

async function handleSignal(signal) {
  markFailed();
  await finish(1);
  process.removeAllListeners(signal);
  process.kill(process.pid, signal);
}

process.on("uncaughtExceptionMonitor", markFailed);
process.once("beforeExit", code => { void finish(code); });
process.once("exit", code => {
  // Explicit process.exit and uncaught errors can skip beforeExit.
  if (finished) return;
  try {
    for (const _ of stopping(childPids())) Atomics.wait(waitBuffer, 0, 0, 25);
  } catch (error) { warnAndKeep(error); }
  finishFolders(code);
});
process.on("SIGINT", () => handleSignal("SIGINT"));
process.on("SIGTERM", () => handleSignal("SIGTERM"));

export function makeTempRun(prefix, { keep = false } = {}) {
  if (!prefix.startsWith("gcontext-") || !prefix.endsWith("-") || basename(prefix) !== prefix) {
    throw new Error(`Invalid E2E temp prefix: ${prefix}`);
  }
  const tmp = real(tmpdir());
  const owner = process.env.GCONTEXT_E2E_PARENT_DIR;
  const base = owner ? real(owner) : tmp;
  if (owner && (!inside(base, tmp) || !basename(base).startsWith("gcontext-"))) {
    throw new Error(`Unsafe E2E parent folder: ${base}`);
  }
  const path = real(mkdtempSync(join(base, prefix)));
  if (!inside(path, tmp) || !basename(path).startsWith(prefix)) {
    throw new Error(`Unsafe E2E temp folder: ${path}`);
  }
  runs.push({ path, prefix, tmp, keep });
  return path;
}

export function onTempCleanup(collectPids) {
  cleanup.push(collectPids);
}

// A child benchmark can leave files for its caller to read. KEEP applies only
// in the child. GCONTEXT_E2E_PARENT_DIR puts its folders under a registered
// run without changing os.tmpdir(), which also guards reads of other fixtures.
// The parent thus owns the files even if the child never reports their path.
export function childRunEnv(parent) {
  if (!runs.some(run => run.path === parent)) throw new Error("Expected a registered parent run");
  return { ...process.env, GCONTEXT_E2E_PARENT_DIR: parent, GCONTEXT_E2E_KEEP: "1" };
}
