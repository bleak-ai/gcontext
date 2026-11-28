// The proof of the Phoenix exporter (src/gateway/otlp.ts): the spans
// of each capture go to GCONTEXT_OTLP_URL as OTLP protobuf, with the OpenInference names.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. With GCONTEXT_OTLP_URL not set, a request goes out.
//  2. The body is not application/x-protobuf, or it does not decode as an ExportTraceServiceRequest.
//  3. A capture gives more than one trace, or two captures share a trace.
//  4. The spans sent are not the spans of timings.json: a different count, names, or parent links.
//  5. A model call span has no LLM kind, no model, wrong token counts, or no prompt and answer.
//  6. The top span has no session.id, or no resource service.name.
//  7. The prompt or the answer goes into timings.json.
//  8. The Accept span goes to another trace, or is not sent.
//  9. The Preanalyse is not its own trace, or it writes a timings.json.
// 10. With the server down, the capture fails or the error prints more than once.
// 11. The backfill of a timings.json sends other ids than the live send, or no prompt.
// 12. The proof makes a model call or writes outside its temporary folder.
// 13. The traces of a handbook do not go to its own Phoenix project (openinference.project.name): the capture, the
//     Accept, or the Preanalyse. A send with no handbook has no project.
// 14. Phoenix gets a short local step with nothing to show, or it misses a step with attributes, a step with a call
//     below it, a top span, or a call span. A kept span points to a parent that is not sent. timings.json loses spans.
// 15. The top span of a capture or of a Preanalyse has no agent, or the wrong agent.
// 16. The viewer gives a trace link with GCONTEXT_PHOENIX_URL not set, or a link with another trace id than the spans.
// 17. The decision of an Accept by a person, of an automatic Accept, or of a Reject with its reason does not reach
//     Phoenix as an annotation of its trace, or with the wrong label, score, or explanation.
// 18. The marks of a proposal do not reach Phoenix with their count, the share of good marks, and the comments.
// 19. An annotation goes out with GCONTEXT_OTLP_URL not set, or a server that is down stops an Accept or a Reject,
//     or prints more than one line.
//
// The fake server listens on 127.0.0.1 and decodes each body with the generated protobufjs code of the official OTLP
// protos (@opentelemetry/otlp-transformer 0.57.2, as the devDependency otlp-transformer-protobufjs). It keeps the JSON
// of each POST to /v1/trace_annotations apart. The captures are requests through the viewer actions, and one session
// package of an agent, with the stub runner: no model call.
//
//   npm run e2e:otlp   writes tests/e2e/artifacts/otlp.md. Exit 0 only when every check passes.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-otlp-")));
const data = join(run, "data"), bin = join(run, "bin"), replies = join(run, "replies");
const name = "traced", folder = join(run, "handbooks", name), state = join(data, name);
const stubKeys = join(run, "model-calls.txt"), claudeCalls = join(run, "claude-calls.jsonl");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));

// A fake claude command: it records each call. The stub runner must never call it.
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
delete process.env.GCONTEXT_OTLP_URL;
Object.assign(process.env, {
  GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: stubKeys,
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed"),
});

