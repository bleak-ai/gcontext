// The timings of one capture (C1): each capture writes
// timings.json in its capture folder, a list of spans in the shape of OpenTelemetry spans, so an exporter can send them
// to a tool later. A step span covers one part of the flow, local or model. A call span covers one model call, with
// its tokens. The spans together cover the wall time of the capture.
// The spans go to the collector of the current async context. With no collector, step only runs its function and no
// span is kept: only a capture (capture-flow.ts) or a caller that opens a collector (the bench) keeps spans. No step
// changes what the flow does.
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { ModelReply, ModelRequest } from "../models/runner.js";
import type { SpanTexts, TraceSend } from "./otlp.js";

// id: the number of the span in its file, "s1", "s2". parent: the name of the parent span, null for a top span.
// status: error for a span whose function threw (error holds its message), unfinished for a span that was open when the
// file was written.
export type Span = {
  id: string; parent_id: string | null; name: string; parent: string | null; kind: "step" | "call";
  start: string; end: string | null; duration_ms: number | null; status: "ok" | "error" | "unfinished"; error?: string;
  attributes: Record<string, unknown>;
};
export type Timings = { schema: 1; started: string; ended: string; duration_ms: number; spans: Span[] };
export const TIMINGS_FILE = "timings.json";

type Collector = { spans: Span[]; began: number[]; dir?: string; last?: string; retry?: { of: string | null; reason: string } };
type Context = { collector: Collector; parent: Span | null };
const store = new AsyncLocalStorage<Context>();
// The prompt and the answer of each call span, for the exporter only (otlp.ts): they never go into timings.json.
const texts = new WeakMap<Span, SpanTexts>();

function open(context: Context, name: string, kind: Span["kind"], attributes: Record<string, unknown>): Span {
  const { collector, parent } = context;
  const at = Date.now();
  const span: Span = {
    id: `s${collector.spans.length + 1}`, parent_id: parent?.id ?? null, name, parent: parent?.name ?? null, kind,
    start: new Date(at).toISOString(), end: null, duration_ms: null, status: "unfinished", attributes: { ...attributes },
  };
  collector.spans.push(span);
  collector.began.push(at);
  return span;
}
function close(context: Context, span: Span, error?: unknown) {
  const at = Date.now();
  span.end = new Date(at).toISOString();
  span.duration_ms = at - context.collector.began[Number(span.id.slice(1)) - 1]!;
  span.status = error === undefined ? "ok" : "error";
  if (error !== undefined) span.error = error instanceof Error ? error.message : String(error);
}

// Runs run inside a collector: the collector of the context, or a new one. The spans of run go to it.
export function collecting<T>(run: () => T): T {
  if (store.getStore()) return run();
  return store.run({ collector: { spans: [], began: [] }, parent: null }, run);
}

// One step span around run, sync or async. A throw marks the span as error and goes on.
export function step<T>(name: string, run: () => T, attributes: Record<string, unknown> = {}): T {
  const context = store.getStore();
  if (!context) return run();
  const span = open(context, name, "step", attributes);
  const inner: Context = { collector: context.collector, parent: span };
  let result: T;
  try { result = store.run(inner, run); }
  catch (error) { close(context, span, error); throw error; }
  if (result instanceof Promise) {
    return result.then((value) => { close(context, span); return value; }, (error: unknown) => { close(context, span, error); throw error; }) as T;
  }
  close(context, span);
  return result;
}

// Attributes of the current step, for a value that is known only inside it.
export function stepAttributes(attributes: Record<string, unknown>) {
  const parent = store.getStore()?.parent;
  if (parent) Object.assign(parent.attributes, attributes);
}

// The capture folder of the current collector, named when it opens (extraction/capture.ts). The file goes there also
// when the capture throws after that.
export function captureFolder(dir: string) {
  const collector = store.getStore()?.collector;
  if (collector && !collector.dir) collector.dir = dir;
}

// The next model call is a retry of the last call: its span gets retry_of and reason (the error text that caused it).
export function retryNext(reason: string) {
  const collector = store.getStore()?.collector;
  if (collector) collector.retry = { of: collector.last ?? null, reason };
}

const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
// One call span around a call of the model runner (records.ts, observedRunner). It returns the end of the span.
export function callSpan(request: ModelRequest, provider: string): (reply?: ModelReply, error?: unknown) => void {
  const context = store.getStore();
  if (!context) return () => {};
  const retry = context.collector.retry;
  context.collector.retry = undefined;
  const span = open(context, request.label, "call", {
    label: request.label, provider, model: request.model, ...(retry && { retry_of: retry.of, reason: retry.reason }),
  });
  context.collector.last = span.id;
  // The prompt as the model saw it: the system text first, when the prompt does not hold it already.
  const input = request.system && !request.prompt.startsWith(request.system) ? `${request.system}\n\n${request.prompt}` : request.prompt;
  const json = request.format === "json";
  texts.set(span, { input, json });
  return (reply, error) => {
    if (reply) {
      texts.set(span, { input, json, output: reply.answer ?? reply.error ?? "" });
      const tokens: Record<string, unknown> = reply.tokens ?? {};
      Object.assign(span.attributes, {
        model: reply.model || request.model, input_tokens: number(tokens.input), cache_write_tokens: number(tokens.cache_write),
        cache_read_tokens: number(tokens.cache_read), output_tokens: number(tokens.output), thinking_tokens: number(tokens.thinking),
        tool_calls: reply.tools?.length ?? 0,
      });
    }
    const failure = error ?? (reply?.answer === null ? reply.error ?? "no answer" : undefined);
    close(context, span, failure);
  };
}

