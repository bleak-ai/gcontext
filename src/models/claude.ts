// The claude runner: one call to claude -p, with the Claude login of the developer, never an API key: the environment of
// the call has no ANTHROPIC_API_KEY. --safe-mode keeps out the CLAUDE.md files, hooks, skills, MCP servers, and memory of
// the user. The prompt goes on standard input: Linux refuses one argument larger than 128 KB, and a whole handbook is larger.
import { spawn, spawnSync } from "node:child_process";
import { realpathSync } from "node:fs";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";
import { recordModelExecution } from "./records.js";
import type { Tokens, ToolCall } from "./types.js";
import { killProcessTree, spawnSyncWithGroupTimeout } from "../process-timeout.js";

// The arguments of claude -p, and its environment without ANTHROPIC_API_KEY, and without what says that a Claude Code
// session runs around it: a gcontext capture that runs inside a session is no nested session of it. A json call gives one result object. A
// stream-json call gives every event (--verbose) and accepts the edits of its tools.
function setup(request: ModelRequest) {
  const stream = request.format === "stream-json";
  const tools = request.tools.length ? ["--tools", ...request.tools, "--allowedTools", ...request.tools] : ["--tools", ""];
  // The login of claude is in the home folder. A caller that sets another HOME (the E2E test does, so that gcontext reads
  // its own transcripts) sets GCONTEXT_CLAUDE_HOME to the home folder of the login.
  const claudeHome = process.env.GCONTEXT_CLAUDE_HOME;
  const env: NodeJS.ProcessEnv = { ...process.env, ...(claudeHome ? { HOME: claudeHome } : {}) };
  delete env.GCONTEXT_CLAUDE_HOME;
  delete env.ANTHROPIC_API_KEY;
  delete env.CLAUDECODE;
  delete env.CLAUDE_CODE_ENTRYPOINT;
  const args = [
    "-p",
    "--safe-mode", "--output-format", request.format, ...(stream ? ["--verbose"] : []), "--model", request.model, ...tools,
    ...(stream ? ["--permission-mode", "acceptEdits"] : []), "--no-session-persistence", "--strict-mcp-config",
    ...(request.effort ? ["--effort", request.effort] : []),
  ];
  return { args, env };
}

// What the process gave. startError: the process did not start.
type Output = { stdout: string; stderr: string; startError?: string };
const timeoutMs = () => Number(process.env.GCONTEXT_CLAUDE_TIMEOUT_MS ?? 20 * 60 * 1000);

const tokensOf = (usage: Record<string, any>): Tokens => ({
  input: usage.input_tokens ?? 0,
  cache_write: usage.cache_creation_input_tokens ?? 0,
  cache_read: usage.cache_read_input_tokens ?? 0,
  output: usage.output_tokens ?? 0,
  thinking: usage.output_tokens_details?.thinking_tokens ?? 0,
});

// A json call: one result object. An error result, a result with no text, or an output that is not JSON gives no answer.
function jsonReply(request: ModelRequest, output: Output, seconds: number): ModelReply {
  const empty = { model: request.model, seconds, turns: 0, tools: [], tokens: tokensOf({}), usage: null, events: [] };
  if (output.startError) return { ...empty, answer: null, error: `claude did not start: ${output.startError}` };
  try {
    const result = JSON.parse(output.stdout) as { result?: unknown; is_error?: boolean; num_turns?: number; usage?: Record<string, unknown>; modelUsage?: Record<string, unknown> };
    if (result.is_error || typeof result.result !== "string") throw new Error(String(result.result ?? "no answer"));
    return {
      ...empty, answer: result.result, error: null, model: Object.keys(result.modelUsage ?? {})[0] ?? request.model, turns: result.num_turns ?? 0,
      tokens: tokensOf(result.usage ?? {}), usage: result.usage ?? null,
    };
  } catch (error) {
    return { ...empty, answer: null, error: `claude -p failed: ${(error as Error).message || output.stderr.slice(0, 300) || output.stdout.slice(0, 300)}` };
  }
}

// A stream-json call: the events, one JSON object for each line. The last result event holds the answer and the usage.
// The tool calls name their file or pattern relative to the working folder.
function streamReply(request: ModelRequest, output: Output, seconds: number): ModelReply {
  const failure = output.startError ?? (output.stderr || output.stdout);
  const events: Record<string, any>[] = output.stdout.split("\n").filter(Boolean)
    .flatMap((line) => { try { return [JSON.parse(line)]; } catch { return []; } });
  const result = events.findLast((event) => event.type === "result") ?? { error: failure };
  const roots = [request.cwd, realpathSync(request.cwd)].map((root) => (root.endsWith("/") ? root : `${root}/`));
  const relative = (path: string) => roots.reduce((value, root) => (value.startsWith(root) ? value.slice(root.length) : value), path);
  const tools: ToolCall[] = events.filter((event) => event.type === "assistant")
    .flatMap((event) => event.message?.content ?? []).filter((block: any) => block.type === "tool_use")
    .map((block: any) => ({ tool: block.name, target: relative(String(block.input?.file_path ?? block.input?.pattern ?? block.input?.path ?? "")) }));
  const answer = typeof result.result === "string" ? result.result : null;
  return {
    answer, error: answer === null ? String(result.error ?? "see calls.json") : null, model: request.model, seconds,
    turns: result.num_turns ?? 0, tools, tokens: tokensOf(result.usage ?? {}), usage: result.usage ?? null, events,
  };
}

const replyOf = (request: ModelRequest, output: Output, started: number) =>
  (request.format === "json" ? jsonReply : streamReply)(request, output, (Date.now() - started) / 1000);

export const claudeRunner: ModelRunner = {
  name: "claude",
  runSync(request) {
    const started = Date.now();
    const { args, env } = setup(request);
    recordModelExecution({ command: "claude -p", cwd: request.cwd, tools: request.tools });
    const run = spawnSyncWithGroupTimeout("claude", args, { cwd: request.cwd, env, input: request.prompt, maxBuffer: 64 * 1024 * 1024, timeout: timeoutMs() });
    const timed = run.status === 124 || (run.error as NodeJS.ErrnoException | undefined)?.code === "ETIMEDOUT";
    return replyOf(request, { stdout: run.stdout ?? "", stderr: run.stderr ?? "", ...((run.error || timed) && { startError: timed ? `timed out after ${timeoutMs()} ms` : run.error!.message }) }, started);
  },
  run(request) {
    const started = Date.now();
    const { args, env } = setup(request);
    return new Promise((done) => {
      recordModelExecution({ command: "claude -p", cwd: request.cwd, tools: request.tools });
      const child = spawn("claude", args, { cwd: request.cwd, env });
      let stdout = "";
      let stderr = "";
      let ended = false;
      let timer: NodeJS.Timeout;
      const end = (output: Output) => { if (!ended) { ended = true; clearTimeout(timer); done(replyOf(request, output, started)); } };
      timer = setTimeout(() => { killProcessTree(child.pid); end({ stdout, stderr, startError: `timed out after ${timeoutMs()} ms` }); }, timeoutMs());
      timer.unref();
      child.stdout.on("data", (chunk) => (stdout += chunk));
      child.stderr.on("data", (chunk) => (stderr += chunk));
      child.on("error", (error) => end({ stdout, stderr, startError: error.message }));
      child.on("close", () => end({ stdout, stderr }));
      child.stdin.on("error", () => { /* The close or error event gives the result. */ });
      child.stdin.end(request.prompt);
    });
  },
};
