// The proof of the provider layer (C4): the runners anthropic and
// openrouter next to claude, replay, and stub. No model call and no real network call: a local fake server stands for
// each API, and GCONTEXT_ANTHROPIC_BASE_URL and GCONTEXT_OPENROUTER_BASE_URL point the runners at it.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. The system text does not go as the system text of the request, or the user prompt is not the user message.
//  2. A settings model name (sonnet, opus, haiku) does not map to the model ID of the provider, a full ID does not pass
//     through, or GCONTEXT_MODEL_ID does not replace the ID.
//  3. A json call with a schema does not force the format (Anthropic output_config.format, OpenRouter response_format).
//  4. The key header is missing or wrong (Authorization: Bearer for both: the Anthropic SDK 1.8.0 sends it so), or the
//     key shows in a reply or a record.
//  5. A request carries tools, or a request with tools reaches the server.
//  6. No key: the call goes out anyway, or the message does not name the env value.
//  7. The reply has no answer, wrong tokens, no raw usage, or a field of ModelReply is missing.
//  8. An HTTP error gives an answer, or no error text.
//  9. runSync (one child process) gives a reply different from run.
// 10. GCONTEXT_MODEL_PROVIDER does not pick the runner, an unknown name gives no clear message, or the default is not
//     claude.
// 11. The JSON call path of the extraction (selectProvider, provider.ts) breaks with an API runner: no parsed data, the
//     system text twice, or no call span in the timings.
//
//   npm run e2e:providers   writes tests/e2e/artifacts/providers.md. Exit 0 only when every check passes.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { modelRunner, type ModelReply, type ModelRequest } from "../../src/models/runner.js";
import { selectProvider } from "../../src/models/provider.js";
import { withModelRecords } from "../../src/models/records.js";
import { step, timedCapture, TIMINGS_FILE, type Timings } from "../../src/gateway/timings.js";
import { ANSWER, type Api, type Plan } from "./providers-fake.js";

const ANTHROPIC_KEY = "sk-ant-fake-proof-key";
const OPENROUTER_KEY = "sk-or-fake-proof-key";
process.env.GCONTEXT_DATA_DIR = mkdtempSync(join(tmpdir(), "gcontext-providers-"));
for (const name of ["GCONTEXT_MODEL_ID", "GCONTEXT_MAX_TOKENS", "GCONTEXT_RECORD", "ANTHROPIC_BASE_URL", "ANTHROPIC_AUTH_TOKEN"]) delete process.env[name];

// The fake APIs run in their own process (providers-fake.ts). Their state is in files of this folder.
const fakeState = mkdtempSync(join(tmpdir(), "gcontext-providers-fake-"));
const fake = spawn(process.execPath, ["--import", import.meta.resolve("tsx"), new URL("./providers-fake.ts", import.meta.url).pathname, fakeState], { stdio: ["ignore", "pipe", "inherit"] });
const urls = JSON.parse(await new Promise<string>((done) => createInterface({ input: fake.stdout! }).once("line", done))) as Record<Api, string>;
process.env.GCONTEXT_ANTHROPIC_BASE_URL = urls.anthropic;
process.env.GCONTEXT_OPENROUTER_BASE_URL = urls.openrouter;
type Seen = { path: string; headers: Record<string, string | undefined>; body: any };
const fakeApi = (api: Api) => {
  const seenFile = join(fakeState, `${api}-seen.jsonl`);
  return {
    get seen(): Seen[] { return existsSync(seenFile) ? readFileSync(seenFile, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line)) : []; },
    clear: () => writeFileSync(seenFile, ""),
    plan: (...plans: Plan[]) => writeFileSync(join(fakeState, `${api}-plans.json`), JSON.stringify(plans)),
  };
};
const anthropic = fakeApi("anthropic");
const openrouter = fakeApi("openrouter");

