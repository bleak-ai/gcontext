// What the two API runners share (anthropic.ts, openrouter.ts): the key check, the refusal of tools, the model ID, the
// max_tokens, and runSync. An API runner answers a call with one HTTP request, never with tools: no gateway call that
// goes to an API uses tools today.
// runSync runs one child process (api-child.ts) that makes the request, the same way that claude.ts runs claude -p, so
// the gateway code stays sync. The request goes as JSON on standard input, the reply comes back as JSON on standard
// output. The key stays in the environment of the process: it is never in a request, a reply, or a record.
import { spawnSync } from "node:child_process";
import { nodeArgs } from "../built.js";
import type { ModelReply, ModelRequest, ModelRunner } from "./runner.js";
import type { Tokens } from "./types.js";

export type ApiProvider = "anthropic" | "openrouter";

// A call that an API runner refuses before any request: no key, or tools. It throws, in run and in runSync.
export class ApiRefusal extends Error {
  constructor(message: string) { super(message); this.name = "ApiRefusal"; }
}

const KEYS: Record<ApiProvider, string> = { anthropic: "ANTHROPIC_API_KEY", openrouter: "OPENROUTER_API_KEY" };

// The model names of settings.json and the model ID of each provider. Any other name is a full ID and passes through.
const MODELS: Record<ApiProvider, Record<string, string>> = {
  anthropic: { sonnet: "claude-sonnet-5-5", opus: "claude-opus-5-5", haiku: "claude-haiku-5-5" },
  openrouter: { sonnet: "anthropic/claude-sonnet-5.5", opus: "anthropic/claude-opus-5.5", haiku: "anthropic/claude-haiku-5.5" },
};

// GCONTEXT_MODEL_ID replaces the ID of every call.
export const modelId = (provider: ApiProvider, model: string) => process.env.GCONTEXT_MODEL_ID || MODELS[provider][model] || model;

// The highest answer length. A stream has no HTTP timeout, so it can be high. GCONTEXT_MAX_TOKENS sets another value.
export function maxTokens(): number {
  const value = Number(process.env.GCONTEXT_MAX_TOKENS);
  return Number.isInteger(value) && value > 0 ? value : 64000;
}

// The base URL of the API: GCONTEXT_ANTHROPIC_BASE_URL or GCONTEXT_OPENROUTER_BASE_URL, for a fake server in a proof.
export const baseUrl = (provider: ApiProvider) => process.env[`GCONTEXT_${provider.toUpperCase()}_BASE_URL`] || undefined;

// The key of the provider, or a refusal. Also a request with tools is refused.
export function checked(provider: ApiProvider, request: ModelRequest): string {
  if (request.tools.length) throw new ApiRefusal(`The ${provider} runner makes calls with no tools, and the call "${request.label}" asks for tools (${request.tools.join(", ")}). Use the claude runner for it.`);
  const key = process.env[KEYS[provider]];
  if (!key) throw new ApiRefusal(`GCONTEXT_MODEL_PROVIDER=${provider} needs the key in ${KEYS[provider]}. Set it in the environment of gcontext, from an env file outside the repository.`);
  return key;
}

// A reply with no answer: an HTTP error, a stop before the end, or a refusal of the model.
export const failed = (model: string, seconds: number, error: string, usage: Record<string, unknown> | null = null, tokens: Tokens = NO_TOKENS): ModelReply =>
  ({ answer: null, error, model, seconds, turns: 1, tools: [], tokens, usage, events: [] });
export const NO_TOKENS: Tokens = { input: 0, cache_write: 0, cache_read: 0, output: 0, thinking: 0 };

// The JSON schema of a json call as a strict schema: every object closes (additionalProperties false), and the keys of
// the draft (such as $schema) go. Only an object schema is forced; the prompt holds the schema in each case.
export function objectSchema(request: ModelRequest): Record<string, unknown> | null {
  const schema = request.format === "json" ? request.schema : undefined;
  if (!schema || typeof schema !== "object" || (schema as { type?: unknown }).type !== "object") return null;
  const { $schema: _draft, ...rest } = schema as Record<string, unknown>;
  return rest;
}

// The runner of one provider: run makes the request in this process, runSync in one child process.
export function apiRunner(provider: ApiProvider, call: (request: ModelRequest) => Promise<ModelReply>): ModelRunner {
  return {
    name: provider,
    systemApart: true,
    run: async (request) => { checked(provider, request); return call(request); },
    runSync(request) {
      checked(provider, request);
      const started = Date.now();
      const child = spawnSync(process.execPath, nodeArgs(new URL("./api-child.ts", import.meta.url), "api-child"), {
        input: JSON.stringify({ provider, request }), encoding: "utf8", maxBuffer: 64 * 1024 * 1024,
      });
      try {
        const out = JSON.parse(child.stdout) as { reply?: ModelReply; refused?: string };
        if (out.refused) throw new ApiRefusal(out.refused);
        if (out.reply) return out.reply;
      } catch (error) { if (error instanceof ApiRefusal) throw error; }
      const why = child.error?.message ?? (child.stderr.trim().slice(-300) || `exit ${child.status}`);
      return failed(modelId(provider, request.model), (Date.now() - started) / 1000, `${provider}: the child process gave no reply: ${why}`);
    },
  };
}
