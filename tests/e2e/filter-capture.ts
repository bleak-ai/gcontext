// The proof of the filter capture (src/gateway/steps/filter.ts):
// "capture": "filter" in settings.json runs the Jev filter on the session, then the two-call capture on what it kept.
// The captures run through the real gcontext command (node bin/gcontext.js capture), as in steps-capture.ts; the request
// of the owner runs through the viewer actions, as in otlp.ts.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. The extract call still gets the full session: its prompt must hold the kept blocks and the typed messages, and
//     not the dropped blocks; its step span must name fewer characters than the full source. A lead line or a table
//     header that two blocks share shows once.
//  2. The threshold is the choice of Jev and not P(keep): a block with the choice drop and P(keep) 0.35 must stay, and a
//     block with P(keep) 0.1 must go.
//  3. A typed message of the person is lost or asked: typed user messages stay whole, the typed lines around a paste
//     stay, and no question names a typed block. A dropped pasted block goes.
//  4. A Jev call is not tracked: each call must be a call span with provider jev and tokens under the step span
//     "jev filter" (blocks, kept blocks, threshold, characters before and after, Jev tokens) in timings.json, have a
//     record in jev-calls/, and reach the OTLP listener with llm.provider typesafe.
//  5. The requests carry option descriptions or too many questions: every question has the options keep, drop, defer
//     with no description, and 32 questions at most.
//  6. A person cannot see what was dropped: filter/blocks.json and filter/source.json must exist.
//  7. A quote of the filtered source that is not in the full session is kept: the evidence check must refuse it with
//     the reason of today, and a quote that is in both must stay.
//  8. The proposal takes another path: a filter capture must make the two-call proposal (group calls, no write call).
//  9. A Jev failure stops the capture: with a stub that cannot answer, the capture must end with a proposal, the
//     extract call must get the full session, and the note must say why, in the stage summary, capture-mode.json,
//     measures.md, and the command output. The failed call keeps its error span and its record.
// 10. "capture": "two-calls" calls Jev: no Jev call and no filter folder.
// 11. No Jev key stops the capture: it must use the two-call capture and say so.
// 12. A request of the owner goes through the filter: no Jev call, request.json, no filter folder.
// 13. The proof makes a paid call: the model runner and the Jev provider are stubs, and the keys are removed.
//
//   npm run e2e:filter-capture   writes tests/e2e/artifacts/filter-capture.md. Exit 0 only when every check passes.
import "./on-path.js";
import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(join(HERE, "..", ".."));
const FIXTURE = join(HERE, "fixture");
const ARTIFACT = join(HERE, "artifacts", "filter-capture.md");
const CACHE = process.env.GCONTEXT_E2E_CACHE || join(HERE, "runs", "cache");
const NAME = "tides";
const SESSION = "7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35";
const ROOT = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-filter-capture-")));

// The texts of the session that the checks look for.
const DROPPED = "The test fetch read 40 harbors";
const NEAR = "I will read the current NOAA client first";
const DONE_NOTE = "I updated 12 files in this session";
const PASTE_DROPPED = "Status: closed in the last sprint";
const PASTE_KEPT = "Old finding: the harbor list was slow.";
const PASTE_LEAD = "Here is the old report:";
const PASTE_AFTER = "Keep only what still holds.";
const TYPED = "Keep it in .env.local, never in the code.";
const AGENT_MARKDOWN = [
  "## How to run the checks", "", "Run the checks before a commit:", "", "```", "npm run check", "```", "",
  "| Command | Use |", "| --- | --- |", "| npm run e2e | the quickstart proof |", "| npm run lint | the style check |", "",
  "- The cache folder is tmp/cache.", `- ${DONE_NOTE}.`,
].join("\n");
const USER_PASTE = `${PASTE_LEAD}\n<pasted_content>\n${PASTE_KEPT}\n\n${PASTE_DROPPED}.\n</pasted_content>\n${PASTE_AFTER}`;