const checks: { name: string; ok: boolean }[] = [];
const check = (name: string, ok: boolean) => { checks.push({ name, ok }); if (!ok) process.exitCode = 1; };
const SCHEMA = {
  $schema: "http://json-schema.org/draft-07/schema#", type: "object",
  properties: { verdict: { type: "string", minLength: 1 }, items: { type: "array", items: { type: "string" } } },
  required: ["verdict", "items"],
};
const request = (extra: Partial<ModelRequest> = {}): ModelRequest => ({
  label: "proof call", prompt: "The user prompt of the proof.", cwd: tmpdir(), model: "sonnet", tools: [], format: "json",
  system: "The system text of the proof.", schema: SCHEMA, ...extra,
});
const using = (provider: string, env: Record<string, string | undefined> = {}) => {
  process.env.GCONTEXT_MODEL_PROVIDER = provider;
  for (const [name, value] of Object.entries(env)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  return modelRunner();
};
const refusal = async (run: () => unknown) => { try { await run(); return ""; } catch (error) { return (error as Error).message; } };
const sameReply = (a: ModelReply, b: ModelReply) => JSON.stringify({ ...a, seconds: 0 }) === JSON.stringify({ ...b, seconds: 0 });
const replyFields = (reply: ModelReply) => ["answer", "error", "model", "seconds", "turns", "tools", "tokens", "usage", "events"].every((key) => key in reply)
  && reply.turns === 1 && Array.isArray(reply.tools) && !reply.tools.length && Array.isArray(reply.events) && !reply.events.length;
const TOKENS = JSON.stringify({ input: 120, cache_write: 30, cache_read: 40, output: 50, thinking: 20 });

try {
  process.env.ANTHROPIC_API_KEY = ANTHROPIC_KEY;
  process.env.OPENROUTER_API_KEY = OPENROUTER_KEY;

  // 10. The default and an unknown name.
  delete process.env.GCONTEXT_MODEL_PROVIDER;
  check("With no GCONTEXT_MODEL_PROVIDER the runner is claude", modelRunner().name === "claude");
  const unknown = await refusal(() => using("nonsense"));
  check("An unknown provider gives a message that names every runner", ["claude", "replay", "anthropic", "openrouter"].every((name) => unknown.includes(name)));

  // Anthropic: run and runSync.
  const runner = using("anthropic");
  check("GCONTEXT_MODEL_PROVIDER=anthropic picks the anthropic runner", runner.name === "anthropic");
  const asyncReply = await runner.run(request());
  const syncReply = runner.runSync(request());
  for (const [mode, seen, reply] of [["run", anthropic.seen[0], asyncReply], ["runSync", anthropic.seen[1], syncReply]] as const) {
    const body = seen?.body ?? {};
    check(`anthropic ${mode}: POST /v1/messages as a stream`, seen?.path === "/v1/messages" && body.stream === true);
    check(`anthropic ${mode}: the system text is the system of the request`, body.system === "The system text of the proof.");
    check(`anthropic ${mode}: the prompt is the one user message`, JSON.stringify(body.messages) === JSON.stringify([{ role: "user", content: "The user prompt of the proof." }]));
    check(`anthropic ${mode}: sonnet maps to claude-sonnet-5-5`, body.model === "claude-sonnet-5-5");
    check(`anthropic ${mode}: max_tokens is 64000`, body.max_tokens === 64000);
    const format = body.output_config?.format;
    check(`anthropic ${mode}: the schema is forced as output_config.format json_schema, strict (additionalProperties false, no $schema, no minLength)`,
      format?.type === "json_schema" && format.schema?.additionalProperties === false && JSON.stringify(format.schema.required) === '["verdict","items"]'
      && !("$schema" in format.schema) && !("minLength" in format.schema.properties.verdict));
    // The SDK 1.8.0 (API version 2026-10-21) sends the key as Authorization: Bearer, not as x-api-key.
    check(`anthropic ${mode}: the key goes as Authorization: Bearer, as the SDK sends it, and the request names the API version`, seen?.headers.authorization === `Bearer ${ANTHROPIC_KEY}` && !seen?.headers["x-api-key"] && !!seen?.headers["anthropic-version"]);
    check(`anthropic ${mode}: the request has no tools`, !("tools" in body));
    check(`anthropic ${mode}: the reply gives the answer, the model, and the tokens`, reply.answer === ANSWER && reply.error === null && reply.model === "claude-sonnet-5-5" && JSON.stringify(reply.tokens) === TOKENS);
    check(`anthropic ${mode}: the reply has every field, turns 1, the raw usage`, replyFields(reply) && (reply.usage as any)?.output_tokens === 50);
  }
  check("anthropic: run and runSync give the same reply", sameReply(asyncReply, syncReply));

  // Effort, a full model ID, GCONTEXT_MODEL_ID, a call with no schema.
  anthropic.clear();
  await runner.run(request({ model: "opus", effort: "high", schema: undefined, system: undefined }));
  check("anthropic: opus maps to claude-opus-5-5, effort goes as output_config.effort, no schema gives no format", anthropic.seen[0]?.body.model === "claude-opus-5-5"
    && JSON.stringify(anthropic.seen[0]?.body.output_config) === '{"effort":"high"}' && !("system" in anthropic.seen[0]!.body));
  await runner.run(request({ model: "claude-haiku-4-5" }));
  check("anthropic: a full model ID passes through", anthropic.seen[1]?.body.model === "claude-haiku-4-5");
  process.env.GCONTEXT_MODEL_ID = "claude-fable-5-2";
  process.env.GCONTEXT_MAX_TOKENS = "16000";
  runner.runSync(request({ model: "haiku" }));
  check("anthropic: GCONTEXT_MODEL_ID replaces the ID and GCONTEXT_MAX_TOKENS sets max_tokens, also in runSync", anthropic.seen[2]?.body.model === "claude-fable-5-2" && anthropic.seen[2]?.body.max_tokens === 16000);
  delete process.env.GCONTEXT_MODEL_ID;
  delete process.env.GCONTEXT_MAX_TOKENS;

  // Refusals before any request.
  anthropic.clear();
  const tools = await refusal(() => runner.run(request({ tools: ["Read"] })));
  const toolsSync = await refusal(() => runner.runSync(request({ tools: ["Read"], format: "stream-json" })));
  check("anthropic: a request with tools is refused in run and runSync, no request reaches the server", tools.includes("tools") && toolsSync.includes("tools") && !anthropic.seen.length);
  delete process.env.ANTHROPIC_API_KEY;
  const noKey = await refusal(() => runner.run(request()));
  const noKeySync = await refusal(() => runner.runSync(request()));
  check("anthropic: no key is refused with a message that names ANTHROPIC_API_KEY, no request reaches the server", noKey.includes("ANTHROPIC_API_KEY") && noKeySync.includes("ANTHROPIC_API_KEY") && !anthropic.seen.length);
  process.env.ANTHROPIC_API_KEY = ANTHROPIC_KEY;

  // HTTP errors and stops.
  anthropic.plan({ kind: "error", status: 500 }, { kind: "error", status: 500 });
  const failed = await runner.run(request());
  const failedSync = runner.runSync(request());
  check("anthropic: an HTTP 500 gives answer null and the error text, in run and runSync", [failed, failedSync].every((reply) => reply.answer === null && /500/.test(reply.error ?? "") && /fake server failure/.test(reply.error ?? "") && replyFields(reply)));
  anthropic.plan({ kind: "answer", text: "cut", stop: "max_tokens" }, { kind: "answer", text: "", stop: "refusal" });
  const cut = await runner.run(request());
  const refused = await runner.run(request());
  check("anthropic: a max_tokens stop and a refusal give answer null with the reason", cut.answer === null && /max_tokens/.test(cut.error ?? "") && refused.answer === null && /refus/.test(refused.error ?? ""));

  // OpenRouter: run and runSync.
  const router = using("openrouter");
  check("GCONTEXT_MODEL_PROVIDER=openrouter picks the openrouter runner", router.name === "openrouter");
  const routerAsync = await router.run(request());
  const routerSync = router.runSync(request());
  for (const [mode, seen, reply] of [["run", openrouter.seen[0], routerAsync], ["runSync", openrouter.seen[1], routerSync]] as const) {
    const body = seen?.body ?? {};
    check(`openrouter ${mode}: POST /chat/completions as a stream`, seen?.path === "/chat/completions" && body.stream === true);
    check(`openrouter ${mode}: the system text is the system message, the prompt the user message`, JSON.stringify(body.messages) === JSON.stringify([
      { role: "system", content: "The system text of the proof." }, { role: "user", content: "The user prompt of the proof." }]));
    check(`openrouter ${mode}: sonnet maps to anthropic/claude-sonnet-5.5`, body.model === "anthropic/claude-sonnet-5.5");
    check(`openrouter ${mode}: the schema is forced as response_format json_schema, strict`, body.response_format?.type === "json_schema" && body.response_format.json_schema?.strict === true
      && body.response_format.json_schema.schema?.additionalProperties === false && !("$schema" in body.response_format.json_schema.schema));
    check(`openrouter ${mode}: the key goes as Authorization: Bearer`, seen?.headers.authorization === `Bearer ${OPENROUTER_KEY}`);
    check(`openrouter ${mode}: the request has no tools`, !("tools" in body));
    check(`openrouter ${mode}: the reply gives the answer, the model, and the tokens`, reply.answer === ANSWER && reply.error === null && reply.model === "anthropic/claude-sonnet-5.5" && JSON.stringify(reply.tokens) === TOKENS);
    check(`openrouter ${mode}: the reply has every field, turns 1, the raw usage`, replyFields(reply) && (reply.usage as any)?.prompt_tokens === 190);
  }
  check("openrouter: run and runSync give the same reply", sameReply(routerAsync, routerSync));
  openrouter.clear();
  await router.run(request({ model: "anthropic/claude-opus-5", schema: undefined, system: undefined }));
  check("openrouter: a full model ID passes through, no schema gives no response_format, no system gives no system message", openrouter.seen[0]?.body.model === "anthropic/claude-opus-5"
    && !("response_format" in openrouter.seen[0]!.body) && openrouter.seen[0]?.body.messages.length === 1);
  process.env.GCONTEXT_MODEL_ID = "openai/gpt-fake";
  router.runSync(request());
  check("openrouter: GCONTEXT_MODEL_ID replaces the ID", openrouter.seen[1]?.body.model === "openai/gpt-fake");
  delete process.env.GCONTEXT_MODEL_ID;
  openrouter.clear();
  const routerTools = await refusal(() => router.run(request({ tools: ["Edit"] })));
  delete process.env.OPENROUTER_API_KEY;
  const routerNoKey = await refusal(() => router.runSync(request()));
  check("openrouter: tools and no key are refused, the message names OPENROUTER_API_KEY, no request reaches the server", routerTools.includes("tools") && routerNoKey.includes("OPENROUTER_API_KEY") && !openrouter.seen.length);
  process.env.OPENROUTER_API_KEY = OPENROUTER_KEY;
  openrouter.plan({ kind: "error", status: 500 }, { kind: "error", status: 500 }, { kind: "answer", text: "cut", stop: "length" });
  const routerFailed = [await router.run(request()), router.runSync(request())];
  check("openrouter: an HTTP 500 gives answer null and the error text, in run and runSync", routerFailed.every((reply) => reply.answer === null && /500/.test(reply.error ?? "") && /fake server failure/.test(reply.error ?? "") && replyFields(reply)));
  const routerCut = await router.run(request());
  check("openrouter: a length stop gives answer null with the reason", routerCut.answer === null && /max_tokens|length/.test(routerCut.error ?? ""));

  // 11. The JSON call path of the extraction through selectProvider, with the records and the timings around it.
  using("anthropic");
  anthropic.clear();
  const records: any[] = [];
  const folder = mkdtempSync(join(tmpdir(), "gcontext-providers-records-"));
  const captureDir = mkdtempSync(join(tmpdir(), "gcontext-providers-capture-"));
  let result: { data?: unknown; provider?: string; model?: string } = {};
  await timedCapture("capture", {}, () => withModelRecords({ folder, records }, async () => {
    result = await step("extract call", () => selectProvider("extract", "sonnet").generate({
      system: "The system text of the extraction.", prompt: "The request of the extraction.", response_format: { type: "json_schema", schema: SCHEMA }, metadata: { step: "extract" },
    })) as typeof result;
    return { dir: captureDir };
  }));
  const spans = (JSON.parse(readFileSync(join(captureDir, TIMINGS_FILE), "utf8")) as Timings).spans;
  const span = spans.find((one) => one.kind === "call");
  check("The timings of a capture get one call span with the provider, the model, and the tokens", spans.length === 3 && span?.parent === "extract call" && span.status === "ok"
    && span.attributes.provider === "anthropic" && span.attributes.model === "claude-sonnet-5-5" && span.attributes.input_tokens === 120 && span.attributes.cache_write_tokens === 30
    && span.attributes.cache_read_tokens === 40 && span.attributes.output_tokens === 50 && span.attributes.thinking_tokens === 20);
  const body = anthropic.seen[0]?.body ?? {};
  check("selectProvider with anthropic: the extraction gets the parsed data, the provider, and the model", JSON.stringify(result.data) === ANSWER && result.provider === "anthropic" && result.model === "claude-sonnet-5-5");
  check("selectProvider with anthropic: the system text goes once, as the system, not in the user prompt", body.system === "The system text of the extraction." && !String(body.messages?.[0]?.content).includes("The system text of the extraction."));
  check("selectProvider with anthropic: the schema is forced and the prompt still holds it", body.output_config?.format?.type === "json_schema" && String(body.messages?.[0]?.content).includes('"verdict"'));
  const saved = readdirSync(folder).map((file) => readFileSync(join(folder, file), "utf8")).join("\n");
  check("The record of the call is done with the reply, and no record holds a key", records.length === 1 && records[0].state === "done" && records[0].reply?.answer === ANSWER
    && !saved.includes(ANTHROPIC_KEY) && !saved.includes(OPENROUTER_KEY));
} catch (error) {
  check(`no unexpected error (${(error as Error).stack ?? String(error)})`, false);
} finally {
  fake.kill();
  const lines = [
    "# Provider layer proof", "",
    "Run: `npm run e2e:providers`. A local fake server stands for the Anthropic Messages API and for the OpenRouter chat completions API. No model call, no real network call.", "",
    ...checks.map(({ name, ok }) => `- ${ok ? "PASS" : "FAIL"}: ${name}.`), "",
    `${checks.filter(({ ok }) => ok).length} of ${checks.length} checks pass.`, "",
  ];
  writeFileSync("tests/e2e/artifacts/providers.md", lines.join("\n"));
  process.stdout.write(lines.join("\n"), () => process.exit(process.exitCode ?? 0));
}