const { fileRecord, save } = await import("../../src/gateway/facts/ledger.js");
const { indexMetadata } = await import("../../src/gateway/facts/preparation.js");
const { included, readSetup } = await import("../../src/gateway/state/handbook.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { captureFolder, pendingTraces, timedCapture, TIMINGS_FILE } = await import("../../src/gateway/timings.js");
const { observedRunner } = await import("../../src/models/records.js");
const { exportTimingsFile } = await import("../../src/gateway/otlp.js");
const { writePackage } = await import("../../src/readers/package/write.js");
const { readInputs } = await import("../../src/readers/inputs.js");
const { instancePaths } = await import("../../src/gateway/state/paths.js");
const { writeAutomatic } = await import("../../src/gateway/ready/marks.js");
const { proposalFiles } = await import("../../src/gateway/proposal/marks.js");
const { changesOf, markOf } = await import("../../src/gateway/proposal/changes.js");
type Entry = import("../../src/gateway/facts/ledger.js").Entry;
type Span = import("../../src/gateway/timings.js").Span;

// The decoder of the official OTLP protos.
const proto = createRequire(import.meta.url)("otlp-transformer-protobufjs/build/src/generated/root.js");
const Request = proto.opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest;

// ---------- the test handbook: one file with a fact index that is up to date ----------

const NOTES = "# Notes\n\n- The standup is on Monday at 9:00.\n- The laptop needs a restart each week.\n";
write(join(folder, "index.md"), "# traced\n\n- [notes.md](notes.md): the notes of the team.\n");
write(join(folder, "notes.md"), NOTES);
write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" } }, null, 2) + "\n");
write(join(state, "rules.md"), read(join(repo, "templates/rules.md")).replaceAll("{{name}}", name));
const entry = (id: string, span: string): Entry => ({ id, file: "notes.md", section: "Notes", fact: span, span, words: [], status: "current" });
save(join(state, "fact-index", "facts.json"), {
  next: 3, files: { "notes.md": fileRecord(NOTES) }, entries: [entry("f1", "The standup is on Monday at 9:00."), entry("f2", "The laptop needs a restart each week.")],
  preparation: indexMetadata(folder, included(readSetup(name))),
});
const ANSWER = JSON.stringify({ operations: [{ op: "update", id: "f2", new_text: "The laptop needs a restart each month.", fact: "The laptop needs a restart each month." }], summary: "The restart is monthly." });
mkdirSync(replies, { recursive: true });
for (const file of readdirSync(join(repo, "tests/e2e/stub"))) write(join(replies, file), read(join(repo, "tests/e2e/stub", file)));
write(join(replies, "request.txt"), ANSWER);
// The answer of the next request call: a new text for the fact f2. The same text as the handbook gives no change.
const answer = (text: string) => write(join(replies, "request.txt"), JSON.stringify({ operations: [{ op: "update", id: "f2", new_text: text, fact: text }], summary: "The restart changed." }));

// ---------- the fake OTLP server ----------

type Got = { path: string; type: string; ok: boolean; spans: Received[]; resource: Record<string, unknown>[] };
type Received = { traceId: string; spanId: string; parentSpanId: string; name: string; status: number; attributes: Record<string, unknown> };
const hex = (bytes: Uint8Array | undefined) => Buffer.from(bytes ?? []).toString("hex");
function value(any: any): unknown {
  if (!any) return undefined;
  if (any.stringValue != null) return any.stringValue;
  if (any.boolValue != null) return any.boolValue;
  if (any.intValue != null) return Number(any.intValue.toString());
  if (any.doubleValue != null) return any.doubleValue;
  if (any.arrayValue) return (any.arrayValue.values ?? []).map(value);
  return undefined;
}
const attributes = (list: any[] | undefined) => Object.fromEntries((list ?? []).map((kv: any) => [kv.key, value(kv.value)]));
let got: Got[] = [];
// The annotations: the path with its query, and the JSON body.
type Note = { path: string; type: string; body: any };
const notes: Note[] = [];
function decode(path: string, type: string, body: Buffer): Got {
  try {
    const message = Request.decode(body);
    const resource: Record<string, unknown>[] = [];
    const spans = (message.resourceSpans ?? []).flatMap((block: any) => {
      resource.push(attributes(block.resource?.attributes));
      return (block.scopeSpans ?? []).flatMap((scope: any) => (scope.spans ?? []).map((span: any): Received => ({
        traceId: hex(span.traceId), spanId: hex(span.spanId), parentSpanId: hex(span.parentSpanId), name: span.name,
        status: span.status?.code ?? 0, attributes: attributes(span.attributes),
      })));
    });
    return { path, type, ok: true, spans, resource };
  } catch { return { path, type, ok: false, spans: [], resource: [] }; }
}
function listen(): Promise<{ server: Server; url: string }> {
  const server = createServer((request, response) => {
    const parts: Buffer[] = [];
    request.on("data", (part) => parts.push(part));
    request.on("end", () => {
      const path = request.url ?? "", type = String(request.headers["content-type"] ?? "");
      if (path.startsWith("/v1/trace_annotations")) {
        let body: any = null;
        try { body = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { body = null; }
        notes.push({ path, type, body });
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [] }));
        return;
      }
      got.push(decode(path, type, Buffer.concat(parts)));
      response.writeHead(200, { "content-type": "application/x-protobuf" }).end();
    });
  });
  return new Promise((done) => server.listen(0, "127.0.0.1", () => done({ server, url: `http://127.0.0.1:${(server.address() as { port: number }).port}/v1/traces` })));
}

// ---------- the checks ----------

