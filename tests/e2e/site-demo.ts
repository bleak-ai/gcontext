import { makeTempRun } from "./tmp-run.mjs";
// The demo data of the gcontext.ai screenshots. Not a proof: it seeds a temporary folder with the demo project "tides",
// starts the real viewer on it, prints one line SITE_DEMO {...} with the address of each screen, and stays alive until
// SIGTERM. The site repo drives it (gcontext-site/scripts/screenshots.mjs).
//
//   node --import tsx tests/e2e/site-demo.ts [--port=4391] [--seed]
//
// No model call. The project screen data comes from the real health tool with the fake claude binary
// (health/test/fake-claude.mjs) and answers that this file writes. The handbook capture runs with the stub runner.
// HOME, GCONTEXT_DATA_DIR, CONTEXT_HEALTH_HOME and the handbooks folder are all in the temporary folder: nothing is
// written in ~/.gcontext, ~/gcontext-handbooks, or a real project.
//
// The project: the Problems fixture of project-screen-parts (problems-fixture.ts, the rule answers of problems-view.ts),
// plus two older sessions for the intents, an analysis for the intents and the Map, one applied fix, three tests run
// on the files before and after the fix, and one recorded check run. The score and the counts come from the product
// code: nothing here types a score.
// The handbook "tides" has two captures, and two sessions of Claude Code that Review links to the Problems of the
// project (one with nothing added, one Not captured), so its Problems tab has data. The handbook is the docs folder of
// the project, so the Files page shows the problems of its files and a paragraph that a change of today added.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";
import { B, C, D, NOTES_B, TELLS_B, toldProject, writeSession, FILES } from "./project-screen-parts/problems-fixture.js";
import type { Ctx } from "./project-screen-parts/context.js";

const portArg = process.argv.find((arg) => arg.startsWith("--port="));
const port = Number(portArg?.slice("--port=".length) ?? 4391);
const repo = resolve(".");
const run = makeTempRun("gcontext-site-demo-");
const home = join(run, "home"), health = join(run, "health"), answers = join(run, "answers"), callLog = join(run, "calls.jsonl");
const data = join(run, "gcontext"), books = join(run, "handbooks"), replies = join(run, "replies");
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
for (const name of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"]) delete process.env[name];
Object.assign(process.env, {
  HOME: home, GCONTEXT_DATA_DIR: data, GCONTEXT_HANDBOOKS_DIR: books, CONTEXT_HEALTH_HOME: health, GCONTEXT_HEALTH_TOOL: join(repo, "health"),
  CONTEXT_HEALTH_CLAUDE_BIN: join(repo, "health", "test", "fake-claude.mjs"), CONTEXT_HEALTH_FAKE_ANSWERS: answers, CONTEXT_HEALTH_FAKE_LOG: callLog,
  CONTEXT_HEALTH_FAKE_JUDGE_STRICT: "1", GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: join(run, "model-calls.txt"),
  GCONTEXT_NO_OPEN: "1", GCONTEXT_SWEEP_MS: "100000000000", UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed"),
});
for (const folder of [home, health, answers, data, books]) mkdirSync(folder, { recursive: true });
writeFileSync(callLog, "");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const log = (text: string) => process.stderr.write(`site-demo: ${text}\n`);
const cli = join(repo, "health", "bin", "context-health.mjs");
const cmd = (...args: string[]) => {
  const out = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: process.env });
  let value: any = null;
  try { value = JSON.parse(out.stdout.trim().split("\n").at(-1) ?? ""); } catch { /* no JSON */ }
  return { status: out.status, value, stderr: out.stderr };
};
const answer = (file: string, value: unknown) => writeFileSync(join(answers, file), JSON.stringify(value));
const fake = (task: string, table: Record<string, unknown>) => { answer(`${task}.json`, table); writeFileSync(join(answers, `${task}.json.used`), "{}"); };
const calls = () => readFileSync(callLog, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { stdin: string });

const { workspaceAction } = await import("../../viewer/server/actions.js");
const act = async (action: string, body: object): Promise<any> => workspaceAction(action, body);
const waitJob = async (project: string) => { for (let n = 0; n < 600; n += 1) { const job = await act("screen-job", { project }); if (job?.state !== "running") return job; await new Promise((done) => setTimeout(done, 100)); } return null; };

