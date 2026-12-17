// Where the context-health tool is on this machine, for the Dashboard (viewer/server/health.ts) and for the door.
// GCONTEXT_HEALTH_TOOL names its folder. Else it is the folder behind the context-health command of PATH.
// A folder counts only when it holds bin/context-health.mjs, so a wrapper script is never taken for the tool.
import { execFile, execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import { canonical, commandLine } from "./command-line.js";
import { commandOf, hasPs, killTree } from "./process-info.js";
import { processGone } from "../gateway/state/lock.js";
import { fileURLToPath } from "node:url";
import { withLock } from "../gateway/state/lock.js";

const command = (root: string) => join(root, "bin", "context-health.mjs");
export function healthToolRoot(): string | null {
  const named = process.env.GCONTEXT_HEALTH_TOOL;
  if (named) return existsSync(command(named)) ? resolve(named) : null;
  // The health/ folder of this repo comes first, when gcontext runs from its checkout.
  const own = fileURLToPath(new URL("../../health", import.meta.url));
  if (existsSync(command(own))) return own;
  // A relative folder of PATH would resolve against the folder where the viewer started: it does not count.
  for (const dir of (process.env.PATH ?? "").split(delimiter)) {
    if (!dir || !isAbsolute(dir)) continue;
    try { const root = dirname(dirname(realpathSync(join(dir, "context-health")))); if (existsSync(command(root))) return root; } catch { /* not in this folder */ }
  }
  return null;
}
export const healthCommand = (): string | null => { const root = healthToolRoot(); return root ? command(root) : null; };
// Two questions, asked again at each call, so a tool that the agent installs later is seen on the next read with no
// restart of the viewer (healthToolRoot reads PATH each time).
// hasDashboard: the Dashboard pages exist. They do on every local viewer, and never on gcontext serve. A project of a
// local viewer always opens on its Dashboard, also when the tool is missing: then the page says so and gives the
// sentence that installs it.
// hasHealthTool: the Dashboard has numbers, because context-health is on this machine.
export const hasDashboard = (): boolean => process.env.GCONTEXT_SERVE !== "1";
export const hasHealthTool = (): boolean => hasDashboard() && healthToolRoot() !== null;

// The CLI starts or reuses its own service. Only a URL for this project's key can cross the handoff.
const dashboardOpens = new Map<string, Promise<string>>();
export function openHealthDashboard(root: string, parent?: string): Promise<string> {
  const tool = healthToolRoot();
  if (!tool) return Promise.reject(new Error("Install context-health to open the Dashboard."));
  if (!existsSync(join(tool, "src", "ui", "address.mjs"))) {
    return Promise.reject(new Error("Update context-health to open the Dashboard from gcontext."));
  }
  if (Number(process.versions.node.split(".")[0]) < 24) {
    return Promise.reject(new Error("Restart the gcontext viewer with Node.js 24 or later, then open Context map again."));
  }
  const key = JSON.stringify([tool, healthData(), process.env.CLAUDE_CONFIG_DIR, root, parent]);
  const pending = dashboardOpens.get(key);
  if (pending) return pending;
  const opening = new Promise<string>((done, reject) => {
    const child = spawn(process.execPath, [command(tool), "ui", root, "--no-open"], {
      detached: true,
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      env: { ...process.env, CONTEXT_HEALTH_WORKSPACE_PARENT: parent },
    });
    let settled = false;
    const finish = (result: Error | URL) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (child.connected) child.disconnect();
      if (result instanceof Error) reject(result);
      else done(result.href);
    };
    const timer = setTimeout(() => finish(new Error("Context Health did not open in time. Try again.")), 15000);
    child.once("error", finish);
    child.once("exit", () => finish(new Error("Context Health stopped before opening the Dashboard.")));
    child.once("message", (answer: unknown) => {
      const result = answer as { url?: unknown; error?: unknown } | null;
      if (typeof result?.error === "string") return finish(new Error(result.error));
      if (typeof result?.url !== "string") return finish(new Error("Context Health did not send a Dashboard address."));
      const url = URL.canParse(result.url) ? new URL(result.url) : null;
      const project = healthKey(root);
      const content = url?.pathname === "/workspace" && !url.hash && url.searchParams.get("project") === project &&
        url.searchParams.get("parent") === parent && /^[a-f0-9]{64}$/.test(url.searchParams.get("ticket") ?? "") &&
        [...url.searchParams].length === 3;
      const standalone = url?.pathname === "/" && !url.search && url.hash === "#/p/" + encodeURIComponent(project);
      if (!url || url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.username || url.password ||
        !(parent ? content : standalone)) {
        return finish(new Error("Context Health sent an address for a different Dashboard."));
      }
      finish(url);
    });
    child.unref();
  }).finally(() => dashboardOpens.delete(key));
  dashboardOpens.set(key, opening);
  return opening;
}

