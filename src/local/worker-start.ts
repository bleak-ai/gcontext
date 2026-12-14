// The helper runs on demand: no service of the system starts it. A hook, a setup test, gcontext on, and the project
// screen call ensureWorker(). The worker stops by itself when it has nothing to do (worker() in events.ts). All its
// state is on disk with locks, so a worker can stop and start again at any time. Why no service of the system: one code
// path on macOS, Linux and Windows, and an upgrade runs the new code at the next session.
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync } from "node:fs";
import { join } from "node:path";
import { BUILD } from "../built.js";
import { processGone } from "../gateway/state/lock.js";
import { type Install, loginEnvironment, neutralCwd, receipt, removeLaunchdJob } from "./install.js";
import { json, local, record } from "./registry.js";

export type WorkerFile = { pid: number; build: string; cli: string; node: string };
export const workerFile = () => join(local(), "worker.json");
export const workerLog = () => join(local(), "worker.log");
export const workerLock = () => join(local(), "locks", "worker-main");
export const build = () => BUILD ?? "checkout";
const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export function runningWorker(): WorkerFile | undefined {
  try {
    const file = json<WorkerFile>(workerFile());
    return Number.isSafeInteger(file.pid) && file.pid > 0 && !processGone(file.pid) ? file : undefined;
  } catch { return undefined; }
}
// The worker writes this file once it holds the worker lock.
export function writeWorkerFile(inst: Pick<Install, "cli" | "node">) {
  record(workerFile(), { pid: process.pid, build: build(), cli: inst.cli, node: inst.node } satisfies WorkerFile);
}

// Stop the running worker and wait until it is gone. A worker stops between two steps: its state is on disk.
export function stopWorker() {
  const running = runningWorker();
  if (!running) return;
  try { process.kill(running.pid, "SIGTERM"); } catch { return; }
  for (let i = 0; i < 100 && !processGone(running.pid); i++) pause(100);
  if (!processGone(running.pid)) {
    try { process.kill(running.pid, "SIGKILL"); } catch { /* It ended. */ }
    for (let i = 0; i < 20 && !processGone(running.pid); i++) pause(100);
  }
}

// Start the worker when it does not run. true: a worker runs or was started. It gets the environment of the receipt only,
// never the one of the caller: the variables of an agent session must not reach the captures.
export function ensureWorker(): boolean {
  if (!existsSync(receipt())) return false;
  let inst = json<Install>(receipt());
  // An install of 0.3.0 ran the worker as a launchd job. The first call after the upgrade takes that job off.
  if (inst.version !== 2) {
    inst = removeLaunchdJob(inst);
    record(receipt(), inst);
  }
  const running = runningWorker();
  if (running && running.build === build() && running.cli === inst.cli && running.node === inst.node) return true;
  if (running) stopWorker();
  mkdirSync(local(), { recursive: true, mode: 0o700 });
  const log = openSync(workerLog(), "a", 0o600);
  try {
    const child = spawn(inst.node, [inst.cli, "local-worker"], {
      detached: true,
      windowsHide: true,
      cwd: neutralCwd(),
      env: inst.environment ?? loginEnvironment(Object.values(inst.agents)),
      stdio: ["ignore", "ignore", log],
    });
    child.on("error", () => { /* requestTest says HELPER_START, and the log has the reason. */ });
    child.unref();
  } finally {
    closeSync(log);
  }
  return true;
}