const JEV_RULES = [
  { match: DROPPED, choice: "drop", probabilities: { keep: 0.1, drop: 0.85 } },
  { match: NEAR, choice: "drop", probabilities: { keep: 0.35, drop: 0.6 } },
  { match: DONE_NOTE, choice: "drop", probabilities: { keep: 0.05, drop: 0.9 } },
  { match: PASTE_DROPPED, choice: "drop", probabilities: { keep: 0.1, drop: 0.85 } },
  { choice: "keep", confidence: 0.9 },
];
// The extract answer of the filter run: the answer of the quickstart stub, and two more pieces. One quotes the bracket
// line that only the filtered source has; one quotes a line that both sources have.
const BRACKET_QUOTE = "[How to run the checks]";
const extractAnswer = () => {
  const answer = JSON.parse(readFileSync(join(HERE, "stub", "extract.txt"), "utf8"));
  answer.pieces.push(
    { id: "checks-heading", text: "The checks of the project are run before a commit.", type: "fact", line: null, from: [BRACKET_QUOTE] },
    { id: "check-command", text: "npm run check runs the checks before a commit.", type: "fact", line: null, from: ["Run the checks before a commit:"] },
  );
  return JSON.stringify(answer);
};

type Check = { name: string; ok: boolean; detail?: string };
type Step = { title: string; command: string; code: number | null; stdout: string; stderr: string };
const checks: Check[] = [];
const steps: Step[] = [];
const runs: Run[] = [];
const check = (name: string, ok: boolean, detail?: string) => { checks.push({ name, ok, ...(detail && { detail }) }); process.stdout.write(`  ${ok ? "pass" : "FAIL"}: ${name}${!ok && detail ? ` (${detail})` : ""}\n`); return ok; };
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const json = (file: string): any => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined);
const filesOf = (folder: string, base = folder): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? filesOf(join(folder, entry.name), base) : [relative(base, join(folder, entry.name))])).sort();
const size = (source: { paragraphs: { text: string }[]; context?: { text: string }[] } | undefined) => !source ? 0 : [...source.paragraphs, ...source.context ?? []].reduce((sum, part) => sum + part.text.length, 0);

type Run = { root: string; home: string; data: string; project: string; handbook: string; stub: string; jevStub: string; jevKeys: string; jevRequests: string; env: NodeJS.ProcessEnv };

// One run: its own home, data folder, project, session with two more messages, and stub folders.
function newRun(name: string, jev: "stub" | "jev", rules: unknown[], extra: Record<string, string> = {}): Run {
  const root = join(ROOT, name);
  const home = join(root, "home"), project = join(home, "code", NAME);
  const run: Run = { root, home, data: join(home, ".gcontext"), project, handbook: join(project, "handbook"), stub: join(root, "stub"), jevStub: join(root, "jev-stub.json"), jevKeys: join(root, "jev-keys.txt"), jevRequests: join(root, "jev-requests.jsonl"), env: {} };
  for (const folder of [home, project, join(root, "tmp"), run.stub]) mkdirSync(folder, { recursive: true });
  cpSync(join(FIXTURE, "project"), project, { recursive: true });
  const real = realpathSync(project);
  const sessions = join(home, ".claude", "projects", real.replace(/[^a-zA-Z0-9]/g, "-"));
  mkdirSync(sessions, { recursive: true });
  const lines = read(join(FIXTURE, "session.jsonl")).replaceAll("{{project}}", JSON.stringify(real).slice(1, -1)).trim().split("\n");
  // Two more messages, chained to the last line: an agent message with Markdown, and a user message with a paste.
  const more = (template: string, n: number, content: unknown, ids: Record<string, string> = {}) => {
    const last = JSON.parse(lines[lines.length - 1]!);
    const line = JSON.parse(template);
    lines.push(JSON.stringify({ ...line, ...ids, parentUuid: last.uuid, uuid: `8${String(n).padStart(7, "0")}-4a1e-4c0b-9d2f-6b1e2a3c4d5e`,
      timestamp: new Date(Date.parse(last.timestamp) + 1000).toISOString(), message: { ...line.message, ...(line.message.id && { id: `msg_more${n}` }), content } }));
  };
  more(lines[1]!, 1, [{ type: "text", text: AGENT_MARKDOWN }], { requestId: "req_more1" });
  more(lines[0]!, 2, USER_PASTE);
  writeFileSync(join(sessions, `${SESSION}.jsonl`), lines.join("\n") + "\n");
  cpSync(join(HERE, "stub"), run.stub, { recursive: true });
  for (const [file, text] of Object.entries(extra)) writeFileSync(join(run.stub, file), text);
  writeFileSync(join(run.stub, "extract.tokens.json"), JSON.stringify({ input: 3000, cache_write: 0, cache_read: 0, output: 400 }));
  writeFileSync(run.jevStub, JSON.stringify({ rules, keys: run.jevKeys, requests: run.jevRequests }));
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|JEV_|TYPESAFE_|UV_|XDG_|FASTEMBED_|HF_|VIRTUAL_ENV$|HOME$|TMPDIR$|TZ$)/.test(key)) env[key] = value;
  Object.assign(env, {
    HOME: home, GCONTEXT_DATA_DIR: run.data, TMPDIR: join(root, "tmp"), TZ: "UTC", NO_COLOR: "1",
    UV_CACHE_DIR: join(CACHE, "uv"), UV_PYTHON_INSTALL_DIR: join(CACHE, "python"), FASTEMBED_CACHE_PATH: join(CACHE, "fastembed"), HF_HUB_DISABLE_TELEMETRY: "1",
    GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: run.stub, GCONTEXT_STUB_KEYS: join(root, "keys.txt"),
    GCONTEXT_JEV_PROVIDER: jev, ...(jev === "stub" && { GCONTEXT_JEV_STUB: run.jevStub }),
  });
  run.env = env;
  runs.push(run);
  return run;
}