// Where context-health keeps its reports (its src/data-folder.mjs): CONTEXT_HEALTH_HOME, else out/ in a git checkout of
// the tool, else ~/.context-health. A project has the folder <folder name>-<6 hex of its path>.
export function healthData(): string | null {
  if (process.env.CONTEXT_HEALTH_HOME) return resolve(process.env.CONTEXT_HEALTH_HOME);
  const tool = healthToolRoot();
  if (!tool) return null;
  return existsSync(join(tool, ".git")) || existsSync(join(tool, "..", ".git")) ? join(tool, "out") : join(homedir(), ".context-health");
}
export const healthKey = (root: string) => `${basename(root)}-${createHash("sha256").update(root).digest("hex").slice(0, 6)}`;
// The file of a run is beside the report folders, not in one: context-health renames an old report folder only when
// the new one does not exist yet.
export const healthMark = (data: string, key: string) => join(data, ".runs", `${key}.json`);

// The run of an analysis that goes on, from its file. The file names a process. It counts only when that process is
// alive and is the context-health command for this project: a process number alone can belong to anything, after the
// run ended and the system gave the number away. A file that does not count is removed.
export function liveRun(mark: string, root: string, psMs = 2000, prune = true): { pid: number; calls: boolean; sessions?: number } | undefined {
  let saved: { pid?: unknown; calls?: unknown; sessions?: unknown };
  try { saved = JSON.parse(readFileSync(mark, "utf8")) ?? {}; } catch {
    // A file with no content yet is a run that starts this instant. An old one is left from a start that died.
    try { if (prune && Date.now() - statSync(mark).mtimeMs > 10000) unlinkSync(mark); } catch { /* no file */ }
    return undefined;
  }
  const pid = typeof saved.pid === "number" && Number.isSafeInteger(saved.pid) && saved.pid > 1 ? saved.pid : 0;
  const command = pid ? commandOf(pid, psMs) ?? "" : "";
  // The folder of the project is the argument before the flag of the run, so a project whose path starts with the path
  // of this one does not count. Windows has no ps: a live process number counts.
  const ours = hasPs()
    ? command.includes("context-health.mjs") && [" --yes", " --no-calls"].some((flag) => command.includes(` ${root}${flag}`))
    : !!pid && !processGone(pid);
  if (!ours) { try { if (prune) unlinkSync(mark); } catch { /* gone */ } return undefined; }
  return { pid, calls: saved.calls === true, ...(typeof saved.sessions === "number" && { sessions: saved.sessions }) };
}

export function markHealthRun(mark: string, pid: number | undefined, calls: boolean, sessions?: number, auto = false): void {
  if (pid === undefined) throw new Error("Context Health could not start.");
  writeFileSync(mark, JSON.stringify({ pid, calls, sessions, ...(auto && { auto }) }));
}

