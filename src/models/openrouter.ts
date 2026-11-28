// The openrouter runner: one call to the chat completions API of OpenRouter with fetch and the key OPENROUTER_API_KEY
// (api.ts). It is an option next to claude -p: nothing uses it unless GCONTEXT_MODEL_PROVIDER=openrouter.
// The system text of the request goes as the system message, the prompt as the user message. A json call with an object
// schema forces the answer to the schema (response_format json_schema, strict). The effort of a call goes as
// reasoning.effort. The call streams: a prompt can hold a whole handbook, and fetch stops when the headers of a reply
// take more than 5 minutes.
import { apiRunner, baseUrl, checked, failed, maxTokens, modelId, objectSchema } from "./api.js";
import type { ModelReply, ModelRequest } from "./runner.js";
import type { Tokens } from "./types.js";

const BASE = "https://openrouter.ai/api/v1";

// The usage of OpenRouter counts the cached tokens inside prompt_tokens; the tokens of gcontext count them apart.
function tokensOf(usage: Record<string, any>): Tokens {
  const cacheRead = usage.prompt_tokens_details?.cached_tokens ?? 0;
  const cacheWrite = usage.prompt_tokens_details?.cache_write_tokens ?? 0;
  return {
    input: Math.max(0, (usage.prompt_tokens ?? 0) - cacheRead - cacheWrite),
    cache_write: cacheWrite,
    cache_read: cacheRead,
    output: usage.completion_tokens ?? 0,
    thinking: usage.completion_tokens_details?.reasoning_tokens ?? 0,
  };
}

// The lines of a server-sent event stream: each "data:" line is one JSON chunk; a line that starts with ":" is a comment.
async function* chunks(body: ReadableStream<Uint8Array>): AsyncGenerator<Record<string, any>> {
  const decoder = new TextDecoder();
  const reader = body.getReader();
  let rest = "";
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    rest += decoder.decode(part.value, { stream: true });
    const lines = rest.split("\n");
    rest = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (!data || data === "[DONE]") continue;
      try { yield JSON.parse(data); } catch { /* A broken line is not a chunk. */ }
    }
  }
}

export async function openrouterCall(request: ModelRequest): Promise<ModelReply> {
  const key = checked("openrouter", request);
  const model = modelId("openrouter", request.model);
  const started = Date.now();
  const seconds = () => (Date.now() - started) / 1000;
  const schema = objectSchema(request);
  const body = {
    model, max_tokens: maxTokens(), stream: true,
    messages: [...(request.system ? [{ role: "system", content: request.system }] : []), { role: "user", content: request.prompt }],
    ...(schema && { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: strict(schema) } } }),
    ...(request.effort && { reasoning: { effort: request.effort } }),
  };
  try {
    const response = await fetch(`${baseUrl("openrouter") ?? BASE}/chat/completions`, {
      method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    if (!response.ok || !response.body) return failed(model, seconds(), `openrouter: HTTP ${response.status}: ${(await response.text()).trim().slice(0, 300)}`);
    let text = "", finish: string | null = null, answered = model, usage: Record<string, any> | null = null, error: string | null = null;
    for await (const chunk of chunks(response.body)) {
      if (chunk.error) error = `openrouter: ${chunk.error.message ?? JSON.stringify(chunk.error)}`;
      if (typeof chunk.model === "string") answered = chunk.model;
      if (chunk.usage) usage = chunk.usage;
      const choice = chunk.choices?.[0];
      if (typeof choice?.delta?.content === "string") text += choice.delta.content;
      if (choice?.finish_reason) finish = choice.finish_reason;
    }
    const tokens = tokensOf(usage ?? {});
    if (error || finish === "error") return failed(answered, seconds(), error ?? "openrouter: the stream ended with an error", usage, tokens);
    if (finish === "length") return failed(answered, seconds(), `openrouter: the answer stopped at max_tokens (${maxTokens()})`, usage, tokens);
    return { answer: text, error: null, model: answered, seconds: seconds(), turns: 1, tools: [], tokens, usage, events: [] };
  } catch (error) {
    return failed(model, seconds(), `openrouter: ${(error as Error).message}`);
  }
}

// A strict schema of OpenRouter: every object closes, as the Anthropic SDK does it for the anthropic runner.
function strict(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(strict);
  if (!schema || typeof schema !== "object") return schema;
  const value = Object.fromEntries(Object.entries(schema).map(([key, inner]) => [key, strict(inner)]));
  return value.type === "object" ? { ...value, additionalProperties: false } : value;
}

export const openrouterRunner = apiRunner("openrouter", openrouterCall);