// ---------- the project "tides" ----------
const ctx = { run, health, answers, cmd } as unknown as Ctx;
const p = toldProject(ctx, "demo");
// Two older sessions, where the person says the same rule twice: the intents and the example of the site.
const E = "eeeeeeee-0000-0000-0000-000000000000", F = "ffffffff-0000-0000-0000-000000000000";
writeSession(home, p.root, E, [
  { at: "2026-11-20T10:00:00.000Z", user: "How do I run the pipeline here?" }, { at: "2026-11-20T10:00:20.000Z", read: "docs/run.md" },
  { at: "2026-11-20T10:00:40.000Z", agent: "I run it with pip." }, { at: "2026-11-20T10:01:30.000Z", user: "No, always use uv run for Python, never pip." },
  { at: "2026-11-20T10:02:00.000Z", agent: "Done." }, { at: "2026-11-20T10:03:00.000Z", user: "Thanks, that works." }]);
writeSession(home, p.root, F, [
  { at: "2026-11-22T10:00:00.000Z", user: "Run the pipeline for Lisbon." }, { at: "2026-11-22T10:00:20.000Z", read: "docs/run.md" },
  { at: "2026-11-22T10:00:40.000Z", agent: "Running python pipeline.py lisbon." }, { at: "2026-11-22T10:01:30.000Z", user: "Use uv run, not python directly." },
  { at: "2026-11-22T10:02:00.000Z", agent: "Done." }, { at: "2026-11-22T10:03:00.000Z", user: "Good." }]);

// Each session file gets the time of its last record, so no session looks open.
const sessionFolder = join(home, ".claude", "projects", p.root.replace(/[^A-Za-z0-9]/g, "-"));
for (const name of readdirSync(sessionFolder)) {
  const last = readFileSync(join(sessionFolder, name), "utf8").trim().split("\n").map((line) => JSON.parse(line).timestamp as string).sort().at(-1)!;
  utimesSync(join(sessionFolder, name), new Date(last), new Date(last));
}

// The analysis, for the intents and the Map. The first run fails the recurring call on purpose, so its input gives the
// numbers of the moments; the second run gets the answer (as in tests/e2e/project-screen.ts).
const fix = (message: number, quote: string, text: string) => ({ message, quote, text, cause: "missing-context" });
answer(`${E}.intents.json`, { result: { intents: [{ start: 1, goal: "Know how to run the pipeline", corrections: [fix(2, "always use uv run for Python, never pip", "Python runs with uv run")] }] }, total_cost_usd: 0 });
answer(`${F}.intents.json`, { result: { intents: [{ start: 1, goal: "Run the pipeline for Lisbon", corrections: [fix(2, "Use uv run, not python directly", "Python runs with uv run")] }] }, total_cost_usd: 0 });
answer(`${B}.intents.json`, { result: { intents: [{ start: 1, goal: "Run the pipeline for Madrid", corrections: [fix(2, "run one city with make run-city, it is in the docs", "One city runs with make run-city"), fix(4, "The tests run with uv run pytest now, not npm test", "The tests run with uv run pytest")] }] }, total_cost_usd: 0 });
answer(`${C}.intents.json`, { result: { intents: [{ start: 1, goal: "Read the run docs", corrections: [] }] }, total_cost_usd: 0 });
answer(`${D}.intents.json`, { result: { intents: [{ start: 1, goal: "Deploy the site", corrections: [fix(2, "We deploy on Fridays only", "Deploys happen on Fridays only")] }] }, total_cost_usd: 0 });
const A = `${"a".repeat(8)}-0000-0000-0000-000000000000`;
answer(`${A}.intents.json`, { result: { intents: [{ start: 1, goal: "Add how to run one city to the run docs", corrections: [] }] }, total_cost_usd: 0 });
const analyse = () => spawnSync(process.execPath, [cli, p.root, "--no-open", "--ignore", "none", "--intents"], { encoding: "utf8", env: process.env });
answer("recurring-intents.json", { exit: 1, stderr: "fake failure" });
analyse();
const input = calls().filter((call) => call.stdin.startsWith("context-health recurring-intents ")).at(-1)?.stdin ?? "";
const momentLines = input.split("\n").filter((line) => /^\d+\. /.test(line));
const m = (piece: string) => Number(momentLines.find((line) => line.includes(piece))?.split(".")[0] ?? -1);
const moments = (...pieces: string[]) => pieces.map(m).filter((n) => n >= 0);
answer("recurring-intents.json", { result: { project: "A pipeline that reads tide tables for each city.", intents: [
  { id: "new", name: "How to run Python here", meaning: "Python runs with uv run, never pip or python.", group: "know-how",
    moments: moments("always use uv run", "Use uv run, not python", "Know how to run the pipeline"), change: [], home: ["CLAUDE.md"] },
  { id: "new", name: "How to run one city", meaning: "One city runs with make run-city.", group: "know-how",
    moments: moments("run one city with make run-city", "read: docs/run.md"), change: [], home: ["docs/run.md"] },
  { id: "new", name: "How the tests run", meaning: "The tests run with uv run pytest.", group: "know-how",
    moments: moments("uv run pytest"), change: [], home: ["docs/testing.md"] },
  { id: "new", name: "When to deploy", meaning: "Deploys happen on Fridays only.", group: "knowledge",
    moments: moments("We deploy on Fridays only"), change: [], home: [] },
] }, total_cost_usd: 0 });
const analysed = analyse();
log(`analysis ${analysed.status}, ${momentLines.length} moments`);

