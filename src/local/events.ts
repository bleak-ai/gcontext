import { existsSync, lstatSync, readdirSync, readFileSync, watch } from "node:fs";
import { spawn } from "node:child_process";
import { parentPort, Worker, workerData } from "node:worker_threads";
import { basename, join } from "node:path";
import { randomUUID } from "node:crypto";
import { processGone, withLock } from "../gateway/state/lock.js";
import { handleTests } from "./test.js";
import { backgroundRollout, hostStore, rolloutHeader, transcript } from "../cli/setup/usage.js";
import { conversationSource } from "../readers/claude-code/conversation.js";
import {
  json,
  plain,
  safe,
  local,
  type Project,
  projectLock,
  projectRoot,
  record,
  registered,
  registration,
  sha,
} from "./registry.js";
import { authStatus, configRoot, type Host, type Install, receipt } from "./install.js";
import { inboxFolder } from "../readers/package/inbox.js";
import { writePackage } from "../readers/package/write.js";
import { reopenIfGrew, sessionFinished, sweepFinished, type Start } from "./finished.js";
import { activeParts, localTitle, userTexts } from "./recent.js";
import { messages } from "./messages.js";
const say = messages(new URL("./messages.md", import.meta.url));
import { CaptureProblem, type ProblemCode, problemText } from "./problem.js";
export type Part = { text: string; origin: string; at?: string; kind?: string };
export type End = {
  host: Host;
  session: string;
  hint?: string;
  id: string;
  time: string;
  start: string;
  since?: string;
  parts?: Part[];
  error?: string;
  code?: ProblemCode;
  lastTry?: string;
  done?: boolean;
  background?: boolean;
  retry?: number;
  attempts?: number;
};
const files = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((k) => k.endsWith(".json")).sort().map((k) => join(dir, k)) : [];
export function diagnostics(p: Project) {
  const dir = registration(p.project);
  return [
    ...files(join(dir, "starts")).map((f) => json<Start>(f)).filter((r) => !r.ended && !r.background).map(
      (r) => r.session + ": Waiting for session end",
    ),
    ...files(join(dir, "queue")).map((f) => json<End>(f)).filter((e) => !e.done && !e.background).map((e) =>
      e.error ? problemText(e.code, e.host, (e.attempts ?? 0) >= 8 ? p.name : undefined) : say("end-received")
    ),
  ];
}
export function readParts(p: Project, e: Pick<End, "host" | "session" | "hint">, rec = transcript(e.host, p.project, e.session, e.hint)): Part[] {
  if (!rec) throw new CaptureProblem("no-record", say("waiting-for-the-session-record-for", { host: e.host, session: e.session }));
  if (e.host === "claude") {
    return conversationSource({
      id: e.session,
      file: rec.file,
      assets: [],
      records: rec.rows.map((value, i) => ({ value, origin: "line:" + (i + 1) })),
    }).paragraphs;
  }
  return rec.rows.flatMap((r, i) => {
    const msg = r.payload;
    if (
      r.type !== "response_item" || msg?.type !== "message" || !["assistant", "user"].includes(msg.role) ||
      !Array.isArray(msg.content)
    ) {
      return [];
    }
    return msg.content.filter((c: Record<string, unknown>) =>
      ["input_text", "output_text"].includes(String(c.type)) && typeof c.text === "string" && c.text.trim() &&
      !/^<(?:environment_context|permissions instructions|system-reminder|INSTRUCTIONS)>/.test(c.text)
    ).map((c: { text: string }) => ({ text: c.text, origin: "line:" + (i + 1), kind: msg.role, at: r.timestamp }));
  });
}
export function endedPackage(p: Project, end: End, parts: Part[]) {
  const title = localTitle(userTexts(parts), end.start);
  return { schema: 1, handbook: p.name, session: end.id, agent: { name: end.host }, sentAt: end.time,
    startedAt: end.start, endedAt: end.time, ended: true, title, parts };
}
function isBackground(project: string, hint?: string) {
  const root = hostStore("codex", project);
  if (typeof hint !== "string" || !hint.startsWith(root + "/") || !hint.endsWith(".jsonl")) return false;
  try {
    const file = safe(root, hint.slice(root.length + 1));
    if (!lstatSync(file).isFile()) return false;
    const meta = rolloutHeader(file, project);
    return !!meta && backgroundRollout(meta);
  } catch {
    return false;
  }
}
const startFile = (project: string, host: Host, session: string) =>
  join(registration(project), "starts", sha(host + "\0" + session) + ".json");