// The update by itself. A project is on when the person left the choice of the first question of an analysis checked
// (the Dashboard), or turned the switch on there. .auto.json in the data folder keeps it: for each report folder, on or
// off, and when the last run began. Each write takes the lock .auto.lock, reads the file, and writes a new one by
// rename, so a switch that turns off and a hook that writes the time of a run in the same instant both stay.
type Auto = { on?: boolean; last?: string };
const autoFile = (data: string) => join(data, ".auto.json");
function autoAll(data: string): Record<string, Auto> {
  try { const all = JSON.parse(readFileSync(autoFile(data), "utf8")); return all && typeof all === "object" ? all : {}; } catch { return {}; }
}
export function autoOf(key: string): { on: boolean | null; last: string | null } {
  const data = healthData(), saved = data ? autoAll(data)[key] : undefined;
  return { on: typeof saved?.on === "boolean" ? saved.on : null, last: typeof saved?.last === "string" ? saved.last : null };
}
// unset: change only a project that has no choice yet (the first question). The lock waits at most waitMs (5 s).
export async function setAuto(key: string, change: Partial<Auto>, unset = false, waitMs = 5000): Promise<void> {
  const data = healthData();
  if (!data) return;
  mkdirSync(data, { recursive: true });
  await withLock(join(data, ".auto.lock"), async () => {
    const all = autoAll(data);
    if (unset && typeof all[key]?.on === "boolean") return;
    all[key] = { ...all[key], ...change };
    const temp = `${autoFile(data)}.${randomUUID()}.tmp`;
    writeFileSync(temp, JSON.stringify(all, null, 2) + "\n");
    renameSync(temp, autoFile(data));
  }, waitMs);
}
// The start of a run, by the hook or by the viewer, is one step that only one process does at a time: look for a run
// that goes on, start the command, write its file. So two sessions that end in the same instant start one run.
export const startLock = (mark: string) => mark.replace(/\.json$/, ".lock");
export const startOnce = <T>(mark: string, start: () => T, waitMs = 15000): Promise<T> => {
  mkdirSync(dirname(mark), { recursive: true });
  return withLock(startLock(mark), async () => start(), waitMs);
};
// At the end of a session (events.ts): the analysis of the project starts, when the project is on and no run goes on.
// It makes model calls, which the user agreed to with the checked choice of the first question or with the switch. The run is detached and
// has its file, so the Dashboard shows it and can stop it. GCONTEXT_BACKGROUND keeps the sessions of the analysis itself
// out of gcontext.
// waitMs: the most it waits for the locks in all. The hook gives about 1 s: a busy start lock means that another start
// is in progress, so it returns. The whole of it ends after waitMs + AUTO_SLACK_MS at the latest (a race with a timer),
// so a slow system can not hold the end of a session.
// The lock of src/gateway/state/lock.ts asks ps for the start time of a process, and that call has no time limit and
// blocks: no timer can stop it. So the hook first asks ps once with a time limit and without blocking, and starts
// nothing when ps does not answer in time.
const AUTO_SLACK_MS = 500, PS_MS = 300;
function psAnswers(): Promise<boolean> {
  if (!hasPs()) return Promise.resolve(true);
  return new Promise((done) => {
    try { execFile("ps", ["-o", "lstart=", "-p", String(process.pid)], { timeout: PS_MS }, (error) => done(!error)); } catch { done(false); }
  });
}
export async function requestCheck(cwd: string, waitMs = 15000): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<void>((done) => { timer = setTimeout(done, waitMs + AUTO_SLACK_MS); timer.unref?.(); });
  try { await Promise.race([startAuto(cwd, waitMs), late]); } finally { clearTimeout(timer); }
}
async function startAuto(cwd: string, waitMs: number): Promise<void> {
  const until = Date.now() + waitMs;
  if (process.env.GCONTEXT_SERVE === "1") return;
  const data = healthData(), command = healthCommand();
  if (!data || !command) return;
  const all = autoAll(data);
  let root = canonical(cwd);
  // The nearest folder that has a choice or a report counts: a folder that is off is not passed for a folder above it.
  // The check is on by default: a project with a report and no choice is checked.
  const known = (dir: string) => typeof all[healthKey(dir)]?.on === "boolean" || existsSync(join(data, healthKey(dir), "settings.json"));
  // It does not go above the git root of the session: a report of a parent folder does not check every repo below it.
  let top = "";
  try { top = canonical(execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: root, encoding: "utf8", timeout: 1000 }).trim()); } catch { /* not a git folder */ }
  while (!known(root)) { const up = dirname(root); if (up === root || root === top) return; root = up; }
  if (all[healthKey(root)]?.on === false) return;
  if (!(await psAnswers())) return;
  const key = healthKey(root), mark = healthMark(data, key);
  // The file of the run is there before the command starts (an empty file is a run that starts this instant), and the
  // process number follows. A start that throws after the spawn ends the command again: no paid run goes on that no
  // file names. A start that throws only at the release of the lock has its file, so the run counts.
  let child: ReturnType<typeof spawn> | undefined, named = false;
  try {
    await startOnce(mark, () => {
      if (autoOf(key).on === false) return false;
      if (liveRun(mark, root, PS_MS)) return false;
      writeFileSync(mark, "");
      // check: the report and the rule check of the new sessions (health/src/screen.mjs).
      child = spawn(process.execPath, [command, "check", root, "--yes", "--auto"], { detached: true, windowsHide: true, stdio: "ignore", env: { ...process.env, GCONTEXT_BACKGROUND: "1" } });
      const made = child;
      made.on("error", () => { try { unlinkSync(mark); } catch { /* gone */ } });
      made.unref();
      markHealthRun(mark, made.pid, true, undefined, true);
      named = true;
      return true;
    }, waitMs);
  } catch {
    if (child && !named) { killTree(child.pid!); try { unlinkSync(mark); } catch { /* gone */ } }
    if (!named) return;
  }
  if (named) await setAuto(key, { last: new Date().toISOString() }, false, Math.max(100, until - Date.now()));
}

// The two last steps of a setup, for basic setup (src/cli/basic-setup.ts) and for handbook setup (src/local/install.ts
// and src/cli/setup/connect.ts), so both deliver the same check.
// The status line of the check: health/bin/line.mjs, run by this Node. It prints the score, the problems to fix and a
// link to view and fix them. null when the tool is missing.
export function statusLineCommand(node = process.execPath): string | null {
  const health = healthCommand();
  return health ? commandLine(node, join(dirname(health), "line.mjs")) : null;
}
// The first report of the project, with no model call, and the check after each session on. false when the tool is
// missing. A project with a report keeps it.
export async function startChecks(root: string, node = process.execPath): Promise<boolean> {
  const health = healthCommand(), data = healthData();
  if (!health || !data) return false;
  if (!existsSync(join(data, healthKey(root), "settings.json")))
    execFileSync(node, [health, root, "--no-calls", "--no-open"], { stdio: "ignore", timeout: 180000 });
  await setAuto(healthKey(root), { on: true });
  return true;
}
