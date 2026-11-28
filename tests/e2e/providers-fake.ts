// The fake APIs of the provider proof (providers.ts): the Anthropic Messages API and the OpenRouter chat completions API
// on two free ports of 127.0.0.1. It runs in its own process: runSync blocks the process of the proof while its child
// makes the request, so a server in that process could not answer.
// The state is in files of the folder of the first argument, so the proof reads it while it waits on nothing:
//   <api>-seen.jsonl   one line for each request: the path, the headers, and the body.
//   <api>-plans.json   the next answers, first one first; with none, a good answer.
// The first line on standard output gives the two base URLs.
import { createServer, type ServerResponse } from "node:http";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Api = "anthropic" | "openrouter";
export type Plan = { kind: "answer"; text?: string; stop?: string } | { kind: "error"; status: number };
export const ANSWER = '{"verdict":"ok","items":["a","b"]}';

const sse = (response: ServerResponse, events: string[]) => {
  response.writeHead(200, { "content-type": "text/event-stream" });
  for (const event of events) response.write(event);
  response.end();
};

// The Anthropic Messages stream: message_start, one text block in two deltas, message_delta with the final usage.
function anthropicAnswer(model: string, text: string, stop: string, response: ServerResponse) {
  const event = (type: string, data: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const half = Math.floor(text.length / 2);
  sse(response, [
    event("message_start", { message: {
      id: "msg_fake", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null,
      usage: { input_tokens: 120, cache_creation_input_tokens: 30, cache_read_input_tokens: 40, output_tokens: 1 },
    } }),
    event("content_block_start", { index: 0, content_block: { type: "text", text: "" } }),
    event("content_block_delta", { index: 0, delta: { type: "text_delta", text: text.slice(0, half) } }),
    event("content_block_delta", { index: 0, delta: { type: "text_delta", text: text.slice(half) } }),
    event("content_block_stop", { index: 0 }),
    event("message_delta", { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 50, output_tokens_details: { thinking_tokens: 20 } } }),
    event("message_stop", {}),
  ]);
}

// The OpenRouter chat completions stream: a comment line, two content chunks, and the last chunk with the usage.
function openrouterAnswer(model: string, text: string, finish: string, response: ServerResponse) {
  const chunk = (data: object) => `data: ${JSON.stringify({ id: "gen-fake", object: "chat.completion.chunk", model, ...data })}\n\n`;
  const half = Math.floor(text.length / 2);
  sse(response, [
    ": OPENROUTER PROCESSING\n\n",
    chunk({ choices: [{ index: 0, delta: { role: "assistant", content: text.slice(0, half) }, finish_reason: null }] }),
    chunk({ choices: [{ index: 0, delta: { content: text.slice(half) }, finish_reason: finish }] }),
    chunk({ choices: [], usage: { prompt_tokens: 190, completion_tokens: 50, total_tokens: 240, prompt_tokens_details: { cached_tokens: 40, cache_write_tokens: 30 }, completion_tokens_details: { reasoning_tokens: 20 } } }),
    "data: [DONE]\n\n",
  ]);
}

// An error. The Anthropic one says x-should-retry false, so the SDK makes no retry and the count of requests is fixed.
function error(api: Api, status: number, response: ServerResponse) {
  response.writeHead(status, { "content-type": "application/json", ...(api === "anthropic" && { "x-should-retry": "false" }) });
  response.end(JSON.stringify(api === "anthropic" ? { type: "error", error: { type: "api_error", message: "fake server failure" } } : { error: { code: status, message: "fake server failure" } }));
}

function serve(folder: string, api: Api) {
  const server = createServer((request, response) => {
    let text = "";
    request.on("data", (chunk) => (text += chunk));
    request.on("end", () => {
      const body = text ? JSON.parse(text) : null;
      appendFileSync(join(folder, `${api}-seen.jsonl`), `${JSON.stringify({ path: request.url, headers: request.headers, body })}\n`);
      const file = join(folder, `${api}-plans.json`);
      const plans: Plan[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
      const plan = plans.shift() ?? { kind: "answer" };
      writeFileSync(file, JSON.stringify(plans));
      if (plan.kind === "error") return error(api, plan.status, response);
      (api === "anthropic" ? anthropicAnswer : openrouterAnswer)(body?.model, plan.text ?? ANSWER, plan.stop ?? (api === "anthropic" ? "end_turn" : "stop"), response);
    });
  });
  return new Promise<string>((done) => server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(server.address() as { port: number }).port}`)));
}

if (process.argv[2]) {
  const folder = process.argv[2];
  const urls = { anthropic: await serve(folder, "anthropic"), openrouter: await serve(folder, "openrouter") };
  process.stdout.write(`${JSON.stringify(urls)}\n`);
}
