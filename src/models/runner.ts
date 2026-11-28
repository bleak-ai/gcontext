// The model runner: the part that answers the model calls of gcontext. Every model call goes through it: the extraction
// and the preanalysis of the viewer (provider.ts), and the build and proposal of the gateway
// (call and callAsync below).
// These runners have this interface:
//   claude: claude -p with the Claude login of the developer, never an API key (claude.ts). The default.
//   replay: the answers of a folder of recorded answers, with no model call (replay.ts).
//   anthropic: the Anthropic Messages API with ANTHROPIC_API_KEY (anthropic.ts). Calls with no tools only.
//   openrouter: the OpenRouter chat completions API with OPENROUTER_API_KEY (openrouter.ts). Calls with no tools only.
// GCONTEXT_MODEL_PROVIDER picks the runner: claude, the default when it is not set, replay, with
// GCONTEXT_ANSWERS=<folder of recorded answers>, anthropic, or openrouter (api.ts: the model IDs, GCONTEXT_MODEL_ID,
// GCONTEXT_MAX_TOKENS). With GCONTEXT_RECORD=<folder>, the runner also saves each answer in that folder, in the form that
// replay reads (answers.ts). One more value, stub, is a test aid of tests/e2e (stub.ts).
import { resolve } from "node:path";
import { observedRunner } from "./records.js";
import { recording } from "./answers.js";
import { claudeRunner } from "./claude.js";
import { anthropicRunner } from "./anthropic.js";
import { openrouterRunner } from "./openrouter.js";
import { replayRunner } from "./replay.js";
import { stubRunner } from "./stub.js";
import type { Call, CallOptions, Tokens, ToolCall } from "./types.js";

// One model call. The prompt goes on standard input. cwd: the working folder of the call.
// format: "json" gives one result object, for the calls that answer one JSON value (the extraction and the preanalysis).
// "stream-json" gives every event of the call, with its tool calls and its measures (the build, the proposal, and the
// proposal of the gateway). tools: [] gives a call with no tools. system: the system text of the call. schema: the JSON
// schema of a json call; an API runner forces the answer to it. claude -p uses neither: its prompt holds both.
export type ModelRequest = {
  label: string; prompt: string; cwd: string; model: string; tools: string[]; format: "json" | "stream-json"; effort?: string; system?: string;
  schema?: unknown;
};

// The answer of one call. answer: the text of the result, null when the call gave none; error then says why.
// model: the model that answered. usage: the usage of the result as the model gave it. events: every event of a
// stream-json call, [] for a json call.
export type ModelReply = {
  answer: string | null; error: string | null; model: string; seconds: number; turns: number;
  tools: ToolCall[]; tokens: Tokens; usage: Record<string, unknown> | null; events: unknown[];
};

// run waits for the call without blocking. runSync blocks: the proposal makes its calls one after the other.
// systemApart: the runner sends request.system as the system text, so the prompt leaves it out (provider.ts).
export type ModelRunner = {
  name: string;
  systemApart?: boolean;
  run: (request: ModelRequest) => Promise<ModelReply>;
  runSync: (request: ModelRequest) => ModelReply;
};

// The runner of GCONTEXT_MODEL_PROVIDER, with the record of GCONTEXT_RECORD around it.
import {AsyncLocalStorage} from "node:async_hooks";
const scoped=new AsyncLocalStorage<ModelRunner>();
export const withRunner=<T>(runner:ModelRunner,work:()=>T)=>scoped.run(runner,work);
export function modelRunner(): ModelRunner {
  const selected=scoped.getStore();if(selected)return observedRunner(selected);
  const name = process.env.GCONTEXT_MODEL_PROVIDER || "claude";
  let runner: ModelRunner;
  if (name === "claude") runner = claudeRunner;
  else if (name === "replay") {
    const answers = process.env.GCONTEXT_ANSWERS;
    if (!answers) throw new Error("GCONTEXT_MODEL_PROVIDER=replay needs GCONTEXT_ANSWERS, the folder of the recorded answers.");
    runner = replayRunner(resolve(answers));
  } else if (name === "stub") {
    // A test aid of tests/e2e only (stub.ts): no model call.
    const keys = process.env.GCONTEXT_STUB_KEYS;
    runner = stubRunner(process.env.GCONTEXT_STUB && resolve(process.env.GCONTEXT_STUB), keys && resolve(keys));
  } else if (name === "anthropic") runner = anthropicRunner;
  else if (name === "openrouter") runner = openrouterRunner;
  else throw new Error(`GCONTEXT_MODEL_PROVIDER is "${name}". Set it to claude (the default), replay, anthropic, or openrouter.`);
  const record = process.env.GCONTEXT_RECORD;
  return observedRunner(record ? recording(runner, resolve(record)) : runner);
}

// The tools that the agent of a gateway call may use. An empty list gives a call with no tools.
export const READ = ["Read", "Grep", "Glob"];
export const EDIT = ["Read", "Grep", "Glob", "Edit", "Write"];

const requestOf = (prompt: string, cwd: string, defaultModel: string, options: CallOptions): ModelRequest => ({
  label: options.label ?? "call", prompt, cwd, model: options.model ?? defaultModel, tools: options.tools ?? EDIT, format: "stream-json",
  ...(options.effort ? { effort: options.effort } : {}),
});

// The Call of one reply: the answer, or "no answer (<why>)" when the call gave none.
function toCall(request: ModelRequest, reply: ModelReply): Call {
  return {
    label: request.label,
    model: request.model,
    prompt: request.prompt,
    answer: reply.answer ?? `no answer (${(reply.error ?? "see calls.json").trim().slice(0, 300)})`,
    seconds: reply.seconds,
    turns: reply.turns,
    tools: reply.tools,
    files_read: [...new Set(reply.tools.filter((tool) => tool.tool === "Read").map((tool) => tool.target))],
    tokens: reply.tokens,
    events: reply.events,
  };
}

// One call of the gateway in cwd, a copy of the handbook. It blocks until the answer comes.
export function call(prompt: string, cwd: string, defaultModel: string, options: CallOptions = {}): Call {
  const request = requestOf(prompt, cwd, defaultModel, options);
  return toCall(request, modelRunner().runSync(request));
}

// The same call, without waiting: several calls can run at the same time, for example in the build of the fact index.
export async function callAsync(prompt: string, cwd: string, defaultModel: string, options: CallOptions = {}): Promise<Call> {
  const request = requestOf(prompt, cwd, defaultModel, options);
  return toCall(request, await modelRunner().run(request));
}
