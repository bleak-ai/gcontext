// What gcontext asks about a process, on macOS, Linux and Windows. POSIX asks ps. Windows has no ps: a live process
// number is trusted, and a tree of processes stops with taskkill.
import { execFileSync, spawnSync } from "node:child_process";

const windows = process.platform === "win32";

// The command line of a process, or undefined when it is gone or the system cannot say (Windows).
export function commandOf(pid: number, timeout = 2000): string | undefined {
  if (windows) return undefined;
  try { return execFileSync("/bin/ps", ["-ww", "-o", "command=", "-p", String(pid)], { encoding: "utf8", timeout, env: { ...process.env, LC_ALL: "en_US.UTF-8" } }).trim() || undefined; }
  catch { return undefined; }
}

// True when ps can answer here. Windows has no ps, and the callers then trust a live process number.
export const hasPs = () => !windows;

// Stop a process and the processes that it started. POSIX: its group, when it leads one, else the process.
export function killTree(pid: number, signal: NodeJS.Signals = "SIGTERM") {
  if (!Number.isSafeInteger(pid) || pid <= 0) return;
  if (windows) {
    spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
    return;
  }
  try { process.kill(-pid, signal); } catch { try { process.kill(pid, signal); } catch { /* It ended. */ } }
}