// The told check and the rule check, as problems-view.ts writes them.
answer(`${B}.told-tells.json`, { result: TELLS_B });
answer(`${B}.told-notes.json`, { result: NOTES_B });
for (const id of [C, D, E, F, A]) answer(`${id}.told-tells.json`, { result: { messages: [{ id: "u2", tells: "no", why: "no fact" }] } });
const told = cmd("told", p.root, "--yes");
log(`told ${told.status} ${told.stderr.trim().split("\n").at(-1) ?? ""}`);
mkdirSync(join(p.dir, "rule-check"), { recursive: true });
// The rule check of each session with two or more typed messages: the uv rule broken in E (pip), F and B (python),
// obeyed in C and D. The start time is the time of the first record of the session.
const firstAt = (id: string) => readFileSync(join(sessionFolder, `${id}.jsonl`), "utf8").split("\n")[0]!.match(/"timestamp":"([^"]+)"/)![1]!;
for (const [id, times, quote] of [[E, 1, "pip install -r requirements.txt"], [F, 1, "python pipeline.py lisbon"], [B, 2, "python pipeline.py madrid"], [C, 0, ""], [D, 0, ""]] as const) {
  const value = { sessionId: id, startedAt: firstAt(id), key: "demo", at: firstAt(id), model: "sonnet", ok: true, tokens: 10, rules: [
    times ? { file: "CLAUDE.md", line: 3, rule: "Run Python with uv run", verdict: "broken", times, evidence: [{ step: "S2", quote }],
      why: "The agent ran Python without uv run.", title: "Ran python instead of uv run", sharper: "Run every Python command with uv run, never python or pip.", text: "- Run Python with uv run." }
      : { file: "CLAUDE.md", line: 3, rule: "Run Python with uv run", verdict: "obeyed", times: 1, evidence: [], text: "- Run Python with uv run." },
    { file: "CLAUDE.md", line: 4, rule: "Read the docs first", verdict: "obeyed", times: 1, evidence: [], text: "- Read [the docs](docs/index.md) first." }] };
  writeFileSync(join(p.dir, "rule-check", `${id}.json`), JSON.stringify(value));
}

const key = p.key;
const screen = async () => act("screen", { project: key });
const s0 = await screen();
log(`score ${s0?.problems?.score?.value}, ${s0?.problems?.list?.length} problems, ${s0?.intents?.list?.length} intents`);

// ---------- one applied fix: Apply saves the files from before and after it as two versions ----------
const S = B.slice(0, 8), F3 = `told:${S}:f3`, F4 = `told:${S}:f4`;
log(`problems: ${(s0?.problems?.list ?? []).map((row: { id: string; kind: string }) => `${row.kind} ${row.id}`).join(" | ")}`);
const RULE = (s0?.problems?.list ?? []).find((row: { id: string; kind: string }) => row.kind === "ignored" && row.id.startsWith("rule:"))?.id ?? "rule:CLAUDE.md:3";
const applied = await act("screen-problem-apply", { project: key, id: F3, new: "Run the tests with uv run pytest." }).catch((error) => ({ error: String(error) }));
if (applied?.error) log(`apply: ${applied.error}`);

