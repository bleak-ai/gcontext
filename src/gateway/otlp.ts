// The exporter of the spans of timings.ts to Phoenix: OTLP
// protobuf over HTTP to GCONTEXT_OTLP_URL, for example http://127.0.0.1:6006/v1/traces. timings.ts imports this module
// only when GCONTEXT_OTLP_URL is set. The attributes follow the OpenInference names, so Phoenix shows each model call
// with its model, tokens, prompt, and answer.
// One trace for each capture folder: the trace id is a hash of the folder path (traceId of timings.ts), so the Accept
// of a later action lands in the same trace. The span id is a hash of the folder path and the span number, so a second
// send of the same file (the backfill) gives the same ids.
// One Phoenix project for each handbook: the resource attribute openinference.project.name is the handbook name, else
// "gcontext". The top span of a capture and of a Preanalyse has the attribute agent when the session names its agent.
// Phoenix gets fewer spans than timings.json (phoenixSpans): a short local step with nothing to show stays only in the
// file. The live send and the backfill use the same rule.
// The server gives each capture the address of its trace when GCONTEXT_PHOENIX_URL is set, and the decision and the
// marks of a proposal go to the trace as annotations (phoenix.ts).
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { SpanKind, SpanStatusCode } from "@opentelemetry/api";
import { ProtobufTraceSerializer } from "@opentelemetry/otlp-transformer";
import { MimeType, OpenInferenceSpanKind, SEMRESATTRS_PROJECT_NAME, SemanticConventions as OI } from "@arizeai/openinference-semantic-conventions";
import { traceId as traceOf, traceKey, type Span, type Timings } from "./timings.js";

// input: the prompt, with the system text first. output: the answer text, or the error text of a call with no answer.
// json: a json call, so the answer is JSON.
export type SpanTexts = { input: string; output?: string; json: boolean };
// key: the text that gives the trace id. dir: the capture folder, for trace.json. written: the time of the file write,
// the end of a span that is still open. handbook: the name of the handbook, else the attribute of the top span.
export type TraceSend = { key: string; dir?: string; written: number; handbook?: unknown; spans: Span[]; texts: (span: Span) => SpanTexts | undefined };

type ReadableSpan = Parameters<typeof ProtobufTraceSerializer.serializeRequest>[0][number];
type Value = string | number | boolean | string[] | number[] | boolean[];

const hash = (text: string, bytes: number) => createHash("sha256").update(text).digest("hex").slice(0, bytes * 2);
const hrTime = (ms: number): [number, number] => [Math.floor(ms / 1000), (ms % 1000) * 1e6];
// The model provider of OpenInference: the company of the model, not the runner of gcontext.
// jev: the decision model of TypeSafe (models/jev.ts).
const PROVIDERS: Record<string, string> = { claude: "anthropic", anthropic: "anthropic", openrouter: "openrouter", jev: "typesafe" };
// The steps that find the facts of the handbook for a prompt.
const RETRIEVERS = new Set(["select facts", "group view"]);

// An attribute value as OTLP takes it: a string, a number, a boolean, or a list of one of them. Any other value is JSON.
function flat(value: unknown): Value | undefined {
  if (value === null || value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return value;
  if (Array.isArray(value) && value.length && ["string", "number", "boolean"].some((type) => value.every((item) => typeof item === type))) return value as Value;
  return JSON.stringify(value);
}
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);

// The session and the title of a capture folder, from its trace.json. A missing or broken file gives none.
function captureOf(dir: string | undefined): { session?: string; title?: string; capture?: string } {
  if (!dir) return {};
  const capture = `${basename(dirname(dir))}/${basename(dir)}`;
  try {
    const trace = JSON.parse(readFileSync(resolve(dir, "trace.json"), "utf8")) as { session?: unknown; title?: unknown };
    return { capture, ...(typeof trace.session === "string" && { session: trace.session }), ...(typeof trace.title === "string" && { title: trace.title }) };
  } catch { return { capture }; }
}

