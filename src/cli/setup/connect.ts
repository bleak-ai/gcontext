import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { agentName, binary, candidates, codexEvents, type Host, hosts, install, verify } from "../../local/install.js";
import { Fault, messages } from "../../local/messages.js";
import { withLock } from "../../gateway/state/lock.js";
import { json, local, type Project, record, registration } from "../../local/registry.js";
import { requestTest } from "../../local/test.js";
import { agentSpawn } from "../../local/command-line.js";
import { startChecks } from "../../local/health-tool.js";
export const say = messages(new URL("./texts.md", import.meta.url));
export const host = (): Host => process.env.CODEX_THREAD_ID ? "codex" : "claude";
export const logPath = () => join(local(), "setup-error.txt");
function agentFault(code: string, h: Host, reason?: string) {
  const agent = agentName(h);
  if (code === "SIGN_IN") return new Fault(code, { agent, program: h, loginCommand: h === "claude" ? "/login" : "codex login" });
  if (code === "NO_ANSWER") return new Fault(code, { agent, reason: reason!, log: logPath() });
  const path = candidates(h).find(existsSync) ?? h;
  return new Fault("AGENT_PATH", {
    agent,
    path,
    install: "npm install -g " + (h === "claude" ? "@anthropic-ai/claude-code" : "@openai/codex"),
  });
}
export async function connect(p: Project) {
  const primary = host();
  if (!binary(primary)) throw agentFault("AGENT_PATH", primary);
  const failures = new Map<Host, Fault>();
  const inst = await withLock(join(local(), "machine.lock"), async () =>
    install(p.project, (h, fault) => {
      if (h === primary) throw fault;
      failures.set(h, fault);
    }));
  verify(inst, hosts.filter((h) => !failures.has(h)));
  // The check after each session, as basic setup turns it on: a first report with no model call, and the check on. The
  // status line that shows its score is in settings.json since install.
  await startChecks(p.project);
  if (p.phase === "connecting") {
    const script = fileURLToPath(new URL("../../gateway/facts/embed.py", import.meta.url));
    const start = agentSpawn(binary("uv")!, ["run", "--quiet", "--script", script]);
    const warm = spawn(start.command, start.args, {
      shell: start.shell,
      detached: true,
      windowsHide: true,
      stdio: ["pipe", "ignore", "ignore"],
    });
    warm.stdin.on("error", () => {});
    warm.stdin.end(JSON.stringify({ facts: [{ id: "setup", text: "handbook" }], queries: [], save: false, cache: local() }));
    warm.on("error", () => {});
    warm.unref();
  }
  const calls = await requestTest(p.project, primary);
  const logFile = join(registration(p.project), "log.json");
  const earlier = p.phase === "connecting" && existsSync(logFile)
    ? json<{ input: number; output: number }>(logFile)
    : { input: 0, output: 0 };
  const input = earlier.input + calls.claude.input + calls.codex.input;
  const output = earlier.output + calls.claude.output + calls.codex.output;
  if (p.phase === "connecting") record(logFile, { input, output, calls });
  const lines: string[] = [];
  let otherAgent = "";
  function other(h: Host, reason: string, action: string) {
    otherAgent = "\n" + say("other", { name: agentName(h), reason, action });
  }
  for (const h of [primary, ...hosts.filter((h) => h !== primary)]) {
    const r = calls[h], name = agentName(h);
    if (r.code === "absent" && !candidates(h).some(existsSync) && h !== primary) {
      lines.push(say("absent", { name }));
      continue;
    }
    const fault = failures.get(h) ?? (r.code === "passed" ? undefined : agentFault(r.code, h, r.reason));
    if (fault) {
      if (h === primary) throw fault;
      const [reason, action] = say(fault.code, fault.fields).split("\n");
      other(h, reason!, action!);
    }
    lines.push(say("test", { name, result: say(fault ? "failed" : "passed") }));
  }
  if (!failures.has("codex") && calls.codex.code === "passed") {
    try {
      await codexEvents(inst, p.project);
    } catch (error) {
      if (!(error instanceof Fault) || error.code !== "HOOK-APPROVAL") throw error;
      const [reason, action] = say("trust").split("\n");
      other("codex", reason!, action!);
    }
  }
  return { tests: lines.join(" "), otherAgent, input, output };
}