const lines: string[] = [];
let failed = 0;
const check = (ways: number[], title: string, ok: boolean, detail = "") => {
  if (!ok) failed++;
  lines.push(`- ${ok ? "PASS" : "FAIL"} [${ways.join(", ")}]: ${title}`);
  console.log(`${ok ? "pass" : "FAIL"}  ${title}${detail ? ` (${detail})` : ""}`);
};
const act = async (action: string, body: object): Promise<any> => {
  try { return await workspaceAction(action, body); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
};
// A request through Ask, captured. It answers the capture folder.
const capture = async (words: string): Promise<{ dir: string; error?: string; asked: any }> => {
  const asked = await act("request-create", { instance: name, text: words });
  const reply = await act("capture", { instance: name, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  await pendingTraces();
  return { dir: reply.dir ?? "", asked, ...(reply.error || asked.error ? { error: reply.error ?? asked.error } : {}) };
};
const timingsOf = (dir: string) => json(join(dir, TIMINGS_FILE)) as import("../../src/gateway/timings.js").Timings;
// A session package of an agent in the text folder (POST /text), captured. It answers the capture folder.
const sendPackage = async (session: string, agent: string, text: string) => {
  const at = new Date().toISOString();
  await writePackage(instancePaths(name).text, { schema: 1, handbook: name, session, agent: { name: agent }, sentAt: at, startedAt: at, ended: true, title: text.split("\n")[0]!, parts: [{ text, origin: "chat" }] });
  const input = (await readInputs(name)).find((item) => item.text)!;
  const path = join(input.location, `${session}.json`);
  const shown = await act("preview", { instance: name, input: input.id, path });
  const reply = await act("capture", { instance: name, input: input.id, path, revision: shown.revision, confirmed: true });
  await pendingTraces();
  return { dir: reply.dir ?? "", input: input.id, path, ...(reply.error || shown.error ? { error: reply.error ?? shown.error } : {}) };
};
// The spans that Phoenix must get, by the rule of the decision, written here apart from otlp.ts: a step span stays out
// when it is not a top span, ends in under 1 s with status ok, has no attributes, and has no call span below it.
const below = (spans: Span[], id: string): Span[] => spans.filter((span) => span.parent_id === id).flatMap((span) => [span, ...below(spans, span.id)]);
const kept = (spans: Span[]) => spans.filter((span) => span.kind === "call" || span.parent_id === null || span.status !== "ok" || span.duration_ms === null
  || span.duration_ms >= 1000 || Object.keys(span.attributes).length > 0 || below(spans, span.id).some((item) => item.kind === "call"));
// The nearest kept span above a span, or null.
const keptParent = (spans: Span[], span: Span, keep: Set<string>): string | null => {
  let parent = span.parent_id;
  while (parent && !keep.has(parent)) parent = spans.find((item) => item.id === parent)?.parent_id ?? null;
  return parent;
};
// The annotations of one POST, by name.
const noteOf = (note: Note | undefined, item: string) => (note?.body?.data ?? []).find((value: any) => value.name === item);

// 1. No GCONTEXT_OTLP_URL: no request, and the capture is as before.
const { server, url } = await listen();
const quiet = await capture("The standup is now on Tuesday at 9:00.");
const quietReject = await act("addition-reject", { instance: name, dir: quiet.dir, reason: "Not now." });
await pendingTraces();
check([1], "With GCONTEXT_OTLP_URL not set, the capture ends with timings.json and no request goes out", !quiet.error && existsSync(join(quiet.dir, TIMINGS_FILE)) && got.length === 0, quiet.error ?? `${got.length} requests`);
check([19], "With GCONTEXT_OTLP_URL not set, a Reject ends and no annotation goes out", quietReject.status === "rejected" && notes.length === 0, quietReject.error ?? `${notes.length} posts`);
const quietLink = await act("capture-inspection", { instance: name, dir: quiet.dir });
check([16], "With GCONTEXT_PHOENIX_URL not set, the capture-inspection answer has no trace link", !quietLink.error && !("trace" in quietLink), quietLink.error ?? quietLink.trace);

// 2. A capture with GCONTEXT_OTLP_URL set.
process.env.GCONTEXT_OTLP_URL = url;
const WORDS = "The laptop needs a restart each month now, not each week.";
const first = await capture(WORDS);
const NO_TIMINGS = { spans: [] as Span[] } as import("../../src/gateway/timings.js").Timings;
const timings = first.dir ? timingsOf(first.dir) : NO_TIMINGS;
const sent = got[0];
check([2], "The capture sends one POST to /v1/traces with Content-Type application/x-protobuf", !first.error && got.length === 1 && sent?.path === "/v1/traces" && sent.type === "application/x-protobuf", first.error ?? `${got.length} requests, ${sent?.type}`);
check([2], "The body decodes as an ExportTraceServiceRequest of the official OTLP protos", !!sent?.ok && sent.spans.length > 0);
const spans = sent?.spans ?? [];
const traceIds = new Set(spans.map((span) => span.traceId));
check([3], "All spans of the capture have one trace id, of 16 bytes", traceIds.size === 1 && /^[0-9a-f]{32}$/.test([...traceIds][0] ?? ""), [...traceIds].join(", "));
const firstKept = kept(timings.spans);
const firstKeep = new Set(firstKept.map((span) => span.id));
check([4, 14], "The spans sent are the kept spans of timings.json, in order, by name", spans.length === firstKept.length && spans.every((span, index) => span.name === firstKept[index]?.name),
  `${spans.length} sent, ${timings.spans.length} in the file, ${firstKept.length} kept`);
const byId = new Map<string, Received>(firstKept.map((span, index) => [span.id, spans[index]!]));
check([4, 14], "Each parent link of the spans sent is the nearest kept span above it in timings.json, and the top span has no parent",
  firstKept.every((span) => { const parent = keptParent(timings.spans, span, firstKeep); return parent === null ? byId.get(span.id)?.parentSpanId === "" && span.parent_id === null : byId.get(span.id)?.parentSpanId === byId.get(parent)?.spanId; }));
const sentIds = new Set(spans.map((span) => span.spanId));
check([14], "Each parent link of the spans sent points to a span that is sent", spans.every((span) => span.parentSpanId === "" || sentIds.has(span.parentSpanId)));
check([4], "The span ids are distinct, of 8 bytes", new Set(spans.map((span) => span.spanId)).size === spans.length && spans.every((span) => /^[0-9a-f]{16}$/.test(span.spanId)));
const calls = timings.spans.filter((span: any) => span.kind === "call");
const llm = calls.map((span: any) => byId.get(span.id)!);
check([5], "The capture has model call spans: the request call", calls.length >= 1 && calls.some((span: any) => span.name === "request"), calls.map((span: any) => span.name).join(", "));
check([5], "Each call span is an LLM span with llm.model_name, llm.provider, and the token counts of timings.json", calls.every((span: any) => {
  const a = byId.get(span.id)!.attributes, t = span.attributes;
  const prompt = t.input_tokens + t.cache_write_tokens + t.cache_read_tokens;
  return a["openinference.span.kind"] === "LLM" && a["llm.model_name"] === t.model && a["llm.provider"] === "stub" && a["llm.token_count.prompt"] === prompt
    && a["llm.token_count.completion"] === t.output_tokens && a["llm.token_count.total"] === prompt + t.output_tokens
    && a["llm.token_count.prompt_details.cache_read"] === t.cache_read_tokens && a["llm.token_count.prompt_details.cache_write"] === t.cache_write_tokens;
}));
const request = llm.find((span: Received) => span.name === "request");
check([5], "The request span has input.value with the words of the request and output.value with the answer, both text/plain",
  String(request?.attributes["input.value"] ?? "").includes(WORDS) && request?.attributes["output.value"] === ANSWER && request?.attributes["input.mime_type"] === "text/plain" && request?.attributes["output.mime_type"] === "text/plain");
check([5], "Each step span sent is a CHAIN or a RETRIEVER span with its attributes of timings.json", firstKept.filter((span) => span.kind === "step").every((span) => {
  const a = byId.get(span.id)!.attributes;
  return ["CHAIN", "RETRIEVER"].includes(String(a["openinference.span.kind"])) && Object.keys(span.attributes).every((key) => key in a);
}));
const top = spans[0];
const trace = first.dir ? json(join(first.dir, "trace.json")) : {};
check([6], "The top span is the capture, a CHAIN span with session.id of trace.json, the handbook, the capture folder, and status ok",
  top?.name === "capture" && top.attributes["openinference.span.kind"] === "CHAIN" && top.attributes["session.id"] === trace.session && top.attributes.handbook === name
  && top.attributes.capture === first.dir.split("/").slice(-2).join("/") && top.attributes.status === "ok" && top.status === 1, JSON.stringify(top?.attributes));
check([6], "The resource has service.name gcontext and the handbook", sent?.resource.length === 1 && sent.resource[0]!["service.name"] === "gcontext" && sent.resource[0]!["gcontext.handbook"] === name);
check([13], "The capture goes to the Phoenix project of its handbook: openinference.project.name is the handbook name", sent?.resource[0]?.["openinference.project.name"] === name, String(sent?.resource[0]?.["openinference.project.name"]));
check([15], "The top span of a request capture has the agent you, as on the session row", top?.attributes.agent === "you" && timings.spans[0]?.attributes.agent === "you", String(top?.attributes.agent));
// The drop rule on the spans of the file: what stays out and what goes.
const dropped = timings.spans.filter((span) => !firstKeep.has(span.id));
const shortPlain = timings.spans.filter((span) => span.kind === "step" && span.parent_id !== null && span.status === "ok" && (span.duration_ms ?? 0) < 1000 && !Object.keys(span.attributes).length && !below(timings.spans, span.id).some((item) => item.kind === "call"));
const withAttributes = timings.spans.filter((span) => span.kind === "step" && span.parent_id !== null && Object.keys(span.attributes).length > 0);
const overCall = timings.spans.filter((span) => span.kind === "step" && span.parent_id !== null && below(timings.spans, span.id).some((item) => item.kind === "call"));
const sentNames = spans.map((span) => span.name);
check([14], "A short step with no attributes and no call below it is not sent", shortPlain.length > 0 && dropped.length === shortPlain.length && shortPlain.every((span) => !byId.has(span.id)),
  `${shortPlain.length} out: ${shortPlain.map((span) => span.name).join(", ")}`);
check([14], "A step with attributes and a step with a call below it are sent, with every top span and call span", withAttributes.length > 0 && overCall.length > 0
  && [...withAttributes, ...overCall].every((span) => byId.has(span.id)) && timings.spans.filter((span) => span.kind === "call" || span.parent_id === null).every((span) => byId.has(span.id)),
  `with attributes: ${withAttributes.map((span) => span.name).join(", ")}; over a call: ${overCall.map((span) => span.name).join(", ")}; sent: ${sentNames.join(", ")}`);
const DRAW = `${timings.spans.length} spans in timings.json, ${spans.length} sent; out: ${shortPlain.map((span) => span.name).join(", ")}`;
const file = read(join(first.dir, TIMINGS_FILE));
check([7], "timings.json holds no prompt and no answer", !!file && !file.includes(WORDS) && !file.includes("restart each month.") && !file.includes("input.value"));

// The link of the trace in the viewer: only with GCONTEXT_PHOENIX_URL, with the trace id of the spans.
const noLink = await act("capture-inspection", { instance: name, dir: first.dir });
process.env.GCONTEXT_PHOENIX_URL = "https://phoenix.example.test:6006/";
const withLink = await act("capture-inspection", { instance: name, dir: first.dir });
delete process.env.GCONTEXT_PHOENIX_URL;
check([16], "With GCONTEXT_OTLP_URL set but GCONTEXT_PHOENIX_URL not set, the capture-inspection answer has no trace link", !noLink.error && noLink.trace === undefined, noLink.error ?? noLink.trace);
check([16], "With GCONTEXT_PHOENIX_URL set, the capture-inspection answer has <GCONTEXT_PHOENIX_URL>/redirects/traces/<the trace id of the spans sent>",
  withLink.trace === `https://phoenix.example.test:6006/redirects/traces/${top?.traceId}`, withLink.error ?? withLink.trace);

// 3. Accept: one more span, in the same trace.
const accepted = await act("addition-accept", { instance: name, dir: first.dir });
await pendingTraces();
const acceptSent = got[1]?.spans ?? [];
const afterAccept = first.dir ? timingsOf(first.dir) : NO_TIMINGS;
check([8], "Accept sends one span named accept, in the trace of its capture, with session.id",
  accepted.status === "accepted" && got.length === 2 && acceptSent.length === 1 && acceptSent[0]!.name === "accept" && acceptSent[0]!.traceId === top?.traceId
  && acceptSent[0]!.parentSpanId === "" && acceptSent[0]!.attributes["session.id"] === trace.session, accepted.error ?? `${got.length} requests`);
check([8], "timings.json has the accept span too, and the span ids sent do not repeat", afterAccept.spans.length === timings.spans.length + 1 && afterAccept.spans.at(-1)?.name === "accept"
  && !spans.some((span) => span.spanId === acceptSent[0]?.spanId));
check([14], "timings.json keeps every span: the spans that Phoenix does not get stay in the file", afterAccept.spans.length === timings.spans.length + 1 && dropped.every((span) => afterAccept.spans.some((item) => item.id === span.id && item.name === span.name)));
check([13], "The Accept goes to the Phoenix project of the handbook", got[1]?.resource[0]?.["openinference.project.name"] === name, String(got[1]?.resource[0]?.["openinference.project.name"]));
const personNote = notes[0];
const personDecision = noteOf(personNote, "decision");
check([17], "A person Accept posts the annotation decision to /v1/trace_annotations?sync=false as JSON: label accepted, score 1, on the trace of the capture",
  notes.length === 1 && personNote?.path === "/v1/trace_annotations?sync=false" && personNote.type === "application/json" && personDecision?.result?.label === "accepted" && personDecision.result.score === 1
  && personDecision.trace_id === top?.traceId && personDecision.annotator_kind === "HUMAN" && typeof personDecision.identifier === "string" && personDecision.identifier.length > 0 && !personDecision.result.explanation,
  JSON.stringify(personNote?.body));
check([18], "A proposal with no marks gets no marks annotation", !noteOf(personNote, "marks") && personNote?.body?.data?.length === 1);

// 4. A second capture: its own trace.
answer("The laptop needs a restart each Tuesday.");
const second = await capture("The standup is now on Wednesday at 9:00.");
const secondSpans = got[2]?.spans ?? [];
check([3], "A second capture has its own trace id", !second.error && secondSpans.length > 0 && new Set(secondSpans.map((span) => span.traceId)).size === 1 && secondSpans[0]!.traceId !== top?.traceId, second.error);
const REASON = "The standup did not move.";
const beforeReject = notes.length;
const rejected = await act("addition-reject", { instance: name, dir: second.dir, reason: REASON });
await pendingTraces();
const rejectDecision = noteOf(notes[beforeReject], "decision");
check([17], "A Reject with a reason posts decision: label rejected, score 0, the reason as explanation, on the trace of the capture",
  rejected.status === "rejected" && notes.length === beforeReject + 1 && rejectDecision?.result?.label === "rejected" && rejectDecision.result.score === 0 && rejectDecision.result.explanation === REASON
  && rejectDecision.trace_id === secondSpans[0]?.traceId, rejected.error ?? JSON.stringify(notes[beforeReject]?.body));

// 4b. A session package of an agent: a full capture, with the extraction. The agent is on the top span. Then its marks,
// three Good and one Bad, and an automatic Accept.
const AGENT = "test-agent";
const beforeAgent = got.length;
// The text holds the quotes of the fixed extract answer (tests/e2e/stub/extract.txt), so its pieces keep their evidence.
const agentCapture = await sendPackage("agent-session-1", AGENT, ["Can we switch the tide data to Harborline?", "The server reads it from the env value HARBORLINE_API_KEY.",
  "OK, we launch in Europe first, not worldwide, because most people on the waitlist sail in France and Spain.", "Later, when Tides has 1,000 users, we add a push alert one hour before low tide."].join("\n"));
const agentSent = got[beforeAgent];
const agentTimings = agentCapture.dir ? timingsOf(agentCapture.dir) : NO_TIMINGS;
const agentKept = kept(agentTimings.spans);
const agentTop = agentSent?.spans.find((span) => span.parentSpanId === "");
check([15], "The top span of the capture of a session package has the agent that sent it, also in timings.json", !agentCapture.error && agentTop?.name === "capture" && agentTop.attributes.agent === AGENT && agentTimings.spans[0]?.attributes.agent === AGENT,
  agentCapture.error ?? String(agentTop?.attributes.agent));
check([14], "The full capture sends only its kept spans, and each parent is a span that is sent", agentSent?.spans.length === agentKept.length && agentSent.spans.every((span, index) => span.name === agentKept[index]?.name)
  && agentSent.spans.every((span) => span.parentSpanId === "" || agentSent.spans.some((item) => item.spanId === span.parentSpanId)), `${agentTimings.spans.length} in the file, ${agentSent?.spans.length} sent, ${agentKept.length} kept`);
const FULL = `${agentTimings.spans.length} spans in timings.json, ${agentSent?.spans.length ?? 0} sent; out: ${agentTimings.spans.filter((span: Span) => !agentKept.includes(span)).map((span: Span) => span.name).join(", ")}`;
const blocks = agentCapture.dir ? proposalFiles(join(agentCapture.dir, "addition")).flatMap((item) => changesOf(item).flatMap((change) => change.blocks ?? [])) : [];
const MARKS = blocks.length >= 4 ? [markOf(blocks[0]!, "good", "The right harbor list."), markOf(blocks[1]!, "bad", "The cache time is not ours."), markOf(blocks[2]!, "good"), markOf(blocks[3]!, "good", "Clear key name.")] : [];
const savedMarks = blocks.length >= 4 ? await act("review-marks", { instance: name, dir: agentCapture.dir, marks: MARKS, base: "none" }) : { error: `${blocks.length} blocks` };
writeAutomatic(agentCapture.dir, { id: "mark-1", reason: "ended", agent: "agent-1", at: new Date().toISOString() } as any);
const beforeAuto = notes.length;
const auto = await act("addition-accept", { instance: name, dir: agentCapture.dir, marks: savedMarks.hash });
await pendingTraces();
const autoDecision = noteOf(notes[beforeAuto], "decision"), autoMarks = noteOf(notes[beforeAuto], "marks");
check([17], "An automatic Accept posts decision: label accepted by gcontext, score 1, the automatic reason as explanation",
  auto.status === "accepted" && notes.length === beforeAuto + 1 && autoDecision?.result?.label === "accepted by gcontext" && autoDecision.result.score === 1 && autoDecision.result.explanation === "automatic, ended (agent-1)"
  && autoDecision.trace_id === agentTop?.traceId, auto.error ?? savedMarks.error ?? JSON.stringify(notes[beforeAuto]?.body));
check([18], "The marks go as the annotation marks: label 3 good, 1 bad, score 0.75, the comments one for each line with Bad first",
  autoMarks?.result?.label === "3 good, 1 bad" && autoMarks.result.score === 0.75 && autoMarks.result.explanation === "bad: The cache time is not ours.\ngood: The right harbor list.\ngood: Clear key name."
  && autoMarks.trace_id === agentTop?.traceId && autoMarks.identifier === autoDecision?.identifier, JSON.stringify(autoMarks));

// 5. The Preanalyse: its own trace, no timings.json.
const beforeMaps = got.length;
const map = await act("map", { instance: name, input: second.asked.input, path: second.asked.path, confirmed: true });
await pendingTraces();
const mapSpans = got[beforeMaps]?.spans ?? [];
const mapRoot = mapSpans.find((span) => span.parentSpanId === "");
const mapCall = mapSpans.find((span) => span.attributes["openinference.span.kind"] === "LLM");
const knownTraces = new Set(got.slice(0, beforeMaps).flatMap((item) => item.spans.map((span) => span.traceId)));
check([9], "The Preanalyse sends its own trace: a top span preanalyse with session.id, and its call as an LLM span under it with its prompt",
  got.length === beforeMaps + 1 && mapRoot?.name === "preanalyse" && mapRoot.attributes["session.id"] === map.session && !!mapCall && mapCall.parentSpanId === mapRoot.spanId
  && String(mapCall.attributes["input.value"] ?? "").length > 0 && mapCall.attributes["output.mime_type"] === "application/json" && !knownTraces.has(mapRoot.traceId),
  map.error ?? `${got.length - beforeMaps} requests, ${map.state}`);
const timingsFiles = (root: string): string[] => readdirSync(root, { withFileTypes: true }).flatMap((item) => item.isDirectory() ? timingsFiles(join(root, item.name)) : item.name === TIMINGS_FILE ? [join(root, item.name)] : []);
check([9], "The Preanalyse writes no timings.json: only the four capture folders have one", timingsFiles(state).length === 4, `${timingsFiles(state).length} files`);
check([13], "The Preanalyse goes to the Phoenix project of the handbook", got[beforeMaps]?.resource[0]?.["openinference.project.name"] === name, String(got[beforeMaps]?.resource[0]?.["openinference.project.name"]));
const beforeAgentMap = got.length;
const agentMap = await act("map", { instance: name, input: agentCapture.input, path: agentCapture.path, confirmed: true });
await pendingTraces();
const agentMapRoot = got[beforeAgentMap]?.spans.find((span) => span.parentSpanId === "");
check([15], "The top span of a Preanalyse has the agent of its session: you for a request, the agent name for a package", mapRoot?.attributes.agent === "you" && agentMapRoot?.name === "preanalyse" && agentMapRoot.attributes.agent === AGENT,
  agentMap.error ?? `${String(mapRoot?.attributes.agent)}, ${String(agentMapRoot?.attributes.agent)}`);

// 6. The token counts and the system text of an API runner, through timedCapture and the observed runner.
const tokensDir = join(run, "tokens/capture-1");
write(join(tokensDir, "trace.json"), JSON.stringify({ session: "tokens-session", title: "Tokens" }));
const SYSTEM = "You are the extraction of gcontext.";
const api = observedRunner({ name: "anthropic", systemApart: true,
  run: async (call) => ({ answer: '{"ok":true}', error: null, model: `${call.model}-answered`, seconds: 1, turns: 1, tools: [], usage: null, events: [], tokens: { input: 10, cache_write: 2, cache_read: 3, output: 5, thinking: 0 } }),
  runSync: () => { throw new Error("not used"); } });
const beforeTokens = got.length;
await timedCapture("capture", { handbook: "tokens" }, async () => {
  captureFolder(tokensDir);
  await api.run({ label: "extract", prompt: "The session text.", cwd: run, model: "sonnet", tools: [], format: "json", system: SYSTEM });
  return { dir: tokensDir };
});
await pendingTraces();
const tokenCall = got[beforeTokens]?.spans.find((span) => span.name === "extract")?.attributes ?? {};
check([5], "An API call span has llm.provider anthropic, the answered model, prompt 10 + 2 + 3 = 15, completion 5, total 20, cache read 3, cache write 2",
  tokenCall["llm.provider"] === "anthropic" && tokenCall["llm.model_name"] === "sonnet-answered" && tokenCall["llm.token_count.prompt"] === 15 && tokenCall["llm.token_count.completion"] === 5
  && tokenCall["llm.token_count.total"] === 20 && tokenCall["llm.token_count.prompt_details.cache_read"] === 3 && tokenCall["llm.token_count.prompt_details.cache_write"] === 2, JSON.stringify(tokenCall));
check([5], "A call with a system text apart has the system text first in input.value, and a JSON answer is application/json",
  tokenCall["input.value"] === `${SYSTEM}\n\nThe session text.` && tokenCall["output.value"] === '{"ok":true}' && tokenCall["output.mime_type"] === "application/json");
const plainDir = join(run, "plain/capture-1");
write(join(plainDir, "trace.json"), JSON.stringify({ session: "plain-session" }));
const beforePlain = got.length;
await timedCapture("capture", {}, async () => { captureFolder(plainDir); return { dir: plainDir }; });
await pendingTraces();
check([13], "A send with no handbook goes to the Phoenix project gcontext, and its top span has no agent", got[beforePlain]?.resource[0]?.["openinference.project.name"] === "gcontext" && !("gcontext.handbook" in (got[beforePlain]?.resource[0] ?? {}))
  && got[beforePlain]?.spans[0]?.attributes.agent === undefined, JSON.stringify(got[beforePlain]?.resource[0]));

// 7. The backfill of the first capture: the same ids, and the prompts from ai-calls/.
const live = [...spans, ...acceptSent];
const beforeBackfill = got.length;
const count = await exportTimingsFile(first.dir).catch(() => -1);
const filled = got[beforeBackfill]?.spans ?? [];
const filledRequest = filled.find((span) => span.name === "request");
check([11, 14], "exportTimingsFile sends the kept spans of timings.json with the same trace id, span ids, and parents as the live sends",
  count === kept(afterAccept.spans).length && count === live.length && filled.length === count && filled.every((span, index) => span.traceId === live[index]?.traceId && span.spanId === live[index]?.spanId && span.parentSpanId === live[index]?.parentSpanId), `${count} spans of ${afterAccept.spans.length}`);
check([11], "The backfill takes the prompt and the answer of the request call from ai-calls/", String(filledRequest?.attributes["input.value"] ?? "").includes(WORDS) && filledRequest?.attributes["output.value"] === ANSWER);

// 8. The server down: the capture still succeeds, and one line on stderr.
await new Promise<void>((done) => server.close(() => done()));
const errors: string[] = [];
const write0 = process.stderr.write.bind(process.stderr);
process.stderr.write = ((chunk: string | Uint8Array, ...rest: any[]) => { errors.push(String(chunk)); return write0(chunk, ...rest); }) as typeof process.stderr.write;
// Two proposals: the first is accepted, the second rejected.
answer("The laptop needs a restart each Friday.");
const down = await capture("The laptop restart is on Friday.");
const downAccept = await act("addition-accept", { instance: name, dir: down.dir });
answer("The laptop needs a restart each Thursday.");
const down2 = await capture("The laptop restart is on Thursday.");
const downReject = await act("addition-reject", { instance: name, dir: down2.dir, reason: "Not on Thursday." });
await pendingTraces();
process.stderr.write = write0;
const sends = errors.filter((text) => text.includes("the spans did not go to"));
const noteFails = errors.filter((text) => text.includes("the annotations did not go to"));
check([10], "With the server down, two captures end with their capture folder and timings.json", !down.error && !down2.error && existsSync(join(down.dir, TIMINGS_FILE)) && existsSync(join(down2.dir, TIMINGS_FILE)), down.error ?? down2.error);
check([10], "The failed sends print one short line on stderr, once for the process", sends.length === 1 && sends[0]!.trim().split("\n").length === 1, `${sends.length} lines`);
check([19], "With the server down, an Accept and a Reject end, and the failed annotations print one short line, once for the process",
  downAccept.status === "accepted" && downReject.status === "rejected" && noteFails.length === 1 && noteFails[0]!.trim().split("\n").length === 1, downAccept.error ?? downReject.error ?? `${noteFails.length} lines`);

// 9. No model call, nothing outside the run folder.
const stubbed = read(stubKeys).split("\n").filter(Boolean).map((line) => line.split("\t")[1]);
check([12], "No claude -p call, and every call went to the stub runner", !existsSync(claudeCalls) && stubbed.length > 0, [...new Set(stubbed)].join(", "));
check([12], "The data folder is in the temporary run folder", data.startsWith(run) && !existsSync(join(repo, ".gcontext")));

const artifact = `# Phoenix exporter proof

Command: \`npm run e2e:otlp\`. The proof of src/gateway/otlp.ts.
A fake OTLP server on 127.0.0.1 decodes each body with the protobufjs code of the official OTLP protos, and keeps the
JSON of each POST to /v1/trace_annotations. The captures are requests through the viewer actions, and one session
package of an agent, with the stub runner. No model call. No real network.

## Spans in Phoenix

- A request capture: ${DRAW}.
- A full capture of a session package: ${FULL}.

## Checks

${lines.join("\n")}

## Result

${failed ? `${failed} of ${lines.length} checks failed.` : `All ${lines.length} checks pass.`}
`;
write(join(repo, "tests/e2e/artifacts/otlp.md"), artifact);
console.log(failed ? `\n${failed} of ${lines.length} checks failed` : `\nall ${lines.length} checks pass`);
// The embedding server of the proposal keeps its pipes open.
process.exit(failed ? 1 : 0);