// The OpenInference attributes of one span, then its own attributes of timings.json.
function attributesOf(span: Span, texts: SpanTexts | undefined, capture: ReturnType<typeof captureOf>): Record<string, Value> {
  const own = Object.fromEntries(Object.entries(span.attributes).flatMap(([key, value]) => { const item = flat(value); return item === undefined ? [] : [[key, item]]; }));
  const attributes: Record<string, Value> = { ...own };
  if (span.kind === "call") {
    const a = span.attributes;
    const prompt = number(a.input_tokens) + number(a.cache_write_tokens) + number(a.cache_read_tokens);
    Object.assign(attributes, {
      [OI.OPENINFERENCE_SPAN_KIND]: OpenInferenceSpanKind.LLM,
      [OI.LLM_MODEL_NAME]: String(a.model ?? ""),
      [OI.LLM_PROVIDER]: PROVIDERS[String(a.provider)] ?? String(a.provider ?? ""),
      [OI.LLM_TOKEN_COUNT_PROMPT]: prompt,
      [OI.LLM_TOKEN_COUNT_COMPLETION]: number(a.output_tokens),
      [OI.LLM_TOKEN_COUNT_TOTAL]: prompt + number(a.output_tokens),
      [OI.LLM_TOKEN_COUNT_PROMPT_DETAILS_CACHE_READ]: number(a.cache_read_tokens),
      [OI.LLM_TOKEN_COUNT_PROMPT_DETAILS_CACHE_WRITE]: number(a.cache_write_tokens),
    });
    if (texts) {
      Object.assign(attributes, { [OI.INPUT_VALUE]: texts.input, [OI.INPUT_MIME_TYPE]: MimeType.TEXT });
      if (texts.output !== undefined) Object.assign(attributes, { [OI.OUTPUT_VALUE]: texts.output, [OI.OUTPUT_MIME_TYPE]: texts.json ? MimeType.JSON : MimeType.TEXT });
    }
  } else attributes[OI.OPENINFERENCE_SPAN_KIND] = RETRIEVERS.has(span.name) ? OpenInferenceSpanKind.RETRIEVER : OpenInferenceSpanKind.CHAIN;
  if (span.parent_id === null) {
    // A top span: the capture, the index retry, the rule rerun, the Accept, or the Preanalyse.
    if (capture.session) attributes[OI.SESSION_ID] = capture.session;
    if (capture.title) attributes.title = capture.title;
    if (capture.capture) attributes.capture = capture.capture;
    attributes.status = span.status;
    if (span.error) attributes.error = span.error;
  }
  return attributes;
}

// The spans that go to Phoenix. A step span stays only in timings.json when all of these hold: it ends in under 1 s,
// its status is ok, it has no attributes of its own, and no call span is below it. A kept span whose parent is left out
// gets the nearest kept span above it as its parent. Top spans and call spans always go.
export const SHORT_STEP_MS = 1000;
export function phoenixSpans(spans: Span[]): Span[] {
  const byId = new Map(spans.map((span) => [span.id, span]));
  const withCall = new Set<string>();
  for (const span of spans.filter((item) => item.kind === "call")) {
    for (let parent = span.parent_id; parent && !withCall.has(parent); parent = byId.get(parent)?.parent_id ?? null) withCall.add(parent);
  }
  const dropped = (span: Span) => span.kind === "step" && span.parent_id !== null && span.status === "ok" && span.duration_ms !== null
    && span.duration_ms < SHORT_STEP_MS && !Object.keys(span.attributes).length && !withCall.has(span.id);
  const gone = new Set(spans.filter(dropped).map((span) => span.id));
  return spans.filter((span) => !gone.has(span.id)).map((span) => {
    let parent = span.parent_id;
    while (parent && gone.has(parent)) parent = byId.get(parent)?.parent_id ?? null;
    return parent === span.parent_id ? span : { ...span, parent_id: parent, parent: parent ? byId.get(parent)?.name ?? null : null };
  });
}