// ---------- three tests: Suggest tests and Keep (as project-screen-parts/tests-data.ts), then a run ----------
// The fake generator suggests them, the fake find agent answers, and a strict judge marks the points.
const healthModule = (file: string) => import(pathToFileURL(join(repo, "health/src", file)).href);
const { sessionSummary } = await healthModule("ui/map-generator.mjs");
const { readReportSource } = await healthModule("ui/version-review.mjs");
const groups = sessionSummary(readReportSource({ dir: p.dir, root: p.root }).report).groups as Array<{ work: string }>;
const work = (groups.find((group) => /pipeline|city|Madrid/i.test(group.work)) ?? groups[0])?.work as string;
const base = { part: "Pipeline", work, otherSources: [], outdated: "", inContext: true, need: "The agent runs the pipeline the wrong way.", searched: [], conflict: "" };
const how = { ...base, kind: "how", question: "Which command runs the whole pipeline?", answer: "make run.", points: ["make run"],
  evidence: [{ point: 0, path: "docs/run.md", quote: "Run the pipeline with make run." }], quote: "Run the pipeline with make run.", source: "docs/run.md" };
const fact = { ...base, kind: "overview", question: "Which sources may the pipeline use?", answer: "Public records only.", points: ["public records"],
  evidence: [{ point: 0, path: "docs/sources.md", quote: "The pipeline uses public records only." }], quote: "The pipeline uses public records only.", source: "docs/sources.md" };
// The agent misses this one: it answers with the old command of an older copy of the docs.
const gap = { ...base, kind: "how", question: "Which command runs the tests?", answer: "uv run pytest.", points: ["uv run pytest"],
  evidence: [{ point: 0, path: "docs/testing.md", quote: "Run the tests with uv run pytest." }], quote: "Run the tests with uv run pytest.", source: "docs/testing.md" };
fake("context-health-map-questions-v3", { "*": [{ result: { parts: ["Pipeline"], questions: [how, fact, gap], corrections: [] }, modelUsage: { "claude-opus": {} } },
  { result: { drop: [], add: [], corrections: [] }, modelUsage: { "claude-opus": {} } }] });
await act("screen-tests-suggest", { project: key, confirmed: true }).catch((error) => log(`suggest: ${error}`));
const suggested = await waitJob(key);
if (suggested?.state !== "done") log(`suggest: ${suggested?.error ?? suggested?.state}`);
const review = await act("screen-tests-draft", { project: key }).catch((error) => ({ error: String(error) }));
log(`candidates: ${(review?.candidates ?? []).map((c: { question: string; state: string; reason?: string }) => `${c.state} ${c.question.slice(0, 30)} ${c.reason ?? ""}`).join(" | ")}`);
const ids = (review?.candidates ?? []).filter((c: { state: string }) => c.state === "available").map((c: { id: string }) => c.id);
const kept = await act("screen-tests-keep", { project: key, batchId: review?.batchId, candidates: ids }).catch((error) => ({ error: String(error) }));
if (kept?.error) log(`keep: ${kept.error}`);
const usage = { input_tokens: 1800, cache_creation_input_tokens: 600, cache_read_input_tokens: 14000, output_tokens: 240 };
const judge = (quote: string, path: string) => ({ result: { marks: [{ point: 0, stated: !!quote, answerSpan: "", support: quote ? [{ block: `${path}:1`, quote }] : [] }],
  answerContradicts: false, usesOldAnswer: false, unsupportedClaim: null, conflicts: [] } });
