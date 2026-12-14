import { spawnSyncWithGroupTimeout } from "../process-timeout.js";
import { agentSpawn } from "../local/command-line.js";
import { binary, type Host, type Install, loginEnvironment, neutralCwd } from "../local/install.js";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";
import { recordModelExecution } from "./records.js";
import { DisplayError, messages } from "../local/messages.js";
const say = messages(new URL("./messages.md", import.meta.url));
export class RunnerFailure extends Error {
  constructor(readonly code: string, readonly raw = "") {
    super(say("host-call-failed"));
  }
}
export function loginRunner(
  host: Host,
  i: Install,
  usage: (n: number | undefined) => void,
  beforeCall: () => void = () => {},
  timeout = 180000,
): ModelRunner {
  function prepare(req: ModelRequest) {
    const exe = binary(host);
    if (!exe) throw new RunnerFailure("AGENT_PATH");
    const env = loginEnvironment([exe], i.environment);
    const cwd = neutralCwd();
    const args = host === "claude"
      ? [
        "-p",
        "--safe-mode",
        "--output-format",
        "json",
        "--model",
        req.model,
        "--tools",
        "",
        "--no-session-persistence",
        "--strict-mcp-config",
      ]
      : [
        "exec",
        "--json",
        "--ephemeral",
        "--ignore-user-config",
        "--skip-git-repo-check",
        "--sandbox",
        "read-only",
        "-c",
        'model_provider="openai"',
        "-c",
        'web_search="disabled"',
        "-c",
        "features.shell_tool=false",
        "-c",
        "features.hooks=false",
        "-",
      ];
    beforeCall();
    recordModelExecution({ command: host === "claude" ? "claude -p" : "codex exec", cwd, tools: host === "claude" ? [] : null });
    return { exe, args, env, cwd };
  }
  type Result = { stdout: string; stderr: string; status: number | null; error?: Error };
  function parse(req: ModelRequest, r: Result, started: number): ModelReply {
    if (r.error || r.status !== 0) {
      let code = r.status === 124 || (r.error as NodeJS.ErrnoException)?.code === "ETIMEDOUT" ? "TIMEOUT" : "CAPTURE";
      for (const line of [r.stdout, r.stderr].flatMap((text) => (text ?? "").trim().split("\n"))) {
        try {
          const event = JSON.parse(line), reason = event.error?.code ?? event.error?.type ?? event.code;
          if (
            ["rate_limit_error", "rate_limit_exceeded", "overloaded_error", "service_unavailable", "too_many_requests"]
              .includes(reason) || [429, 503].includes(event.status)
          ) {
            code = "LIMIT";
          }
          if (["trust_required", "permission_required"].includes(reason)) code = "TRUST";
          const u = event.usage;
          if (u) {
            const values = [
              u.input_tokens,
              u.output_tokens,
              u.cache_creation_input_tokens ?? 0,
              u.cache_read_input_tokens ?? 0,
            ];
            if (values.every((v) => Number.isSafeInteger(v) && v >= 0)) usage(values.reduce((a, b) => a + b, 0));
          }
        } catch { /* Free-form diagnostics never become a login verdict. */ }
      }
      throw new RunnerFailure(code, r.stdout + "\n" + r.stderr);
    }
    let answer: string | undefined,
      model = host === "claude" ? req.model : "codex",
      input = 0,
      output = 0,
      read = 0,
      write = 0,
      measured = false;
    if (host === "claude") {
      const v = JSON.parse(r.stdout);
      if (!v.is_error && typeof v.result === "string") answer = v.result;
      const u = v.usage;
      if (u) {
        input = u.input_tokens;
        output = u.output_tokens;
        write = u.cache_creation_input_tokens ?? 0;
        read = u.cache_read_input_tokens ?? 0;
        measured = true;
      }
    } else {
      let complete = false;
      for (const line of r.stdout.trim().split("\n")) {
        const v = JSON.parse(line);
        if (v.type === "turn.failed" || v.type === "error") {
          throw new RunnerFailure("CAPTURE", r.stdout);
        }
        if (v.type === "item.completed" && v.item?.type === "agent_message") answer = v.item.text;
        if (v.type === "turn.completed") {
          complete = true;
          if (v.usage) {
            input = v.usage.input_tokens;
            output = v.usage.output_tokens;
            measured = true;
          }
        }
      }
      if (!complete) throw new DisplayError(say("codex-ended-before-its-answer"));
    }
    const n = measured && [input, output, read, write].every((v) => Number.isSafeInteger(v) && v >= 0)
      ? input + output + read + write
      : undefined;
    usage(n);
    if (!answer?.trim()) throw new DisplayError(say("gave-no-answer", { host }));
    return {
      answer,
      error: null,
      model,
      seconds: (Date.now() - started) / 1000,
      turns: 1,
      tools: [],
      tokens: { input, output, cache_read: read, cache_write: write, thinking: 0 },
      usage: n === undefined ? null : { total_tokens: n },
      events: [],
    };
  }
  return {
    name: host,
    runSync(req) {
      const started = Date.now(), { exe, args, env, cwd } = prepare(req);
      return parse(
        req,
        spawnSyncWithGroupTimeout(exe, args, { env, cwd, input: req.prompt, maxBuffer: 64 * 1024 * 1024, timeout }),
        started,
      );
    },
    async run(req) {
      const { execFile } = await import("node:child_process");
      const started = Date.now(), { exe, args, env, cwd } = prepare(req);
      const result = await new Promise<Result>((resolve) => {
        const start = agentSpawn(exe, args);
        const child = execFile(
          start.command,
          start.args,
          { cwd, env, timeout, killSignal: "SIGKILL", maxBuffer: 64 * 1024 * 1024, shell: start.shell, windowsHide: true },
          (error, stdout, stderr) => {
            resolve({ error: error ?? undefined, stdout, stderr, status: error?.killed ? 124 : error ? 1 : 0 });
          },
        );
        child.stdin?.on("error", () => {});
        child.stdin?.end(req.prompt);
      });
      try {
        return parse(req, result, started);
      } catch (error) {
        if (error instanceof RunnerFailure) throw error;
        throw new RunnerFailure("CAPTURE", result.stdout + "\n" + result.stderr);
      }
    },
  };
}