// The OTLP body of a set of spans: an ExportTraceServiceRequest in protobuf. The spans go as phoenixSpans keeps them.
export function encodeSpans(send: TraceSend): Uint8Array {
  const traceId = traceOf(send.key);
  const spanId = (id: string) => hash(`${send.key}\n${id}`, 8);
  const handbook = send.handbook ?? send.spans.find((span) => span.parent_id === null)?.attributes.handbook;
  const named = typeof handbook === "string" && handbook ? handbook : undefined;
  const resource = { attributes: { "service.name": "gcontext", [SEMRESATTRS_PROJECT_NAME]: named ?? "gcontext", ...(named && { "gcontext.handbook": named }) } };
  const scope = { name: "gcontext" };
  const capture = captureOf(send.dir);
  const spans = phoenixSpans(send.spans).map((span) => {
    const start = Date.parse(span.start);
    const end = span.end ? Date.parse(span.end) : Math.max(start, send.written);
    const status = span.status === "ok" ? { code: SpanStatusCode.OK } : span.status === "error" ? { code: SpanStatusCode.ERROR, message: span.error ?? "" } : { code: SpanStatusCode.UNSET };
    const context = { traceId, spanId: spanId(span.id), traceFlags: 1 };
    return {
      name: span.name, kind: SpanKind.INTERNAL, spanContext: () => context,
      ...(span.parent_id && { parentSpanContext: { traceId, spanId: spanId(span.parent_id), traceFlags: 1, isRemote: false } }),
      startTime: hrTime(start), endTime: hrTime(end), duration: hrTime(end - start), ended: true, status,
      attributes: attributesOf(span, send.texts(span), capture), links: [], events: [],
      resource, instrumentationScope: scope, droppedAttributesCount: 0, droppedEventsCount: 0, droppedLinksCount: 0,
    } as unknown as ReadableSpan;
  });
  const body = ProtobufTraceSerializer.serializeRequest(spans);
  if (!body) throw new Error("the spans do not encode");
  return body;
}

// One POST of the spans. A failed send throws.
export async function sendSpans(send: TraceSend): Promise<void> {
  const url = process.env.GCONTEXT_OTLP_URL;
  if (!url || !send.spans.length) return;
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/x-protobuf" }, body: Buffer.from(encodeSpans(send)), signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

// The send of a capture: a failure prints one short line, once for each process, and never throws.
let warned = false;
export async function sendLive(send: TraceSend): Promise<void> {
  try { await sendSpans(send); }
  catch (error) {
    if (warned) return;
    warned = true;
    process.stderr.write(`gcontext: the spans did not go to ${process.env.GCONTEXT_OTLP_URL} (${error instanceof Error ? error.message : String(error)}).\n`);
  }
}

// The send of a timings.json that exists, for the backfill. The prompts and the answers are not in the file: they come
// from the records of ai-calls/ next to it, a record for each call span with the same label and the nearest start.
// It answers the number of spans sent, after phoenixSpans. A failed send throws.
export async function exportTimingsFile(path: string): Promise<number> {
  const file = basename(path) === "timings.json" ? resolve(path) : resolve(path, "timings.json");
  const dir = dirname(file);
  const timings = JSON.parse(readFileSync(file, "utf8")) as Timings;
  type Record = { label: string; started: string; request?: { prompt?: string; system?: string; format?: string }; reply?: { answer?: string | null; error?: string | null }; error?: string };
  const folder = resolve(dir, "ai-calls");
  const records: Record[] = existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".json")).flatMap((name) => {
    try { return [JSON.parse(readFileSync(resolve(folder, name), "utf8")) as Record]; } catch { return []; }
  }) : [];
  const used = new Set<Record>();
  const texts = new Map<string, SpanTexts>();
  for (const span of timings.spans.filter((item) => item.kind === "call")) {
    const at = Date.parse(span.start);
    const record = records.filter((item) => item.label === span.name && !used.has(item))
      .sort((a, b) => Math.abs(Date.parse(a.started) - at) - Math.abs(Date.parse(b.started) - at))[0];
    if (!record?.request?.prompt) continue;
    used.add(record);
    const { prompt, system, format } = record.request;
    const output = record.reply?.answer ?? record.reply?.error ?? record.error;
    texts.set(span.id, { input: system && !prompt.startsWith(system) ? `${system}\n\n${prompt}` : prompt, json: format === "json", ...(output != null && { output }) });
  }
  await sendSpans({ key: traceKey(dir), dir, written: Date.parse(timings.ended), spans: timings.spans, texts: (span) => texts.get(span.id) });
  return phoenixSpans(timings.spans).length;
}