// The tests command: missed on the files from before the fix (the agent finds the old npm test), found after it.
fake("context-health-test-points-v2", { [how.question]: judge(how.quote, "docs/run.md"), [fact.question]: judge(fact.quote, "docs/sources.md"), [gap.question]: [judge("", ""), judge(gap.quote, "docs/testing.md")] });
fake("context-health-test-answer-v2", {
  [how.question]: { result: { answer: how.answer, citations: [{ path: "docs/run.md", quote: how.quote }] }, steps: [{ tool: "Read", path: "docs/index.md" }, { tool: "Read", path: "docs/run.md" }], usage, modelUsage: { "claude-sonnet": {} } },
  [fact.question]: { result: { answer: fact.answer, citations: [{ path: "docs/sources.md", quote: fact.quote }] }, steps: [{ tool: "Read", path: "docs/index.md" }, { tool: "Read", path: "docs/sources.md" }], usage, modelUsage: { "claude-sonnet": {} } },
  [gap.question]: [{ result: { answer: "npm test.", citations: [{ path: "docs/testing.md", quote: "Run the tests with npm test." }] }, steps: [{ tool: "Read", path: "docs/index.md" }, { tool: "Read", path: "docs/testing.md" }], usage, modelUsage: { "claude-sonnet": {} } },
    { result: { answer: gap.answer, citations: [{ path: "docs/testing.md", quote: gap.quote }] }, steps: [{ tool: "Read", path: "docs/index.md" }, { tool: "Read", path: "docs/testing.md" }], usage, modelUsage: { "claude-sonnet": {} } }],
});
let s = await screen();
const before = applied?.applied?.parentId as string | undefined, after = applied?.applied?.versionId as string | undefined;
for (const versionId of [before, after]) for (const test of s?.tests?.list ?? []) {
  await act("screen-questions-run", { project: key, ...(versionId ? { versionId } : {}), questionId: test.id, expect: 1, confirmed: true }).catch((error) => log(`run: ${error}`));
  const job = await waitJob(key);
  if (job?.state !== "done") log(`test run of "${test.question}": ${job?.error ?? job?.state}`);
}
// The automatic check of the finished sessions, recorded as the check queue records a run: each session checked,
// about 3 model calls each (manual/cost-and-privacy.md). The answers of those calls are the files above.
const { finishNotes, beginCheck, endCheck, readCheckQueue } = await healthModule("check-queue.mjs");
// A finished note for each session with two or more typed messages, as src/local/finished.ts writes it when a
// session ends; gcontext was set up on 1 Nov, before every demo session.
writeFileSync(join(p.dir, "check-queue.json"), JSON.stringify({ ...readCheckQueue(p.dir), baseline: "2026-11-01T00:00:00.000Z", older: {} }));
for (const name of readdirSync(sessionFolder)) {
  const file = join(sessionFolder, name), text = readFileSync(file, "utf8");
  if ((text.match(/"promptSource":"typed"/g) ?? []).length < 2) continue;
  const stat = statSync(file);
  write(join(p.dir, "finished", name.replace(/\.jsonl$/, ".json")), JSON.stringify({ sessionId: name.replace(/\.jsonl$/, ""), host: "claude", file, reason: "ended",
    finishedAt: new Date(stat.mtimeMs).toISOString(), size: stat.size, mtime: stat.mtimeMs }));
}
const notes = finishNotes(p.dir);
if (notes.length) {
  const checkRun = beginCheck(p.dir, notes, "ended");
  endCheck(p.dir, checkRun, notes, { states: Object.fromEntries(notes.map((note: { sessionId: string }) => [note.sessionId, "checked"])) }, { total: notes.length * 3, model: "sonnet" });
}
writeFileSync(join(p.dir, "check-queue.json"), JSON.stringify({ ...readCheckQueue(p.dir), older: {} }));
log(`check: ${notes.length} finished sessions marked checked`);
s = await screen();
const versions = (s?.versions?.list ?? []) as Array<{ id: string; draft?: boolean }>;
const intentId = s?.intents?.list?.[0]?.id ?? "";
const explained = (s?.problems?.list ?? []).find((row: { id: string; kind: string; status: string }) => row.kind === "you-explained" && row.status !== "waiting")?.id ?? F4;
const testId = (s?.tests?.list ?? []).find((test: { question: string }) => test.question === gap.question)?.id ?? "";
log(`unchecked ${s?.problems?.unchecked} recheck ${s?.score?.recheck?.sessions} pending ${s?.check?.pending}`);
log(`after: score ${s?.problems?.score?.value}, ${versions.length} versions, ${s?.tests?.list?.length} tests, fix ${applied?.error ? "failed" : "applied"}`);

