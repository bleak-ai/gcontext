// The anthropic runner: one call to the Anthropic Messages API with the official SDK and the key ANTHROPIC_API_KEY
// (api.ts). It is an option next to claude -p: nothing uses it unless GCONTEXT_MODEL_PROVIDER=anthropic.
// The system text of the request goes as the system, the prompt as the one user message. A json call with an object
// schema forces the answer to the schema (output_config.format). The effort of a call goes as output_config.effort.
// The call streams and takes the final message: a prompt can hold a whole handbook, and a stream has no HTTP timeout.
// The SDK loads at the first call, so a run with the claude runner never loads it.
import type Anthropic from "@anthropic-ai/sdk";
import { apiRunner, baseUrl, checked, failed, maxTokens, modelId, objectSchema } from "./api.js";
import type { ModelReply, ModelRequest } from "./runner.js";
import type { Tokens } from "./types.js";

const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
type Effort = (typeof EFFORTS)[number];

const tokensOf = (usage: Anthropic.Usage): Tokens => ({
  input: usage.input_tokens ?? 0,
  cache_write: usage.cache_creation_input_tokens ?? 0,
  cache_read: usage.cache_read_input_tokens ?? 0,
  output: usage.output_tokens ?? 0,
  thinking: usage.output_tokens_details?.thinking_tokens ?? 0,
});

// The forced format: the schema in the strict form of the SDK (jsonSchemaOutputFormat). A schema that the SDK cannot
// make strict is not forced; the prompt still holds it.
async function formatOf(request: ModelRequest): Promise<Anthropic.JSONOutputFormat | null> {
  const schema = objectSchema(request);
  if (!schema) return null;
  const { jsonSchemaOutputFormat } = await import("@anthropic-ai/sdk/helpers/json-schema");
  try {
    const { type, schema: strict } = jsonSchemaOutputFormat(schema as { type: "object" });
    return { type, schema: strict };
  } catch { return null; }
}

export async function anthropicCall(request: ModelRequest): Promise<ModelReply> {
  const key = checked("anthropic", request);
  const model = modelId("anthropic", request.model);
  const started = Date.now();
  const seconds = () => (Date.now() - started) / 1000;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const format = await formatOf(request);
  const effort = EFFORTS.includes(request.effort as Effort) ? (request.effort as Effort) : undefined;
  // Only the key of ANTHROPIC_API_KEY: authToken null keeps out an ANTHROPIC_AUTH_TOKEN of the environment.
  const client = new Anthropic({ apiKey: key, authToken: null, ...(baseUrl("anthropic") && { baseURL: baseUrl("anthropic") }) });
  try {
    const message = await client.messages.stream({
      model, max_tokens: maxTokens(),
      ...(request.system && { system: request.system }),
      messages: [{ role: "user", content: request.prompt }],
      ...((format || effort) && { output_config: { ...(effort && { effort }), ...(format && { format }) } }),
    }).finalMessage();
    const usage = message.usage as unknown as Record<string, unknown>;
    const tokens = tokensOf(message.usage);
    if (message.stop_reason === "refusal") return failed(message.model, seconds(), `anthropic: the model refused the call (${message.stop_details?.category ?? "no category"})`, usage, tokens);
    if (message.stop_reason === "max_tokens") return failed(message.model, seconds(), `anthropic: the answer stopped at max_tokens (${maxTokens()})`, usage, tokens);
    const answer = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
    return { answer, error: null, model: message.model, seconds: seconds(), turns: 1, tools: [], tokens, usage, events: [] };
  } catch (error) {
    if (error instanceof Anthropic.APIConnectionError) return failed(model, seconds(), `anthropic: no connection: ${error.message}`);
    if (error instanceof Anthropic.APIError) return failed(model, seconds(), `anthropic: HTTP ${error.status ?? "error"}: ${error.message}`);
    return failed(model, seconds(), `anthropic: ${(error as Error).message}`);
  }
}

export const anthropicRunner = apiRunner("anthropic", anthropicCall);