// The trace id of a key: 16 bytes of its sha256, in hex. One trace for each capture folder: its key is the folder path
// (traceKey). otlp.ts sends the spans with this id, the server gives the link of the trace with it (phoenix.ts), and the
// annotations of the decision go to it.
export const traceKey = (dir: string) => resolve(dir);
export const traceId = (key: string) => createHash("sha256").update(key).digest("hex").slice(0, 32);

// The spans go to Phoenix (otlp.ts) when GCONTEXT_OTLP_URL is set. Not set: the exporter is never imported. A send
// never fails or waits a capture: pendingTraces lets a command that ends wait for the sends of its run, also the
// annotations of phoenix.ts (keepPending).
const pending = new Set<Promise<void>>();
export function keepPending(send: Promise<void>) {
  const kept: Promise<void> = send.catch(() => { /* Each send catches its own errors. */ }).finally(() => pending.delete(kept));
  pending.add(kept);
}
function sendTrace(send: Omit<TraceSend, "texts" | "spans">, spans: Span[]) {
  if (!process.env.GCONTEXT_OTLP_URL) return;
  const own = new Map(spans.map((span) => [span.id, texts.get(span)]));
  keepPending(import("./otlp.js").then((otlp) => otlp.sendLive({ ...send, spans, texts: (span) => own.get(span.id) })));
}
export const pendingTraces = () => Promise.all([...pending]).then(() => {});

// A top step span with its own trace and no timings.json: the Preanalyse, which runs outside a capture. With no
// GCONTEXT_OTLP_URL it only runs its function. attributes: the attributes of the top span, with session.id.
export async function tracedStep<T>(name: string, attributes: Record<string, unknown>, run: () => Promise<T>): Promise<T> {
  if (!process.env.GCONTEXT_OTLP_URL) return run();
  const collector: Collector = { spans: [], began: [] };
  const send = () => sendTrace({ key: `${name} ${randomUUID()}`, written: Date.now() }, collector.spans);
  try { const result = await store.run({ collector, parent: null }, () => step(name, run, attributes)); send(); return result; }
  catch (error) { send(); throw error; }
}

const writeTimings = (file: string, spans: Span[]) => {
  const times = spans.flatMap((span) => [Date.parse(span.start), ...(span.end ? [Date.parse(span.end)] : [])]);
  const started = Math.min(...times), ended = Math.max(...times);
  const value: Timings = { schema: 1, started: new Date(started).toISOString(), ended: new Date(ended).toISOString(), duration_ms: ended - started, spans };
  writeFileSync(`${file}.next`, `${JSON.stringify(value, null, 2)}\n`);
  renameSync(`${file}.next`, file);
};

// The capture of one session as a top step, in a collector. The spans go to timings.json of the capture folder that
// opened in this run (captureFolder), else that the reply names, also when the reply is a failure or a stop, and also
// when the capture throws: the top span then has the error. A throw before the capture folder opened writes no file.
// A span that is still open is written as unfinished.
export async function timedCapture<T extends { dir?: string; error?: string; stopped?: boolean }>(name: string, attributes: Record<string, unknown>, run: () => Promise<T>): Promise<T> {
  return collecting(async () => {
    const collector = store.getStore()!.collector;
    let top: Span | undefined;
    const write = (dir?: string) => {
      // A reply can name a folder of an earlier run (a retry asked again returns its first result): its file stays.
      if (!dir || existsSync(resolve(dir, TIMINGS_FILE))) return;
      try { writeTimings(resolve(dir, TIMINGS_FILE), collector.spans.map((span) => ({ ...span, attributes: { ...span.attributes } }))); }
      catch { return; /* The timings never fail a capture. */ }
      // One trace for each capture folder: the Accept of timedLater goes to the same trace.
      sendTrace({ key: traceKey(dir), dir: resolve(dir), written: Date.now() }, collector.spans);
    };
    let reply: T;
    try { reply = await step(name, () => { top = store.getStore()!.parent!; return run(); }, attributes); }
    catch (error) { write(collector.dir); throw error; }
    if (top && reply.error) Object.assign(top, { status: "error", error: reply.error });
    if (top && reply.stopped) top.attributes.stopped = true;
    write(collector.dir ?? reply.dir);
    return reply;
  });
}

// One more top step span in timings.json of a capture folder, for a step that runs later in its own action: the
// Accept. The file stays as it is when it does not exist or does not read.
export function timedLater<T>(dir: string, name: string, run: () => T): T {
  const file = resolve(dir, TIMINGS_FILE);
  const at = Date.now();
  const add = (error?: unknown) => {
    if (!existsSync(file)) return;
    try {
      const value = JSON.parse(readFileSync(file, "utf8")) as Timings;
      const end = Date.now();
      const span: Span = {
        id: `s${value.spans.length + 1}`, parent_id: null, name, parent: null, kind: "step", start: new Date(at).toISOString(), end: new Date(end).toISOString(),
        duration_ms: end - at, status: error === undefined ? "ok" : "error", ...(error !== undefined && { error: error instanceof Error ? error.message : String(error) }), attributes: {},
      };
      value.spans.push(span);
      writeTimings(file, value.spans);
      sendTrace({ key: traceKey(dir), dir: resolve(dir), written: end, handbook: value.spans[0]?.attributes.handbook }, [span]);
    } catch { /* The timings never fail an Accept. */ }
  };
  try { const result = run(); add(); return result; }
  catch (error) { add(error); throw error; }
}