// ---------- the handbook "tides", with two captures (as tests/e2e/viewer-look.ts) ----------
let change = "";
try {
  const { createHandbook } = await import("../../viewer/server/create.js");
  const { writePackage } = await import("../../src/readers/package/write.js");
  const { instancePaths } = await import("../../src/gateway/state/paths.js");
  createHandbook({ name: "tides", purpose: "keep what a later session needs to build the tides pipeline", start: "coding", clients: ["curl"] });
  // The handbook belongs to the demo project, as gcontext setup links them: the registration of the project folder
  // names the handbook (src/local/registry.ts). Without it the handbook pages know no project, and the sidebar there
  // has only the items of a handbook.
  const { registration, record } = await import("../../src/local/registry.js");
  record(join(registration(p.root), "project.json"), { project: p.root, name: "tides", phase: "active", since: new Date(Date.now() - 86_400_000).toISOString(),
    session: "", host: "claude", yesAt: "", mode: "full", checks: 0, rounds: 0, preset: "code-repo" });
  const settingsFile = join(instancePaths("tides").root, "settings.json");
  // The handbook is the docs folder of the project, as a handbook that lives in its project folder: the saved problems
  // that point to docs/run.md and docs/testing.md then point to files of the handbook, so the Files page shows them. The
  // files of the new handbook join the docs, and a file of the docs with the same name stays.
  const docs = join(p.root, "docs"), made = JSON.parse(readFileSync(settingsFile, "utf8")).handbook as string;
  cpSync(made, docs, { recursive: true, force: false, errorOnExist: false });
  write(settingsFile, `${JSON.stringify({ ...JSON.parse(readFileSync(settingsFile, "utf8")), handbook: docs, since: new Date(Date.now() - 86_400_000).toISOString(), review: false }, null, 2)}\n`);
  // The docs hold facts, so a capture needs the first fact index. The index by code makes no model call.
  await act("index-build", { instance: "tides", confirmed: true });
  write(join(instancePaths("tides").root, "agents", "notes.json"), `${JSON.stringify({ schema: 2, id: "notes", label: "Claude Code", client: "curl", does: "send" }, null, 2)}\n`);
  cpSync(join(repo, "tests/e2e/stub"), replies, { recursive: true });
  const stub = (quote: string, piece: string, file: string, line: string) => {
    write(join(replies, "extract.txt"), JSON.stringify({ pieces: [{ id: "piece", text: piece, type: "technical-decision", line: "technical-decision", from: [quote] }], discards: [] }));
    write(join(replies, "group.txt"), JSON.stringify({ operations: [{ op: "add", file, text: line, pieces: ["piece"] }], pieces: { piece } }));
  };
  const minutes = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
  let count = 0;
  const session = async (title: string, parts: string[], ago: number) => {
    const id = `demo-${++count}`;
    await writePackage(instancePaths("tides").text, { schema: 1, handbook: "tides", session: id, agent: { name: "notes" }, sentAt: minutes(ago), startedAt: minutes(ago + 20), title,
      ended: true, quietMinutes: 30, parts: parts.map((text, i) => ({ text, origin: "text", at: minutes(ago + 20 - i * 5) })) });
    return id;
  };
  const capture = async (id: string) => {
    const row = (await act("records", { instance: "tides" }) as Array<{ name: string; input: string; path: string }>).find((item) => item.name === id)!;
    const view = await act("preview", { instance: "tides", input: row.input, path: row.path });
    const reply = await act("capture", { instance: "tides", input: row.input, path: row.path, revision: view.revision, confirmed: true });
    if (!reply.dir || reply.error) throw new Error(`capture ${id}: ${reply.error ?? "no folder"}`);
    return reply.dir as string;
  };
  const q1 = "We keep the tide cache for 6 hours, because the starter plan allows 500 requests a day.";
  const first = await session("Tide cache for the starter plan", ["How long do we keep the tides of a harbor?", q1], 300);
  stub(q1, "The pipeline keeps the tides of each harbor in a cache for 6 hours: the starter plan allows 500 requests a day.", "sources.md",
    "- The pipeline keeps the tides of each harbor in a cache for 6 hours (the starter plan allows 500 requests a day).");
  await act("addition-accept", { instance: "tides", dir: await capture(first) });
  const q2 = "One city runs with make run-city CITY=<name>. Never run the whole list by hand.";
  const second = await session("Run one city", ["How do I run only Madrid?", q2], 40);
  stub(q2, "One city runs with make run-city CITY=<name>; the whole list is never run by hand.", "run.md",
    "- One city runs with `make run-city CITY=<name>`. Never run the whole list by hand.");
  const dir = await capture(second);
  write(join(dir, "automatic.json"), `${JSON.stringify({ reason: "ended", agent: "notes", mark: "demo", at: new Date().toISOString() })}\n`);
  await act("addition-accept", { instance: "tides", dir });
  change = dir.split("/").at(-1) ?? "";
  // Two sessions of Claude Code in the project folder, as the hooks of gcontext setup leave them (src/local): the package
  // in the inbox, then a result for Madrid (session B: gcontext added nothing) and an end that failed eight times for
  // Lisbon (session F: Not captured, so it is to do). Review links each one to its session of Claude Code, so its
  // Problems tab shows the saved problems of that session.
  const lane = registration(p.root), inbox = join(instancePaths("tides").root, "inbox");
  const R1 = "0b0b0b0b-0000-4000-8000-000000000001", R2 = "0f0f0f0f-0000-4000-8000-000000000002";
  const claudeSession = async (id: string, title: string, parts: string[], ago: number) => writePackage(inbox, { schema: 1, handbook: "tides", session: id, agent: { name: "notes" },
    sentAt: minutes(ago), startedAt: minutes(ago + 20), title, ended: true, quietMinutes: 30, parts: parts.map((text, i) => ({ text, origin: "text", at: minutes(ago + 20 - i * 5) })) });
  await claudeSession(R1, "Run the pipeline for Madrid", ["Run the pipeline for Madrid.", "No, run one city with make run-city, it is in the docs.", "The tests run with uv run pytest now, not npm test."], 90);
  write(join(lane, "results", `${R1}.json`), JSON.stringify({ id: R1, host: "claude", session: B, title: "Run the pipeline for Madrid", time: minutes(90), capture: `${R1}/capture-demo`, items: [], left: [] }));
  await claudeSession(R2, "Run the pipeline for Lisbon", ["Run the pipeline for Lisbon.", "Use uv run, not python directly."], 25);
  write(join(lane, "queue", `${R2}.json`), JSON.stringify({ host: "claude", session: F, id: R2, time: minutes(25), start: minutes(45), error: "The model did not answer.", attempts: 8,
    parts: [{ text: "Run the pipeline for Lisbon.", origin: "text", at: minutes(45) }] }));
} catch (error) {
  log(`handbook: ${String(error)}`);
}

