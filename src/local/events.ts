import { existsSync, readdirSync, readFileSync, watch } from "node:fs";
import { parentPort, Worker, workerData } from "node:worker_threads";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { withLock } from "../gateway/state/lock.js";
import { handleTests } from "./test.js";
import { transcript } from "../cli/setup/usage.js";
import { conversationSource } from "../readers/claude-code/conversation.js";
import {
  json,
  local,
  type Project,
  projectLock,
  projectRoot,
  record,
  registered,
  registration,
  sha,
} from "./registry.js";
import { type Host } from "./install.js";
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
  parts?: Part[];
  error?: string;
  code?: ProblemCode;
  lastTry?: string;
  done?: boolean;
  retry?: number;
  attempts?: number;
};
const files = (dir: string) =>
  existsSync(dir) ? readdirSync(dir).filter((k) => k.endsWith(".json")).sort().map((k) => join(dir, k)) : [];
export function diagnostics(p: Project) {
  const dir = registration(p.project);
  return [
    ...files(join(dir, "starts")).map((f) => json<{ ended: boolean; session: string }>(f)).filter((r) => !r.ended).map(
      (r) => r.session + ": Waiting for session end",
    ),
    ...files(join(dir, "queue")).map((f) => json<End>(f)).filter((e) => !e.done).map((e) =>
      e.error ? problemText(e.code, e.host) : say("end-received")
    ),
  ];
}
export function readParts(p: Project, e: End): Part[] {
  const rec = transcript(e.host, p.project, e.session, e.hint);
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
  let root: string;
  try {
    root = projectRoot(e.cwd);
  } catch {
    return "";
  }
  const p = registered(root);
  if (!p || p.phase !== "active" || p.session === e.session_id) return "";
  const dir = registration(root), key = sha(host + "\0" + e.session_id), file = join(dir, "starts", key + ".json");
  return withLock(projectLock(root, "events"), async () => {
    if (registered(root)?.phase !== "active") return "";
    const old = existsSync(file) ? json<{ id: string; start: string; ended: boolean }>(file) : undefined;
    if (kind === "SessionStart") {
      if (!old || old.ended || Date.parse(old.start) < Date.parse(p.since)) {
        record(file, { id: randomUUID(), session: e.session_id, start: new Date().toISOString(), ended: false });
      }
      const { start } = await import("./recent.js");
      return start(p, host, e.session_id, e.source);
    }
    if (!old || old.ended || Date.parse(old.start) < Date.parse(p.since)) return "";
    const end: End = {
      host,
      session: e.session_id,
      id: old.id,
      time: new Date().toISOString(),
      start: old.start,
      ...(typeof e.transcript_path === "string" && { hint: e.transcript_path }),
    };
    const dest = join(dir, "queue", old.id + ".json");
    if (!existsSync(dest)) {
      try {
        end.parts = readParts(p, end);
      } catch (err) {
        end.code = err instanceof CaptureProblem ? err.code : "other";
        end.error = (err as Error).message;
      }
      record(dest, end);
    }
    const { acknowledge } = await import("./recent.js");
    acknowledge(p, host, e.session_id, true);
    record(file, { ...old, session: e.session_id, ended: true });
    record(join(local(), "wake"), randomUUID());
    return "";
  });
}
export async function drain(run?: (p: Project, e: End, parts: Part[]) => Promise<void>) {
  const projects = join(local(), "projects");
  if (!existsSync(projects)) return;
  for (const k of readdirSync(projects)) {
    const dir = join(projects, k), p = json<Project>(join(dir, "project.json"));
    if (p.phase !== "active") continue;
    await withLock(projectLock(p.project, "worker"), async () => {
      if (registered(p.project)?.phase !== "active") return;
      const blocked = new Set<string>();
      for (const file of files(join(dir, "queue")).sort((a, b) => json<End>(a).time.localeCompare(json<End>(b).time))) {
        const e = json<End>(file);
        const sessionKey = e.host + ":" + e.session;
        if (e.done || blocked.has(sessionKey)) continue;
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
            if (latest && latest.id !== e.id && all.some((part) => !part.at)) {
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
          const suffix = all.slice(start).filter((a) => !a.at || Date.parse(a.at) >= Date.parse(p.since));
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