export async function event(host: Host, kind: string) {
  const e = JSON.parse(readFileSync(0, "utf8"));
  if (
    !["claude", "codex"].includes(host) || e.hook_event_name !== kind ||
    !["SessionStart", "SessionEnd"].includes(kind) || typeof e.cwd !== "string" || typeof e.session_id !== "string" ||
    !e.session_id || e.agent_id || e.agent_type ||
    ["sdk", "sdk-cli"].includes(process.env.CLAUDE_CODE_ENTRYPOINT ?? "") ||
    ["subagent", "internal", "exec"].includes(e.source) || process.env.GCONTEXT_BACKGROUND
  ) {
    return "";
  }
  const sweep = spawn(process.execPath, [...process.execArgv, process.argv[1]!, "local-sweep"], {
    detached: true,
    stdio: "ignore",
    env: { ...process.env, GCONTEXT_BACKGROUND: "1" },
  });
  sweep.unref();
  if (kind === "SessionEnd") {
    let root: string;
    try { root = projectRoot(e.cwd); } catch { return ""; }
    try {
      await sessionFinished({ root, host, session: e.session_id, file: typeof e.transcript_path === "string" ? e.transcript_path : undefined, reason: "ended", waitMs: AUTO_WAIT_MS });
    } catch { /* never hold the end of a session */ }
    return "";
  }
  return capture(host, kind, e);
}
const AUTO_WAIT_MS = 1000;
// The capture work of a start or an end of a session.
async function capture(host: Host, kind: string, e: { cwd: string; session_id: string; transcript_path?: unknown; source?: string }) {
  let root: string;
  try {
    root = projectRoot(e.cwd);
  } catch {
    return "";
  }
  if (registered(root)?.phase !== "active") return "";
  const session = e.session_id, hint = typeof e.transcript_path === "string" ? e.transcript_path : undefined;
  const file = startFile(root, host, session);
  if (host === "codex" && isBackground(root, hint)) return "";
  return withLock(projectLock(root, "events"), async () => {
    const p = registered(root);
    if (p?.phase !== "active") return "";
    const old = existsSync(file) ? json<Start>(file) : undefined;
    if (!old || old.ended || Date.parse(old.start) < Date.parse(p.since)) {
      record(file, { id: randomUUID(), session, host, start: new Date().toISOString(), ended: false });
    }
    const { start } = await import("./recent.js");
    return start(p, host, session, e.source);
  });
}
export async function endSession(project: Project, host: Host, session: string, hint?: string): Promise<string | undefined> {
  const dir = registration(project.project), file = startFile(project.project, host, session);
  return withLock(projectLock(project.project, "events"), async () => {
    const p = registered(project.project);
    if (p?.phase !== "active") return "";
    if (host === "codex" && isBackground(p.project, hint)) {
      if (!existsSync(file)) return;
      const old = json<Start>(file);
      if (!old.ended) record(file, { ...old, background: true, ended: true });
      return;
    }
    let old = existsSync(file) ? json<Start>(file) : undefined;
    if (old?.ended && hint) {
      try {
        const stat = lstatSync(hint);
        old = reopenIfGrew(file, old, stat.mtimeMs, stat.size);
      } catch { /* The transcript read below gives the useful error. */ }
    }
    if (old?.ended) return old.id;
    const needsFirst = !old || old.found && !old.first && old.start === p.since;
    if (!old) {
      old = { id: randomUUID(), session, host, start: p.since, ended: false, found: true };
      record(file, old);
    }
    if (Date.parse(old.start) < Date.parse(p.since)) old.start = p.since;
    let end: End = {
      host,
      session,
      id: old.id,
      time: new Date().toISOString(),
      start: old.start,
      since: p.since,
      hint,
    };
    const dest = join(dir, "queue", old.id + ".json");
    if (existsSync(dest)) end = json<End>(dest);
    else {
      try {
        const rec = transcript(host, p.project, end.session, end.hint);
        if (!rec) throw new CaptureProblem("no-record", say("waiting-for-the-session-record-for", { host, session: end.session }));
        if (needsFirst) {
          const first = rec.rows.find(r => Number.isFinite(Date.parse(r.timestamp)))?.timestamp;
          old.first = first;
          if (first && Date.parse(first) > Date.parse(p.since)) old.start = end.start = first;
        }
        end.parts = readParts(p, end, rec);
        try {
          const stat = lstatSync(rec.file);
          old.fileTime = stat.mtimeMs;
          old.fileSize = stat.size;
        } catch { /* The capture can still use the rows already read. */ }
      } catch (err) {
        end.code = err instanceof CaptureProblem ? err.code : "no-record";
        end.error = (err as Error).message;
      }
      const parts = end.parts && activeParts(p, end, end.parts);
      if (parts?.length) {
        try { await writePackage(inboxFolder(p.name), endedPackage(p, end, parts)); }
        catch (err) { end.error = (err as Error).message; }
      }
      record(dest, end);
    }
    const { acknowledge } = await import("./recent.js");
    acknowledge(p, host, session, true);
    record(file, { ...old, start: end.start, session, ended: true, endedAt: end.time, last: end.parts?.findLast(part => part.at)?.at ?? end.time });
    record(join(local(), "wake"), randomUUID());
    return old.id;
  });
}
function setupChat(p: Project) {
  if (p.host !== "claude" || !p.session || basename(p.session) !== p.session) return;
  const start = startFile(p.project, "claude", p.session);
  if (existsSync(start) && json<Start>(start).ended) return;
  try {
    const chat = safe(hostStore("claude", p.project), p.session + ".jsonl");
    if (lstatSync(chat, { throwIfNoEntry: false })?.isFile()) return chat;
  } catch { /* An unsafe or unreadable chat cannot establish a session end. */ }
}
function setupSessionGone(p: Project): boolean {
  const dir = join(configRoot("claude"), "sessions");
  let names: string[];
  try { names = readdirSync(plain(dir)); } catch { return false; }
  for (const name of names.filter(name => name.endsWith(".json"))) {
    try {
      const file = plain(join(dir, name));
      if (!lstatSync(file).isFile()) continue;
      const agent = json<{ pid: number; sessionId: string }>(file);
      if (agent.sessionId !== p.session || !Number.isSafeInteger(agent.pid) || agent.pid <= 0) continue;
      if (!processGone(agent.pid)) return false;
    } catch { continue; }
  }
  return true;
}
export async function drain(run?: (p: Project, e: End, parts: Part[]) => Promise<void>) {
  const projects = join(local(), "projects");
  if (!existsSync(projects)) return;
  for (const k of readdirSync(projects)) {
    const dir = join(projects, k), p = json<Project>(join(dir, "project.json"));
    if (p.phase !== "active") continue;
    await withLock(projectLock(p.project, "worker"), async () => {
      if (registered(p.project)?.phase !== "active") return;
      const chat = setupChat(p);
      if (chat && setupSessionGone(p)) await endSession(p, "claude", p.session, chat);
      const blocked = new Set<string>();
      for (const file of files(join(dir, "queue")).sort((a, b) => json<End>(a).time.localeCompare(json<End>(b).time))) {
        const e = json<End>(file);
        const sessionKey = e.host + ":" + e.session;
        if (e.done) continue;
        if (e.host === "codex" && isBackground(p.project, e.hint)) {
          await withLock(projectLock(p.project, "events"), async () => {
            const tracking = startFile(p.project, e.host, e.session);
            const start = existsSync(tracking) ? json<Start>(tracking) : undefined;
            if (start?.id === e.id) record(tracking, { ...start, background: true });
            record(file, { ...e, done: true, background: true, code: undefined, error: undefined });
          });
          continue;
        }
        if (blocked.has(sessionKey)) continue;
        if ((e.attempts ?? 0) >= 8 || e.retry && Date.now() < e.retry) {
          blocked.add(sessionKey);
          continue;
        }
        try {
          const all = e.parts ??
            readParts(p, e).filter((part) => !part.at || Date.parse(part.at) <= Date.parse(e.time));
          if (!e.parts) {
            const tracking = join(dir, "starts", sha(e.host + "\0" + e.session) + ".json");
            const latest = existsSync(tracking) ? json<{ id: string }>(tracking) : undefined;
            const laterStart = latest && latest.id !== e.id;
            const captureResumed = Date.parse(p.since) > Date.parse(e.time);
            if ((laterStart || captureResumed) && all.some((part) => !part.at)) {
              throw new CaptureProblem("no-record", say("a-resumed-session-has-messages-without-a-time-inspect-the"));
            }
            e.parts = all;
            record(file, e);
          }
          const progress = join(dir, "progress", sha(e.host + ":" + e.session) + ".json");
          const previous = existsSync(progress) ? json<{ count: number; digest: string }>(progress) : undefined,
            start = previous?.count ?? 0;
          if (previous && sha(JSON.stringify(all.slice(0, start))) !== previous.digest) {
            throw new CaptureProblem("no-record", say("earlier-messages-changed-inspect-the-session-record"));
          }
          if (!run) continue;
          const suffix = activeParts(p, e, all.slice(start));
          if (suffix.length) await run(p, e, suffix);
          else if (!previous) {
            const { emptyReceipt } = await import("./recent.js");
            emptyReceipt(p, e);
          }
          record(progress, { count: all.length, digest: sha(JSON.stringify(all)) });
          record(file, { ...e, done: true, code: undefined, error: undefined });
        } catch (err) {
          blocked.add(sessionKey);
          e.code = err instanceof CaptureProblem ? err.code : "other";
          e.lastTry = new Date().toISOString();
          e.error = (err as Error).message;
          e.attempts = (e.attempts ?? 0) + 1;
          e.retry = Date.now() + Math.min(300000, Number(process.env.GCONTEXT_RETRY_MS ?? 1000) * 2 ** Math.min(8, e.attempts));
          record(file, e);
        }
      }
    }, 1000);
  }
}
// Called by gcontext on with the project worker lock held.
export function retryAfterLogin(p: Project) {
  const pending = files(join(registration(p.project), "queue")).flatMap(file => {
    let end: End;
    try { end = json<End>(file); } catch { return []; }
    return !end?.done && end?.code === "sign-in" && (end.attempts ?? 0) >= 8 ? [{ file, end }] : [];
  });
  if (!pending.length || !existsSync(receipt())) return 0;
  const installed = json<Install>(receipt());
  const agents = new Set(pending.map(({ end }) => end.host));
  let count = 0;
  for (const host of agents) {
    if (!installed.agents[host] || authStatus(host, installed) !== true) continue;
    for (const { file, end } of pending.filter(item => item.end.host === host)) {
      record(file, { ...end, attempts: 0, retry: undefined, code: undefined, error: undefined });
      count++;
    }
  }
  if (count) record(join(local(), "wake"), randomUUID());
  return count;
}
export async function worker(once: boolean, run?: Parameters<typeof drain>[0]) {
  if (once) {
    await handleTests();
    await drain(run);
    return;
  }
  // Captures can block in a synchronous model runner. Keep the test watcher on its own event loop.
  if (workerData === "capture" && parentPort) {
    const port = parentPort;
    port.on("message", async () => {
      try { await drain(run); } catch (e) { console.error((e as Error).message); }
      port.postMessage("done");
    });
    await new Promise<void>((resolve) => port.once("close", resolve));
    return;
  }
  const projects = join(local(), "projects");
  for (const k of existsSync(projects) ? readdirSync(projects) : []) {
    const dir = join(projects, k), p = json<Project>(join(dir, "project.json"));
    if (p.phase !== "active") continue;
    await withLock(projectLock(p.project, "worker"), async () => {
      for (const file of files(join(dir, "queue"))) {
        const e = json<End>(file);
        if (!e.done && e.attempts === 8 && (e.code === "no-record" || e.code === "no-answer")) {
          record(file, { ...e, attempts: 7, retry: 0 });
        }
      }
    });
  }
  const { startDoor } = await import("./door.js");
  const stopDoor = await startDoor();
  const captures = new Worker(process.argv[1]!, { argv: ["local-worker"], workerData: "capture" });
  let testing = false, draining = false;
  captures.on("message", () => { draining = false; });
  const tick = () => {
    void sweepFinished().catch((e) => console.error(e.message));
    if (!testing) {
      testing = true;
      void handleTests().catch((e) => console.error(e.message)).finally(() => { testing = false; });
    }
    if (!draining) {
      draining = true;
      captures.postMessage("drain");
    }
  };
  const watcher = watch(local(), (_type, f) => { if (f === "wake") tick(); });
  watcher.on("error", (error) => { console.error(error.message); watcher.close(); });
  const timer = setInterval(tick, Number(process.env.GCONTEXT_RETRY_MS ?? 5000));
  tick();
  try {
    await new Promise<void>((resolve, reject) => {
      process.once("SIGTERM", resolve);
      captures.once("error", reject);
      captures.once("exit", (code) => reject(Error("Capture worker exited: " + code)));
    });
  } finally {
    stopDoor();
    clearInterval(timer);
    watcher.close();
    await captures.terminate();
  }
}