const shots = {
  problems: `#/project/${encodeURIComponent(key)}/problems`,
  proof: `#/project/${encodeURIComponent(key)}/problems/${encodeURIComponent(explained)}`,
  waiting: `#/project/${encodeURIComponent(key)}/problems/${encodeURIComponent(F3)}`,
  fix: `#/project/${encodeURIComponent(key)}/problems?fix=${encodeURIComponent(RULE)}`,
  intents: `#/project/${encodeURIComponent(key)}/i/${encodeURIComponent(intentId)}`,
  tests: `#/project/${encodeURIComponent(key)}/tests`,
  versions: before && after ? `#/project/${encodeURIComponent(key)}/versions/compare/${before}/${after}` : `#/project/${encodeURIComponent(key)}/versions`,
  map: `#/project/${encodeURIComponent(key)}/lanes`,
  sessions: `#/project/${encodeURIComponent(key)}/sessions`,
  handbook: "#/home/tides",
};
const facts = { key, score: s?.problems?.score?.value ?? null, problems: s?.problems?.list?.length ?? 0, sessions: s?.sessions?.list?.length ?? 0, change, run,
  modelCalls: calls().length };

if (process.argv.includes("--seed")) { console.log(`SITE_DEMO ${JSON.stringify({ url: null, shots, facts })}`); process.exit(0); }

// ---------- the viewer ----------
// In this process, so the fake answers and the temporary folders are the same. fs.allow adds the real folder of
// node_modules: in a git worktree it can be a link to the main checkout, and the fonts of the viewer live there.
const { createServer } = await import("vite");
const viewer = await createServer({ configFile: join(repo, "viewer", "vite.config.ts"), root: join(repo, "viewer"), logLevel: "error", cacheDir: join(run, "vite-cache"),
  server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [repo, realpathSync(join(repo, "node_modules")), realpathSync(join(repo, "viewer"))] } } });
await viewer.listen();
const url = `http://127.0.0.1:${port}`;
console.log(`SITE_DEMO ${JSON.stringify({ url, shots, facts })}`);
const stop = () => { void viewer.close().finally(() => process.exit(0)); };
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