// The command runs as a child that does not block this process, so the OTLP listener can answer it.
function gcontext(run: Run, title: string, words: string[]): Promise<Step> {
  const started = Date.now();
  return new Promise((done) => {
    const child = spawn(process.execPath, [join(REPO, "bin", "gcontext.js"), ...words], { cwd: run.project, env: run.env });
    let stdout = "", stderr = "";
    child.stdout.on("data", (part) => { stdout += part; });
    child.stderr.on("data", (part) => { stderr += part; });
    child.on("close", (code) => {
      const step = { title, command: `gcontext ${words.join(" ")}`, code, stdout, stderr };
      steps.push(step);
      process.stdout.write(`${run.root.split("/").pop()}: ${title}: exit ${code} (${((Date.now() - started) / 1000).toFixed(1)} s)\n`);
      done(step);
    });
  });
}

async function prepare(run: Run, capture: string) {
  // The fixed answers use the keep lines of templates/rules.md, and this proof accepts by hand: "review".
  await gcontext(run, "init", ["init", "--since", "2026-10-20", "--rules", join(REPO, "templates", "rules.md")]);
  cpSync(join(FIXTURE, "handbook-seeded"), run.handbook, { recursive: true, force: true });
  const file = join(run.data, NAME, "settings.json");
  writeFileSync(file, JSON.stringify({ ...json(file), review: true, capture }, null, 2));
  const built = await gcontext(run, "build", ["build", NAME]);
  if (built.code !== 0) throw new Error(`build failed: ${built.stdout}${built.stderr}`);
}
const captureFolder = (step: Step) => /^Capture folder: (.+)$/m.exec(step.stdout)?.[1] ?? "";
type Span = { id: string; parent_id: string | null; name: string; kind: string; status: string; attributes: Record<string, any> };
const spansOf = (dir: string): Span[] => json(join(dir, "timings.json"))?.spans ?? [];
const extractPrompt = (dir: string) => { const call = json(join(dir, "calls", "01-extract.json")) ?? {}; return { prompt: String(call.prompt ?? ""), system: String(call.system ?? "") }; };
const stageSummary = (dir: string) => JSON.stringify(json(join(dir, "trace.json")) ?? {});

