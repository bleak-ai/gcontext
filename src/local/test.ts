import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { interruptedTestPage, doneChanges, recordCapture, undoTarget } from "../gateway/edit/changes.js";
import { readSettings } from "../gateway/state/settings.js";
import { promptFile } from "../gateway/prompt.js";
import { loginRunner, RunnerFailure } from "../models/local-login.js";
import { agentName, authStatus, binary, type Host, hosts, type Install, receipt } from "./install.js";
import { json, local, type Project, record, registered, safe, save, tree } from "./registry.js";
import { withLock } from "../gateway/state/lock.js";
import { projectLock } from "./registry.js";
import { Fault, messages } from "./messages.js";
import { ensureWorker, workerLog } from "./worker-start.js";

export type TestCall = { code: string; reason?: string; input: number; output: number };
export type TestResult = { agents?: Record<Host, TestCall>; error?: string };
export const testWaitMs = 110000;
const waitMs = testWaitMs;
const say = messages(new URL("../cli/setup/texts.md", import.meta.url));
const prompt = promptFile(new URL("./test-call.md", import.meta.url));
const page = "capture-test.md";
const testTitle = "Handbook write and Undo";
async function folder(p: Project, id:string) {
  const book = join(p.project, "handbook");
  const path = safe(book, page);
  const bytes = readFileSync(new URL("./test-page.md",import.meta.url));
  if (existsSync(path)) {
    const requests = new Set(readdirSync(join(local(),"tests")).filter(f => /^[a-f0-9-]+\.started$/.test(f)).map(f => f.slice(0,-8)));
    const previous = interruptedTestPage(p.name,requests,page,bytes);
    if (previous) await undoTarget(p.name,previous);
  }
  const before = JSON.stringify(tree(book));
  await recordCapture(p.name, id, testTitle, [page], async () => {
    writeFileSync(path, bytes, { flag: "wx" });
    return { written: [page], removed: [] };
  });
  const change = doneChanges(p.name).find((r) => r.change.capture === id && !r.change.undone)!;
  await undoTarget(p.name, change.change.id);
  if (existsSync(path) || JSON.stringify(tree(book)) !== before) throw Error("Handbook differs after Undo");
}

async function testCall(host: Host, p: Project, inst: Install): Promise<TestCall> {
  const result = { code: "absent", input: 0, output: 0 };
  if (!binary(host)) return result;
  const word = "ready-" + randomUUID();
  const timeout = Number(process.env.GCONTEXT_TEST_TIMEOUT_MS || 90000);
  const runner = loginRunner(host, inst, () => {}, undefined, timeout);
  try {
    const reply = await runner.run({
      prompt: prompt({ word }),
      label: "test",
      tools: [],
      format: "json",
      cwd: p.project,
      model: readSettings(p.name).model,
    });
    result.input = reply.tokens.input + reply.tokens.cache_write;
    result.output = reply.tokens.output;
    if (!reply.answer?.includes(word)) throw Error(reply.answer || "Empty reply");
    return { ...result, code: "passed" };
  } catch (error) {
    const raw = error instanceof RunnerFailure ? error.raw : String(error);
    save(
      join(local(), "setup-error.txt"),
      ["gcontext setup", new Date().toISOString(), host, raw, (error as Error).stack].join("\n"),
    );
    if (authStatus(host, inst) === false) return { ...result, code: "SIGN_IN" };
    const reason = error instanceof RunnerFailure && error.code === "TIMEOUT"
      ? say("timeout")
      : (error instanceof RunnerFailure && error.code === "LIMIT" ||
          /rate.limit|too many requests|overloaded|service (?:unavailable|busy)/i.test(raw))
      ? say("busy")
      : say("error-reason");
    return { ...result, code: "NO_ANSWER", reason };
  }
}
export async function handleTests() {
  const dir = join(local(), "tests");
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir).filter((n) => /^[a-f0-9-]+\.json$/.test(n))) {
    const base = join(dir, name.slice(0, -5));
    if (existsSync(base + ".result.json")) continue;
    const request = json<{ project: string; time: number }>(base + ".json");
    if (Date.now() - request.time > waitMs) continue;
    record(base + ".started", true);
    await withLock(projectLock(request.project, "worker"), async () => {
      if (existsSync(base + ".result.json") || Date.now() - request.time > waitMs) return;
      let result: TestResult;
      try {
        const p = registered(request.project)!;
        await folder(p,name.slice(0,-5));
        record(base + ".folder", true);
        const inst = json<Install>(receipt());
        const [claude, codex] = await Promise.all(hosts.map((host) => testCall(host, p, inst)));
        result = { agents: { claude: claude!, codex: codex! } };
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        result = { error: code === "EPERM" || code === "EACCES" ? "FOLDER_BLOCKED" : "INTERNAL" };
        save(join(local(), "setup-error.txt"), ["gcontext setup", new Date().toISOString(), (error as Error).stack].join("\n"));
      }
      record(base + ".result.json", result);
    });
  }
}
export async function requestTest(project: string, primary: Host = "claude") {
  const base = join(local(), "tests", randomUUID());
  const time = Date.now();
  record(base + ".json", { project, time });
  record(join(local(), "wake"), randomUUID());
  ensureWorker();
  const helperStart = () => new Fault("HELPER_START", { log: workerLog() });
  const startLimit = Number(process.env.GCONTEXT_TEST_START_MS || 20000);
  for (;;) {
    if (existsSync(base + ".result.json")) {
      const result = json<TestResult>(base + ".result.json");
      if (result.error) throw result.error === "HELPER_START" ? helperStart() : new Fault(result.error);
      return result.agents!;
    }
    if (Date.now() - time >= startLimit && !existsSync(base + ".started")) {
      record(base + ".result.json", { error: "HELPER_START" });
      throw helperStart();
    }
    if (Date.now() - time >= waitMs) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!existsSync(base + ".started")) throw helperStart();
  if (!existsSync(base + ".folder")) throw new Fault("FOLDER_BLOCKED");
  const log = join(local(), "setup-error.txt"), reason = say("timeout");
  save(log, ["gcontext setup", new Date().toISOString(), primary, reason].join("\n"));
  throw new Fault("NO_ANSWER", { agent: agentName(primary), log, reason });
}
