import { tmpdir } from "node:os";
import type { ModelProvider } from "../gateway/contracts/connection.js";
import { promptFile } from "../gateway/prompt.js";
import { modelRunner } from "./runner.js";
import { retryNext } from "../gateway/timings.js";

// The calls that answer one JSON value: the extraction and the preanalysis. Each one goes to the model runner
// (runner.ts) as a json call with no tools, in a working folder outside any repository. With response_format (the
// extraction), the JSON schema goes into the prompt, and an answer that is not JSON gets one retry. The preanalysis
// sends no response_format: its prompt holds the schema, and it makes one call with no retry. The caller names the
// model: "model" of settings.json of the handbook (default sonnet), the same model as the build and the proposal.
// A runner with systemApart (an API runner) also gets the schema on the request, to force the answer to it, and it
// gets the system text only as the system of the request, not also in the prompt. claude -p keeps its form: the
// prompt holds both.

export type LlmGenerateInput = Parameters<ModelProvider["generate"]>[0];

export type LlmUsage = Record<string, unknown>;

// With response_format, data holds the parsed JSON object. The callers validate it.
export type LlmGenerateOutput = {
  data?: unknown;
  text: string;
  provider: string;
  model: string;
  usage?: LlmUsage;
};

export class LlmProviderError extends Error {
  constructor(message: string, readonly status = 503, readonly code?: string) {
    super(message);
    this.name = "LlmProviderError";
  }
}

// Removes one surrounding Markdown code fence, then parses the JSON.
export function parseJson(content: string): { ok: true; value: unknown } | { ok: false } {
  const trimmed = content.trim();
  const fenced = /^```[a-zA-Z0-9_-]*[ \t]*\r?\n([\s\S]*?)\r?\n?```$/.exec(trimmed);
  try {
    return { ok: true, value: JSON.parse(fenced?.[1] ?? trimmed) };
  } catch {
    return { ok: false };
  }
}

// The two prompt texts of a call with response_format: the line that gives the schema (json-schema.md), and the prompt of
// the retry after an answer that is not JSON (json-retry.md).
const JSON_SCHEMA = promptFile(new URL("./json-schema.md", import.meta.url));
const JSON_RETRY = promptFile(new URL("./json-retry.md", import.meta.url));

export type LlmProvider = ModelProvider;

// The provider over the runner of GCONTEXT_MODEL_PROVIDER. label: the name of a call whose input names no step, such
// as the preanalysis ("preanalyse"). The trace of a capture gives each call its step (the extraction: "extract").
// model: the model of the calls.
// metadata.mode names the runner in trace.json (extraction/trace.ts, providerName).
export function selectProvider(label = "call", model = "sonnet"): LlmProvider {
  const runner = modelRunner();
  const complete = async (prompt: string, name: string, system?: string, schema?: unknown) => {
    const reply = await runner.run({ label: name, prompt, cwd: tmpdir(), model, tools: [], format: "json", ...(system && { system }), ...(runner.systemApart && schema !== undefined && { schema }) });
    if (reply.answer === null) throw new LlmProviderError(reply.error ?? "claude -p failed: no answer", 502);
    return { content: reply.answer, model: reply.model, ...(reply.usage && { usage: reply.usage }) };
  };
  async function generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    const name = input.metadata?.step ?? label;
    const schema = (input.response_format as { schema?: unknown } | undefined)?.schema;
    const prompt = [
      !runner.systemApart && input.system,
      input.prompt,
      schema && JSON_SCHEMA({ schema: JSON.stringify(schema) }),
    ].filter(Boolean).join("\n\n");

    const first = await complete(prompt, name, input.system, schema);
    const usage = first.usage ? { usage: first.usage } : {};
    if (!input.response_format) return { text: first.content, provider: runner.name, model: first.model, ...usage };
    const parsed = parseJson(first.content);
    if (parsed.ok) return { data: parsed.value, text: first.content, provider: runner.name, model: first.model, ...usage };
    retryNext(`the answer was not JSON: ${first.content.trim().slice(0, 200)}`);
    const retry = await complete(JSON_RETRY({ prompt, answer: first.content }), name, runner.systemApart ? input.system : undefined, schema);
    const reparsed = parseJson(retry.content);
    if (!reparsed.ok) throw new LlmProviderError("The model answer was not valid JSON after one retry.", 502, "STRUCTURED_OUTPUT_INVALID");
    return { data: reparsed.value, text: retry.content, provider: runner.name, model: retry.model, usage: { first: first.usage, retry: retry.usage } };
  }
  return { metadata: { mode: runner.name }, health: async () => ({ ready: true, provider: runner.name, model }), generate };
}
