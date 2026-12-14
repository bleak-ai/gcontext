// gcontext show: the page of show-context for the session that asks, behind the command /gcontext-show.
// The session is the Claude Code process above this one: Claude Code keeps a file for each open session, named by its
// process number (sessions/<pid>.json). When Claude Code names the session in the environment, that name is taken.
// A file of a process that ended stays, and the system gives its number to a new process later. So a file counts only
// when its startedAt fits the start of the process with that number (Claude Code writes it in the first seconds).
// show-context ships with gcontext (show-tool.ts finds it). It prints its errors on stdout as "show-context: <reason>" and ends with 1.
// Each text for the user is in messages.md (show-...).
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { configRoot } from "./install.js";
import { shared as say } from "./messages.js";
import { showContext } from "./show-tool.js";

const sessionName = /^[\w-]+$/;
const FIT_MS = 30000;
// The start of a process, from the time it has run (ps etime: [[dd-]hh:]mm:ss). null when ps does not know it.
function startOf(pid: number): number | null {
  let text: string;
  try { text = execFileSync("/bin/ps", ["-o", "etime=", "-p", String(pid)], { encoding: "utf8", timeout: 2000 }).trim(); } catch { return null; }
  const match = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/.exec(text);
  if (!match) return null;
  const [, days = "0", hours = "0", minutes, seconds] = match;
  return Date.now() - (((Number(days) * 24 + Number(hours)) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000;
}
function sessionAbove(): string | null {
  const folder = join(configRoot("claude"), "sessions");
  let pid = process.ppid;
  for (let step = 0; step < 16 && pid > 1; step += 1) {
    const file = join(folder, `${pid}.json`);
    if (existsSync(file)) {
      try {
        const { sessionId: id, startedAt } = JSON.parse(readFileSync(file, "utf8")) as { sessionId?: unknown; startedAt?: unknown };
        const start = typeof startedAt === "number" ? startOf(pid) : null;
        if (typeof id === "string" && sessionName.test(id) && start !== null && Math.abs((startedAt as number) - start) <= FIT_MS) return id;
      } catch { /* not this one */ }
    }
    try { pid = Number(execFileSync("/bin/ps", ["-o", "ppid=", "-p", String(pid)], { encoding: "utf8", timeout: 2000 }).trim()); } catch { return null; }
    if (!Number.isSafeInteger(pid)) return null;
  }
  return null;
}

const lastLine = (text: unknown) => String(text ?? "").split("\n").map((line) => line.trim()).filter(Boolean).at(-1) ?? "";

export function showSession(): string {
  const named = process.env.CLAUDE_CODE_SESSION_ID;
  const id = named && sessionName.test(named) ? named : sessionAbove();
  if (!id) throw new Error(say("show-no-session"));
  const command = showContext();
  if (!command) throw new Error(say("show-missing"));
  let line: string;
  try {
    line = lastLine(execFileSync(process.execPath, [command, id], { encoding: "utf8", timeout: 60000, stdio: ["ignore", "pipe", "pipe"] }));
  } catch (error) {
    const failure = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; signal?: string | null };
    if (failure.code === "ENOENT") throw new Error(say("show-missing"));
    const reason = failure.code === "EACCES" ? say("show-cannot-run")
      : failure.code === "ETIMEDOUT" || failure.signal ? say("show-no-answer")
      : (lastLine(failure.stdout) || lastLine(failure.stderr)).replace(/^show-context:\s*/, "") || say("show-no-output");
    throw new Error(say("show-failed", { reason }));
  }
  if (!line) throw new Error(say("show-failed", { reason: say("show-no-output") }));
  const url = line.match(/https?:\/\/(?:127\.0\.0\.1|localhost):\d+\S*/)?.[0];
  if (!url) return line;
  return say(line.includes("no browser opened") ? "show-closed" : "show-open", { url });
}