// ---------- the OTLP listener (as tests/e2e/otlp.ts, with the official OTLP protos) ----------
const proto = createRequire(import.meta.url)("otlp-transformer-protobufjs/build/src/generated/root.js");
const Request = proto.opentelemetry.proto.collector.trace.v1.ExportTraceServiceRequest;
function value(any: any): unknown {
  if (!any) return undefined;
  if (any.stringValue != null) return any.stringValue;
  if (any.boolValue != null) return any.boolValue;
  if (any.intValue != null) return Number(any.intValue.toString());
  if (any.doubleValue != null) return any.doubleValue;
  return undefined;
}
type Received = { name: string; status: number; attributes: Record<string, unknown> };
const received: Received[] = [];
const server = createServer((request, response) => {
  const parts: Buffer[] = [];
  request.on("data", (part) => parts.push(part));
  request.on("end", () => {
    try {
      const message = Request.decode(Buffer.concat(parts));
      for (const block of message.resourceSpans ?? []) for (const scope of block.scopeSpans ?? []) for (const span of scope.spans ?? []) {
        received.push({ name: span.name, status: span.status?.code ?? 0, attributes: Object.fromEntries((span.attributes ?? []).map((kv: any) => [kv.key, value(kv.value)])) });
      }
    } catch { /* A body that does not decode gives no span, and the checks fail. */ }
    response.writeHead(200, { "content-type": "application/x-protobuf" }).end();
  });
});
const url = await new Promise<string>((done) => server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(server.address() as { port: number }).port}/v1/traces`)));

// ---------- 1 to 8. The filter capture ----------
{
  const run = newRun("filter", "stub", JEV_RULES, { "extract.txt": extractAnswer() });
  await prepare(run, "filter");
  run.env.GCONTEXT_OTLP_URL = url;
  const capture = await gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture);
  const full = json(join(dir, "source.json"));
  const filtered = json(join(dir, "filter", "source.json"));
  const blocks: any[] = json(join(dir, "filter", "blocks.json")) ?? [];
  const summary = json(join(dir, "filter", "summary.json")) ?? {};
  const { prompt, system } = extractPrompt(dir);
  const status = json(join(dir, "addition", "status.json")) ?? {};
  check("1. the filter capture ends with a proposal, and capture-mode.json says filter", capture.code === 0 && status.status === "proposed" && json(join(dir, "capture-mode.json"))?.mode === "filter" && !json(join(dir, "capture-mode.json"))?.note, `exit ${capture.code}, ${status.status}: ${capture.stdout.slice(0, 400)}${capture.stderr.slice(0, 400)}`);
  check("1. the extract prompt has the kept blocks and not the dropped ones", prompt.includes("npm run check") && prompt.includes("The cache folder is tmp/cache.") && !prompt.includes(DROPPED) && !prompt.includes(DONE_NOTE) && !prompt.includes(PASTE_DROPPED),
    `check ${prompt.includes("npm run check")}, dropped ${prompt.includes(DROPPED)}, done ${prompt.includes(DONE_NOTE)}, paste ${prompt.includes(PASTE_DROPPED)}`);
  check("1. the extract system text has the about of the filter", system.includes("A filter already removed most of this session."));
  const spans = spansOf(dir);
  const extractSpan = spans.find((span) => span.name === "extract window 1 of 1");
  check("1. the extract step span names the characters of the filtered source, fewer than the full source", !!filtered && extractSpan?.attributes.characters === size(filtered) && size(filtered) < size(full),
    `span ${extractSpan?.attributes.characters}, filtered ${size(filtered)}, full ${size(full)}`);
  const row = (text: string) => blocks.find((block) => block.text.includes(text));
  check("2. a block with the choice drop and P(keep) 0.35 stays", row(NEAR)?.decision === "drop" && row(NEAR)?.pKeep === 0.35 && row(NEAR)?.kept === true && prompt.includes(NEAR), JSON.stringify(row(NEAR)));
  check("2. a block with P(keep) 0.1 goes", row(DROPPED)?.kept === false && row(DROPPED)?.pKeep === 0.1, JSON.stringify(row(DROPPED)));
  const userParts = (filtered?.paragraphs ?? []).filter((part: { kind: string }) => part.kind === "user").map((part: { text: string }) => part.text);
  const fullUser = (full?.paragraphs ?? []).filter((part: { kind: string; text: string }) => part.kind === "user" && !part.text.includes("<pasted_content")).map((part: { text: string }) => part.text);
  check("3. every typed user message stays whole in the filtered source", fullUser.length === 4 && fullUser.every((text: string) => userParts.includes(text)) && prompt.includes(TYPED), `${fullUser.length} typed messages`);
  const pasted = userParts.find((text: string) => text.includes(PASTE_LEAD)) ?? "";
  check("3. a user part with a paste keeps its typed lines once and its kept pasted block, and loses the dropped one",
    pasted.split(PASTE_LEAD).length === 2 && pasted.includes(PASTE_KEPT) && pasted.includes(PASTE_AFTER) && !pasted.includes(PASTE_DROPPED), pasted);
  const markdown = (filtered?.paragraphs ?? []).find((part: { text: string }) => part.text.includes("npm run check"))?.text ?? "";
  check("1. a lead line and a table header show once in the filtered source", markdown.split("Run the checks before a commit:").length === 2 && markdown.split("| Command | Use |").length === 2 && markdown.includes("| npm run lint | the style check |"), markdown);
  check("3. no tool part reaches the filtered source", (filtered?.paragraphs ?? []).every((part: { kind: string }) => part.kind !== "tool"));
  const requests = read(run.jevRequests).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line));
  const questions = requests.flatMap((request) => Object.values(request.questions) as { instructions: string; criteria: Record<string, unknown> }[]);
  check("3. no question names a typed block of the person", questions.length > 0 && questions.every((item) => !(JSON.parse(item.instructions).kind === "user" && !JSON.parse(item.instructions).pasted)),
    `${questions.length} questions`);
  check("5. every question has keep, drop, defer, with no description", questions.every((item) => JSON.stringify(Object.keys(item.criteria)) === JSON.stringify(["keep", "drop", "defer"]) && Object.values(item.criteria).every((text) => text === null)));
  check("5. every request has 32 questions at most, and the typed lines go once in the state", requests.length > 0 && requests.every((request) => Object.keys(request.questions).length <= 32 && typeof request.state.asked === "object"));
  const step = spans.find((span) => span.name === "jev filter" && span.kind === "step");
  const calls = spans.filter((span) => span.kind === "call" && span.attributes.provider === "jev");
  check("4. timings.json has the step span jev filter with its counts", !!step && step.status === "ok" && step.attributes.blocks === blocks.length && step.attributes.kept_blocks === summary.kept_blocks && step.attributes.threshold === 0.3
    && step.attributes.source_characters_before === size(full) && step.attributes.source_characters_after === size(filtered) && step.attributes.jev_tokens > 0, JSON.stringify(step?.attributes));
  check("4. each Jev call is a call span under jev filter, with tokens", calls.length === requests.length && calls.every((span) => span.parent_id === step?.id && span.attributes.input_tokens > 0 && span.attributes.output_tokens > 0 && span.status === "ok"),
    `${calls.length} call spans, ${requests.length} requests`);
  const records = filesOf(join(dir, "jev-calls"));
  check("4. each Jev call has its record in jev-calls/", records.length === calls.length && records.every((path) => json(join(dir, "jev-calls", path))?.state === "done"), records.join(", "));
  const sentCalls = received.filter((span) => span.attributes["llm.provider"] === "typesafe");
  check("4. the Jev calls reach the OTLP listener as LLM spans with llm.provider typesafe and tokens", sentCalls.length === calls.length && sentCalls.every((span) => span.attributes["openinference.span.kind"] === "LLM" && Number(span.attributes["llm.token_count.total"]) > 0 && String(span.attributes["input.value"] ?? "").includes("keep")),
    `${sentCalls.length} sent, ${received.length} spans in all`);
  check("4. the step span jev filter reaches the OTLP listener with its counts", received.some((span) => span.name === "jev filter" && span.attributes.kept_blocks === summary.kept_blocks && Number(span.attributes.jev_tokens) > 0));
  check("6. filter/blocks.json and filter/source.json show what was dropped", blocks.length > 0 && blocks.every((block) => typeof block.kept === "boolean" && typeof block.decision === "string") && !!filtered && summary.kept_blocks > 0);
  const units = json(join(dir, "units.json")) ?? { pieces: [], discards: [] };
  const refused = units.discards.find((item: { from?: string[] }) => item.from?.includes(BRACKET_QUOTE));
  check("7. a quote of the bracket line, not in the full session, is refused with the reason of today", !units.pieces.some((piece: { id: string }) => piece.id === "checks-heading") && refused?.reason === `Refused by the gateway rules: the quote "${BRACKET_QUOTE}" is not in the session.`, JSON.stringify(refused));
  check("7. a quote that is in the full session stays a piece", units.pieces.some((piece: { id: string }) => piece.id === "check-command"));
  const keys = read(join(run.root, "keys.txt"));
  check("8. the proposal of a filter capture is the two-call proposal", json(join(dir, "addition", "measures.json"))?.path === "grouped" && /\textract\b/.test(keys) && /\tgroup\b/.test(keys) && !/\twrite\b/.test(keys));
  const measures = read(join(dir, "measures.md"));
  check("8. measures.md names the filter capture and the Jev tokens of the filter", /^Capture: filter$/m.test(measures) && new RegExp(`^Jev tokens: ${step?.attributes.jev_tokens} \\(${calls.length} calls?\\)$`, "m").test(measures), measures);
  check("1. the stage summary of the extraction names the filter", /Jev filter: \d+ of \d+ blocks kept \(P\(keep\) 0\.3 or more\), \d+ to \d+ characters/.test(stageSummary(dir)));
}

// ---------- 9. A Jev failure falls back to the full session ----------
{
  const run = newRun("filter-fails", "stub", []);
  await prepare(run, "filter");
  const capture = await gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture);
  const full = json(join(dir, "source.json"));
  const { prompt } = extractPrompt(dir);
  const reason = "The Jev filter failed (Jev stub: no fixed answer for the question";
  check("9. a Jev failure still ends with a proposal", capture.code === 0 && json(join(dir, "addition", "status.json"))?.status === "proposed", `exit ${capture.code}: ${capture.stdout.slice(0, 300)}${capture.stderr.slice(0, 300)}`);
  const extractSpan = spansOf(dir).find((span) => span.name === "extract window 1 of 1");
  check("9. the extract call gets the full session", prompt.includes(DROPPED) && prompt.includes(DONE_NOTE) && extractSpan?.attributes.characters === size(full), `span ${extractSpan?.attributes.characters}, full ${size(full)}`);
  check("9. the note says why: stage summary, capture-mode.json, measures.md, command output", stageSummary(dir).includes(reason) && json(join(dir, "capture-mode.json"))?.mode === "filter" && String(json(join(dir, "capture-mode.json"))?.note).startsWith(reason)
    && read(join(dir, "measures.md")).includes(reason) && capture.stdout.includes(reason), json(join(dir, "capture-mode.json"))?.note);
  const spans = spansOf(dir);
  const failedCall = spans.find((span) => span.kind === "call" && span.attributes.provider === "jev");
  check("9. the failed Jev call keeps its error span and its failed record", failedCall?.status === "error" && spans.find((span) => span.name === "jev filter")?.status === "error"
    && filesOf(join(dir, "jev-calls")).some((path) => json(join(dir, "jev-calls", path))?.state === "failed") && !!json(join(dir, "filter", "summary.json"))?.error, JSON.stringify(failedCall));
}

// ---------- 10. "capture": "two-calls" never calls Jev ----------
{
  const run = newRun("two-calls", "stub", JEV_RULES);
  await prepare(run, "two-calls");
  const capture = await gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture);
  check("10. capture two-calls makes no Jev call and no filter folder", capture.code === 0 && json(join(dir, "capture-mode.json"))?.mode === "two-calls" && !existsSync(run.jevKeys)
    && !existsSync(join(dir, "filter")) && !existsSync(join(dir, "jev-calls")) && !spansOf(dir).some((span) => span.name === "jev filter"), `exit ${capture.code}`);
}

// ---------- 11. No Jev key ----------
{
  const run = newRun("no-key", "jev", []);
  await prepare(run, "filter");
  const capture = await gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture);
  const message = "The Jev key is missing (JEV_API_KEY or TYPESAFE_API_KEY), so this capture used the two-call capture.";
  check("11. a filter handbook with no Jev key uses the two-call capture and says so", capture.code === 0 && json(join(dir, "capture-mode.json"))?.mode === "two-calls" && capture.stdout.includes(message)
    && stageSummary(dir).includes(message) && !existsSync(join(dir, "filter")) && json(join(dir, "addition", "status.json"))?.status === "proposed", `exit ${capture.code}`);
}

// ---------- 12. A request of the owner ----------
{
  const run = newRun("request", "stub", JEV_RULES);
  await prepare(run, "filter");
  for (const key of Object.keys(process.env)) if (/^(GCONTEXT_|JEV_|TYPESAFE_|ANTHROPIC_)/.test(key)) delete process.env[key];
  Object.assign(process.env, run.env);
  writeFileSync(join(run.stub, "request.txt"), JSON.stringify({ operations: [], summary: "Nothing to change." }));
  const { workspaceAction } = await import("../../viewer/server/actions.js");
  const { pendingTraces } = await import("../../src/gateway/timings.js");
  const act = async (action: string, body: object): Promise<any> => { try { return await workspaceAction(action, body); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; } };
  const asked = await act("request-create", { instance: NAME, text: "Add to the handbook: the harbor list is in data/harbors.json." });
  const reply = await act("capture", { instance: NAME, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  await pendingTraces();
  const dir = reply.dir ?? "";
  check("12. a request of the owner makes no Jev call and has no filter folder", !!dir && existsSync(join(dir, "request.json")) && !existsSync(run.jevKeys) && !existsSync(join(dir, "filter")) && !existsSync(join(dir, "jev-calls")),
    `${asked.error ?? ""} ${reply.error ?? ""} ${dir}`);
}

server.close();

// ---------- 13. No paid call ----------
check("13. no run had a Jev key, an Anthropic key, or a model runner other than the stub", runs.length === 5 && runs.every((run) => run.env.GCONTEXT_MODEL_PROVIDER === "stub" && !Object.keys(run.env).some((key) => /^(JEV_API_KEY|TYPESAFE_API_KEY|ANTHROPIC_API_KEY)$/.test(key))));

// ---------- The artifact ----------
const failed = checks.filter((item) => !item.ok);
const fence = (text: string) => `\`\`\`\n${text.replaceAll(ROOT, "<run>").trimEnd()}\n\`\`\``;
const artifact = [
  "# The filter capture proof",
  "",
  `Run: ${new Date().toISOString()}. ${checks.length - failed.length} of ${checks.length} checks pass. No model call and no Jev network call: the model runner and the Jev provider are stubs, and the OTLP server is a local listener.`,
  "",
  "## Checks",
  "",
  ...checks.map((item) => `- ${item.ok ? "pass" : "FAIL"}: ${item.name}${item.detail && !item.ok ? ` (${item.detail})` : ""}`),
  "",
  "## Commands",
  "",
  ...steps.filter((step) => step.title !== "init" && step.title !== "build").flatMap((step) => [`### ${step.command} (exit ${step.code})`, "", fence(`${step.stdout}${step.stderr ? `\n${step.stderr}` : ""}`), ""]),
].join("\n");
mkdirSync(dirname(ARTIFACT), { recursive: true });
writeFileSync(ARTIFACT, `${artifact}\n`);
process.stdout.write(`${checks.length - failed.length} of ${checks.length} checks pass. Artifact: ${relative(REPO, ARTIFACT)}. Run folder: ${ROOT}\n`);
process.exit(failed.length ? 1 : 0);
