import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the project screen (viewer/server/screen.ts, viewer/src/screen/, health/src/screen*.mjs): the four most
// important flows, on a small project with its own git repository in a temporary folder. It makes no model call: the
// analysis runs with the fake claude binary (health/test/fake-claude.mjs) and answers that this file writes.
//
// The ways the screen can fail, written before the code. Each one is a check.
//   1. Open the screen: `context-health screen` misses a key of ScreenData, or the `screen` action of the real route
//      does not answer it (wrong project key, the tool not found, an error text instead of the data).
//   2. Open an intent: the saved recurring answer does not reach the screen; a moment has no date or no session id;
//      the intents view does not draw the name, "asked in N sessions", or the dated quotes of the person.
//   3. Write a fix: `screen-apply` does not change the file, writes another line, saves no new version, or the
//      problem stays open instead of moving to "Fixed, waiting to see".
//   4. Compare two versions: `screen-version-diff` lists a file that did not change, or wrong line counts; a draft from
//      `screen-version-new` changes a file of the project.
//   5. Run one test: `screen-questions-run` with a questionId runs every test, or none, or takes a test id that is not
//      saved; a second run of the same test adds a result instead of replacing it; the opened test draws no button
//      "Run this test" or "Run again" with its cost. The result does not keep its recorded call (run id and call id);
//      the opened test draws no link "See the trace", or draws it for a result with no
//      recorded call; the route of the recorded runs does not answer the run, or the page of agent-trace for that run,
//      or it answers a Host that is not this machine. While a test runs, the job does not carry the id of its recorded
//      run, the Tests view draws no "Watch it live" or a link to another run, or the page of that run does not answer.
//   6. Test on two versions, then compare: a run on version B writes over or drops the results of version A, or runs
//      on the wrong version; Compare shows a test whose result is the same, leaves out one that differs, counts only
//      some tests in its totals, breaks the "better" rule (a pass beats a miss, else 15 percent fewer tokens), or
//      ignores the pair in its address. Use this version deletes a file, writes a file the confirm did not show, or
//      the problem whose fix the version holds leaves every list instead of "Fixed, waiting to see".
//   7. A rendered text has an en dash or an em dash.
//
//
// After section 7, each part of tests/e2e/project-screen-parts/ runs in the order of PARTS, with the context of
// project-screen-parts/context.ts. A part that has no file yet runs no check.
//
//   npm run e2e:project-screen                   writes tests/e2e/artifacts/project-screen.md. Exit 0 only when every check passes.
//   npm run e2e:project-screen -- --only=<part>  the setup, sections 1 to 7 and that part. It writes no artifact.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { act, createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import type { Ctx, Part } from "./project-screen-parts/context.js";

// The parts, in the order they run. Each one is tests/e2e/project-screen-parts/<name>.ts.
const PARTS = ["store", "engine", "view-list", "view-page", "tests-data", "expected", "fix", "view-expected", "view-fix", "flow", "problems-facts", "problems-told", "problems-score", "problems-view", "problems-fix", "problems-rewrite", "problems-confirm"];
// Left out since the Problems view (slice 4 of .handoff/problems-build-plan.md) replaced the Score tab: score-sources,
// score-view, score-actions, score-flow. Their files stay until slice 8 removes them.
const onlyArg = process.argv.slice(2).find((arg) => arg.startsWith("--only="));
const only = onlyArg ? onlyArg.slice("--only=".length) : null;
if (only !== null && !PARTS.includes(only)) {
  console.error(`Unknown part "${only}". The parts: ${PARTS.join(", ")}.`);
  process.exit(2);
}

const repo = resolve(".");
const run = makeTempRun("gcontext-project-screen-");
const project = join(run, "tides"), home = join(run, "home"), health = join(run, "health"), answers = join(run, "answers");
const callLog = join(run, "calls.jsonl");
// No model call and no real folder: every place the tools write is in the temporary folder.
for (const name of ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "CLAUDE_CODE_OAUTH_TOKEN"]) delete process.env[name];
Object.assign(process.env, {
  HOME: home, GCONTEXT_DATA_DIR: join(run, "gcontext"), CONTEXT_HEALTH_HOME: health, GCONTEXT_HEALTH_TOOL: join(repo, "health"),
  CONTEXT_HEALTH_CLAUDE_BIN: join(repo, "health", "test", "fake-claude.mjs"), CONTEXT_HEALTH_FAKE_ANSWERS: answers, CONTEXT_HEALTH_FAKE_LOG: callLog,
});
for (const folder of [home, health, answers, join(run, "gcontext")]) mkdirSync(folder, { recursive: true });
writeFileSync(callLog, "");
const cli = join(repo, "health", "bin", "context-health.mjs");

let failed = 0;
const lines: string[] = ["# Proof of the project screen", "",
  "No model call. A small project with its own git repository, three sessions, and the fake claude binary with answers that the proof writes, all in a temporary folder.", ""];
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed += 1; lines.push(`- ${ok ? "ok" : "FAILED"}: ${name}${detail ? ` (${detail})` : ""}`); console.log(`${ok ? "ok    " : "FAILED"} ${name}${detail ? ` (${detail})` : ""}`); };
const section = (title: string) => { lines.push("", `## ${title}`, ""); console.log(`\n${title}`); };

// ---------- the project, its git repository, and its sessions ----------
const files: Record<string, string> = {
  "CLAUDE.md": "# Tides\n\n- Run Python with uv run.\n- Read [the docs](docs/index.md) first.\n",
  "docs/index.md": "# Docs\n\n- [How to run](run.md)\n",
  "docs/run.md": "# Run\n\nRun the pipeline with make run.\n",
  "pipeline/METHOD.md": "# Method\n\nThe sources and the steps.\n",
};
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
for (const [name, text] of Object.entries(files)) write(join(project, name), text);
const git = (...args: string[]) => execFileSync("git", ["-C", project, ...args], { encoding: "utf8" });
git("init", "-q"); git("add", "-A"); git("-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start");

// One session file in the Claude folder of the temporary home. items: { user }, { agent }, { read: <project path> }.
type Item = { user?: string; agent?: string; read?: string };
function writeSession(sessionId: string, start: string, items: Item[]) {
  const base = { isSidechain: false, userType: "external", cwd: project, sessionId, version: "2.1.300", gitBranch: "main", entrypoint: "cli" };
  const usage = { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 };
  let k = 0;
  const rec = (extra: object) => { k += 1; return { ...base, uuid: `${sessionId.slice(0, 8)}-${k}`, timestamp: new Date(Date.parse(start) + k * 1000).toISOString(), ...extra }; };
  const records: object[] = [];
  for (const item of items) {
    if (item.user != null) records.push(rec({ type: "user", message: { role: "user", content: item.user }, promptSource: "typed", origin: { kind: "human" } }));
    if (item.agent != null) records.push(rec({ type: "assistant", message: { id: `msg_${k}`, role: "assistant", model: "claude-test", content: [{ type: "text", text: item.agent }], usage } }));
    if (item.read != null) {
      const toolId = `toolu_${sessionId.slice(0, 8)}_${k}`;
      records.push(rec({ type: "assistant", message: { id: `msg_${k}`, role: "assistant", model: "claude-test", content: [{ type: "tool_use", id: toolId, name: "Read", input: { file_path: join(project, item.read) } }], usage } }));
      records.push(rec({ type: "user", message: { role: "user", content: [{ tool_use_id: toolId, type: "tool_result", content: files[item.read] ?? "text" }] } }));
    }
  }
  write(join(home, ".claude", "projects", project.replace(/[^A-Za-z0-9]/g, "-"), `${sessionId}.jsonl`), `${records.map((record) => JSON.stringify(record)).join("\n")}\n`);
}
const answer = (name: string, result: unknown) => writeFileSync(join(answers, name), JSON.stringify({ result, total_cost_usd: 0 }));
const fix = (message: number, quote: string, text: string) => ({ message, quote, text, cause: "missing-context" });
const id = (n: string) => `000000${n}-0000-0000-0000-000000000000`;
const U1 = id("a1"), U2 = id("a2"), U3 = id("a3");
writeSession(U1, "2026-11-20T10:00:00.000Z", [{ user: "How do I run the pipeline here?" }, { read: "docs/run.md" }, { agent: "I run it with pip." },
  { user: "No, always use uv run for Python, never pip." }, { agent: "Done." }, { user: "Thanks, that works." }]);
answer(`${U1}.intents.json`, { intents: [{ start: 1, goal: "Know how to run the pipeline", corrections: [fix(2, "always use uv run for Python, never pip", "Python runs with uv run")] }] });
writeSession(U2, "2026-11-22T10:00:00.000Z", [{ user: "Run the pipeline for Madrid." }, { read: "docs/run.md" }, { agent: "Running python." },
  { user: "Use uv run, not python directly." }, { agent: "Done." }, { user: "Good." }]);
answer(`${U2}.intents.json`, { intents: [{ start: 1, goal: "Run the pipeline for Madrid", corrections: [fix(2, "Use uv run, not python directly", "Python runs with uv run")] }] });
writeSession(U3, "2026-11-24T10:00:00.000Z", [{ user: "What does METHOD.md say about sources?" }, { read: "pipeline/METHOD.md" }, { agent: "Any source." },
  { user: "No, sources are only public records." }, { agent: "Noted." }, { user: "Good." }]);
answer(`${U3}.intents.json`, { intents: [{ start: 1, goal: "Know which sources the pipeline uses", corrections: [fix(2, "sources are only public records", "The pipeline uses public records only")] }] });

// ---------- the analysis, with the fake claude ----------
// The first run fails the recurring call on purpose, so its input gives the numbers of the moments. The second run gets
// the answer, and the report keeps it: that is the cached recurring answer the screen reads.
const analyse = () => spawnSync(process.execPath, [cli, project, "--no-open", "--ignore", "none", "--intents"], { encoding: "utf8", env: process.env });
writeFileSync(join(answers, "recurring-intents.json"), JSON.stringify({ exit: 1, stderr: "fake failure" }));
const probe = analyse();
const calls = () => readFileSync(callLog, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line) as { argv: string[]; cwd: string; stdin: string });
const input = calls().filter((call) => call.stdin.startsWith("context-health recurring-intents ")).at(-1)?.stdin ?? "";
const momentLines = input.split("\n").filter((line) => /^\d+\. /.test(line));
const m = (piece: string) => Number(momentLines.find((line) => line.includes(piece))?.split(".")[0] ?? -1);
answer("recurring-intents.json", { project: "A pipeline that reads tide tables.", intents: [
  { id: "new", name: "How to run Python here", meaning: "Python runs with uv run, never pip.", group: "know-how",
    moments: [m("always use uv run"), m("Use uv run, not python"), m("Know how to run the pipeline")], change: [], home: ["docs/run.md"] },
] });
const analysed = analyse();

// The saved rule check of one session, as `context-health rules` writes it: two rules of CLAUDE.md were broken.
const key = `tides-${createHash("sha256").update(project).digest("hex").slice(0, 6)}`;
const SESSION = "b1b1b1b1-0000-0000-0000-000000000000";
write(join(health, key, "rule-check", `${SESSION}.json`), JSON.stringify({ sessionId: SESSION, startedAt: "2026-11-25T10:00:00.000Z",
  key: "fixture", at: "2026-11-25T11:00:00.000Z", model: "sonnet", ok: true, tokens: 10, rules: [
    { file: "CLAUDE.md", line: 3, rule: "Run Python with uv run", verdict: "broken", times: 1, evidence: [{ step: "S1", quote: "pip install tides" }],
      why: "The agent ran pip instead of uv run. It read the rule first.", sharper: "Run every Python command with uv run, never pip.", text: "- Run Python with uv run." },
    { file: "CLAUDE.md", line: 4, rule: "Read the docs first", verdict: "broken", times: 1, evidence: [{ step: "S2", quote: "cat docs/run.md" }],
      why: "The agent opened run.md before the index.", sharper: "Open docs/index.md before any other file.", text: "- Read [the docs](docs/index.md) first." }] }));

// ---------- the real route ----------
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");
const handler = workspaceRoute(repo, { run: (action: string, body: unknown) => workspaceAction(action, body) }) as unknown as (req: unknown, res: unknown) => Promise<void>;
const post = (action: string, body: unknown) => new Promise<{ status: number; body: any }>((done) => {
  const chunks: string[] = [];
  const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: "POST", url: `/workspace/${action}`, headers: { host: "127.0.0.1", "content-type": "application/json" } });
  const res = { statusCode: 0, setHeader() {}, writeHead(status: number) { this.statusCode = status; return this; }, write(text: string) { chunks.push(String(text)); }, end(text?: string) { if (text) chunks.push(String(text)); let value: unknown = null; try { value = JSON.parse(chunks.join("")); } catch { /* not JSON */ } done({ status: this.statusCode, body: value }); } };
  void handler(req, res);
});
// A GET through the same route, for the recorded runs of a project (viewer/server/trace.ts).
const get = (path: string, host = "127.0.0.1", origin?: string) => new Promise<{ status: number; type: string; text: string }>((done) => {
  const chunks: string[] = [];
  const headers: Record<string, string> = {};
  const req = { method: "GET", url: path, headers: { host, origin }, on() { return req; } };
  const res = { statusCode: 0, setHeader(name: string, value: string) { headers[name.toLowerCase()] = String(value); },
    writeHead(status: number, head: Record<string, string> = {}) { this.statusCode = status; for (const [name, value] of Object.entries(head)) headers[name.toLowerCase()] = String(value); return this; },
    write(text: string) { chunks.push(String(text)); return true; }, end(text?: string) { if (text) chunks.push(String(text)); done({ status: this.statusCode, type: headers["content-type"] ?? "", text: chunks.join("") }); } };
  void handler(req, res);
});
const cmd = (...args: string[]) => {
  const out = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", env: process.env });
  let value: any = null;
  try { value = JSON.parse(out.stdout.trim().split("\n").at(-1) ?? ""); } catch { /* no JSON */ }
  return { status: out.status, value, stderr: out.stderr };
};
// Waits until the job of the project is no longer running, and gives the job.
const waitJob = async (projectKey = key) => { for (let n = 0; n < 600; n += 1) { const job = (await post("screen-job", { project: projectKey })).body; if (job?.state !== "running") return job; await new Promise((done) => setTimeout(done, 100)); } return null; };
// Every file of the project with its text, and the git status, to prove what changed.
function snapshot() {
  const all: Record<string, string> = {};
  const walk = (dir: string) => { for (const name of readdirSync(dir)) { if (name === ".git") continue; const full = join(dir, name); if (statSync(full).isDirectory()) walk(full); else all[relative(project, full)] = readFileSync(full, "utf8"); } };
  walk(project);
  return JSON.stringify({ all, status: git("status", "--porcelain", "--untracked-files=all") });
}
const rendered: Array<{ name: string; html: string }> = [];
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&quot;/g, "\"").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const vite = await createServer({ ...(await import("../../viewer/vite.config.js")).default, root: join(repo, "viewer"), configFile: false, cacheDir: join(run, "vite-cache"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const screenModule = await vite.ssrLoadModule("/src/screen/index.tsx");
  const draw = (data: unknown, place: Record<string, string> = {}) => renderToStaticMarkup(h(screenModule.ProjectScreenView, { project: key, route: { screen: "project", key, ...place }, initial: data }));

  // ---------- 1. open the project screen ----------
  section("1. Open the project screen");
  check("The analysis with the fake claude ran and saved its report", probe.status === 0 && analysed.status === 0 && momentLines.length > 0, `${probe.status} ${analysed.status}, ${momentLines.length} moments in the input`);
  const KEYS = ["name", "root", "key", "project", "intents", "problems", "oldProblems", "tests", "versions", "map", "score", "sessions", "check"];
  const s0 = cmd("screen", project);
  check("`context-health screen` gives every key of ScreenData", s0.status === 0 && KEYS.every((name) => s0.value && Object.hasOwn(s0.value, name)), KEYS.filter((name) => !s0.value || !Object.hasOwn(s0.value, name)).join(", ") || s0.stderr.trim().split("\n").at(-1));
  check("Its parts have their keys", JSON.stringify(Object.keys(s0.value?.problems ?? {})) === JSON.stringify(["list", "dismissed", "counts", "score", "unchecked"])
    && JSON.stringify(Object.keys(s0.value?.oldProblems ?? {})) === JSON.stringify(["open", "fixed", "works", "dismissed"])
    && JSON.stringify(Object.keys(s0.value?.tests ?? {})) === JSON.stringify(["list", "problem", "suggest"])
    && JSON.stringify(Object.keys(s0.value?.versions ?? {})) === JSON.stringify(["list", "inHandbook", "changed"])
    && JSON.stringify(Object.keys(s0.value?.sessions ?? {})) === JSON.stringify(["list", "you", "agents"]));
  const viaRoute = await post("screen", { project: key });
  check("The `screen` action through the real route answers the same data, with the edition and the job", viaRoute.status === 200 && KEYS.every((name) => Object.hasOwn(viaRoute.body ?? {}, name))
    && viaRoute.body?.key === key && viaRoute.body?.edition === "basic" && viaRoute.body?.job === null && viaRoute.body?.intents?.list?.length === s0.value?.intents?.list?.length,
    `${viaRoute.status}${viaRoute.body?.error ? ` ${viaRoute.body.error}` : ""}`);

  const checkStates = [
    { name: "up to date", check: { on: true, last: { at: "2026-12-05T14:23:00.000Z", sessions: [U3], title: "Know which sources the pipeline uses", calls: { check: 4, capture: 2, total: 6 }, model: "sonnet" }, running: null, waiting: 0, failed: null, older: { count: 0, calls: 0, model: "sonnet" } }, words: ["Last check:", "6 model calls", "on"] },
    { name: "running", check: { on: true, last: null, running: { sessions: ["Fix the map legend"], done: 1, total: 2, traceRunId: "run-check" }, waiting: 0, failed: null, older: { count: 0, calls: 0, model: "sonnet" } }, words: ["Checking the session \"Fix the map legend\" now, 1 of 2", "Watch it live", "on"] },
    { name: "open", check: { on: true, last: null, running: null, waiting: 1, failed: null, older: { count: 0, calls: 0, model: "sonnet" } }, words: ["1 session is still open", "30 minutes", "on"] },
    { name: "failed", check: { on: true, last: null, running: null, waiting: 0, failed: { session: U3, title: "Know which sources the pipeline uses", at: "2026-12-05T14:23:00.000Z", sentence: "The model stopped.", tries: 3 }, older: { count: 0, calls: 0, model: "sonnet" } }, words: ["failed", "Retry", "About 3 model calls"] },
    { name: "off", check: { on: false, last: null, running: null, waiting: 0, failed: null, older: { count: 0, calls: 0, model: "sonnet" } }, words: ["off", "Turn on", "No session was checked yet"] },
    { name: "older", check: { on: true, last: null, running: null, waiting: 0, failed: null, older: { count: 5, calls: 15, model: "sonnet" } }, words: ["5 older sessions were never read", "15 model calls", "Read them"] },
    { name: "never", check: { on: true, last: null, running: null, waiting: 0, failed: null, older: { count: 0, calls: 0, model: "sonnet" } }, words: ["No session was checked yet", "Check now", "on"] },
  ];
  const emptyScore = { ...viaRoute.body, problems: { ...viaRoute.body.problems, score: null } };
  const starting = { ...viaRoute.body.check, running: { traceRunId: null } };
  let startingText = "";
  // The check status is on Home (#/project/<key>), the first page of a project.
  try { startingText = text(draw({ ...emptyScore, check: starting })); } catch (error) { startingText = String(error); }
  check("Review 1: a run before its first session renders a startup status", startingText.includes("Starting the check."), startingText.includes("TypeError") ? startingText : "");
  const emptyText = text(draw(emptyScore));
  check("Review 9: the empty score explains the automatic check", emptyText.includes("No score yet.") && !emptyText.includes("Check again"));
  const queuedText = text(draw({ ...emptyScore, check: { ...starting, running: null, pending: 2 } }));
  check("Review 3: finished sessions waiting for a check have their own count", queuedText.includes("2 finished sessions are waiting for a check."));
  const retryText = text(draw({ ...emptyScore, check: { ...viaRoute.body.check,
    failed: { title: "Test", sentence: "The check stopped.", tries: 3, count: 2 } } }));
  check("Review 4: Retry names the calls for both failed sessions", retryText.includes("About 6 model calls"));
  for (const state of checkStates) {
    const report = state.name === "never" || state.name === "off" ? emptyScore : viaRoute.body;
    const html = draw({ ...report, check: state.check });
    rendered.push({ name: `check status, ${state.name}`, html });
    const shown = text(html);
    check(`Home draws the check status ${state.name}`, state.words.every((word) => shown.includes(word)), `${state.words.filter((word) => !shown.includes(word)).join(", ")} in: ${shown.slice(shown.indexOf("Checks"), shown.indexOf("Checks") + 200)}`);
    check(`The check status ${state.name} has no price or old check prompt`, !shown.includes("$") && !/Check \d+ sessions/.test(shown) && !shown.includes("Check again"));
  }

  // ---------- 2. open an intent ----------
  section("2. Open an intent");
  const intent = viaRoute.body?.intents?.list?.[0];
  check("The cached recurring answer reaches the screen: status ok, one intent", viaRoute.body?.intents?.status === "ok" && viaRoute.body?.intents?.list?.length === 1 && intent?.name === "How to run Python here", `${viaRoute.body?.intents?.status} ${intent?.name}`);
  const asked = (intent?.moments ?? []).filter((moment: { kind: string }) => moment.kind !== "read");
  check("Each moment of the person has its date and its session id", asked.length === 3 && asked.every((moment: { at: string | null; sessionId: string | null }) => /^2026-11-2\dT/.test(moment.at ?? "") && [U1, U2].includes(moment.sessionId ?? "")),
    asked.map((moment: { at: string; sessionId: string }) => `${moment.at?.slice(0, 10)} ${moment.sessionId?.slice(0, 8)}`).join(", "));
  check("The intent counts its sessions", intent?.sessions === 2, String(intent?.sessions));
  const intentsPage = draw(viaRoute.body, { open: intent?.id ?? "" });
  rendered.push({ name: "intents, the intent open", html: intentsPage });
  const quotes = [...intentsPage.matchAll(/<li><a class="ps-date"[^>]*>([^<]+)<\/a><a href="([^"]+)"><q>([^<]+)<\/q>/g)].map((match) => ({ day: match[1] ?? "", href: match[2] ?? "", quote: match[3] ?? "" }));
  check("The intents view draws the name and \"asked in 2 sessions\"", intentsPage.includes("How to run Python here") && intentsPage.includes("asked in 2 sessions"));
  check("The open intent draws the dated quotes of the person, each opening its session", quotes.length === 3 && quotes.some((quote) => quote.day === "20 Nov" && quote.quote === "always use uv run for Python, never pip")
    && quotes.some((quote) => quote.day === "22 Nov") && quotes.every((quote) => [U1, U2].some((id) => quote.href.includes(id))),
    quotes.map((quote) => `${quote.day}: ${quote.quote}`).join(" | "));

  // ---------- 3. write a fix ----------
  section("3. Write a fix");
  const RULE = "rule:CLAUDE.md:4";
  const problem = viaRoute.body?.oldProblems?.open?.find((item: { id: string }) => item.id === RULE);
  check("The broken rule is an open problem with a known diff", problem?.fix?.how === "diff" && typeof problem?.fix?.diff === "string", problem ? problem.fix?.how : "no problem");
  const versionsBefore = viaRoute.body?.versions?.list?.length ?? 0;
  const applied = await post("screen-apply", { project: key, id: RULE, shown: problem?.fix?.diff });
  const claude = readFileSync(join(project, "CLAUDE.md"), "utf8");
  check("`screen-apply` writes the sharper rule in the file of the project, and only that line", applied.status === 200 && /^- Open docs\/index\.md before any other file\.$/m.test(claude)
    && claude.includes("- Run Python with uv run.") && !claude.includes("- Read [the docs](docs/index.md) first."), `${applied.status}${applied.body?.error ? ` ${applied.body.error}` : ""}`);
  const s1 = await post("screen", { project: key });
  const made = s1.body?.versions?.list?.find((version: { id: string }) => version.id === applied.body?.applied?.versionId);
  check("It saves a new version with the fix, and that version is in the handbook", s1.body?.versions?.list?.length > versionsBefore && JSON.stringify(made?.fixes?.map((item: { id: string }) => item.id)) === JSON.stringify([RULE]) && s1.body?.versions?.inHandbook === made?.id,
    `${versionsBefore} to ${s1.body?.versions?.list?.length} versions`);
  check("The problem moves to \"Fixed, waiting to see\"", !s1.body?.oldProblems?.open?.some((item: { id: string }) => item.id === RULE) && s1.body?.oldProblems?.fixed?.some((item: { id: string }) => item.id === RULE));
  const problemsPage = draw(s1.body, { tab: "problems", open: RULE });
  rendered.push({ name: "problems after the fix", html: problemsPage });
  // The Problems page shows the rule written by the old fix as waiting: its line moved to the new text. The address of
  // the row opens the table on its filter, Fixed, waiting, and its side panel.
  const waitingRow = s1.body?.problems?.list?.find((item: { id: string }) => item.id === RULE);
  const waitingTr = problemsPage.match(new RegExp(`<tr[^>]*data-problem="${RULE.replace(/[.:]/g, "\\$&")}"[\\s\\S]*?</tr>`))?.[0] ?? "";
  check("The Problems page draws the fixed rule as Fixed, waiting, on that filter, and the address of the fixed problem opens its panel", waitingRow?.status === "waiting"
    && problemsPage.includes('data-filter="waiting"') && waitingTr.includes('data-status="waiting"') && text(waitingTr).endsWith("Fixed, waiting")
    && problemsPage.includes(`data-problem-panel="${RULE}"`) && problemsPage.includes(`data-ev="${RULE}"`), waitingRow ? `${waitingRow.title}, ${waitingRow.status}, ${text(waitingTr)}` : "no row");

  // ---------- 4. compare two versions ----------
  section("4. Compare two versions");
  const OTHER = "rule:CLAUDE.md:3";
  const before = snapshot();
  const draft = await post("screen-version-new", { project: key, name: "Draft with the uv rule", fixes: [OTHER] });
  check("`screen-version-new` saves a draft and changes no file of the project", draft.status === 200 && typeof draft.body?.versionId === "string" && snapshot() === before, `${draft.status}${draft.body?.error ? ` ${draft.body.error}` : ""}`);
  const diff = await post("screen-version-diff", { project: key, a: made?.id, b: draft.body?.versionId });
  check("`screen-version-diff` between the two saved versions gives only the changed file, with its line counts", diff.status === 200
    && JSON.stringify(diff.body?.changes) === JSON.stringify([{ path: "CLAUDE.md", kind: "edited", add: 1, rm: 1 }]), JSON.stringify(diff.body?.changes ?? diff.body));
  const same = await post("screen-version-diff", { project: key, a: "handbook", b: made?.id });
  check("A version against the files it holds has no change", same.status === 200 && Array.isArray(same.body?.changes) && same.body.changes.length === 0, JSON.stringify(same.body?.changes ?? same.body));
  const s2 = await post("screen", { project: key });
  const firstVersions = draw({ ...s2.body, versions: { list: [], inHandbook: null, changed: true } }, { tab: "versions" });
  check("Before the first version, the page offers to make one without claiming an earlier change", firstVersions.includes("No saved version yet") && firstVersions.includes("Make a draft from fixes") && firstVersions.includes(">Problems</a>") && !firstVersions.includes("changed since"));
  const versionsPage = draw(s2.body, { tab: "versions" });
  const draftRow = draw(s2.body, { tab: "versions", open: draft.body.versionId });
  check("The changed file in the draft opens the draft Map",
    draftRow.includes(`href="#/project/${encodeURIComponent(key)}/lanes?file=CLAUDE.md&amp;v=${draft.body.versionId}"`));
  const changedPage = draw({ ...s2.body, versions: { ...s2.body.versions, changed: true,
    list: s2.body.versions.list.map((version: { id: string }) => version.id === s2.body.versions.inHandbook ? { ...version, name: "Working base" } : version),
  } }, { tab: "versions" });
  check("With unsaved changes, Versions names the working base", text(changedPage).includes("changed since Working base. Those changes are not saved as a version yet."));
  rendered.push({ name: "versions with the draft", html: versionsPage });
  check("The Versions view lists the draft", versionsPage.includes("Draft with the uv rule"));

  // ---------- 5. run one test ----------
  section("5. Run one test");
  const ONE = "Fixture judged: complete", OTHER_TEST = "Fixture judged: gap";
  const added = [await post("screen-question-add", { project: key, question: ONE, expected: "From the stable branch." }),
    await post("screen-question-add", { project: key, question: OTHER_TEST, expected: "Nothing." })];
  const s3 = await post("screen", { project: key });
  const on = s3.body?.versions?.inHandbook as string | undefined;
  const testOf = (data: any, question: string) => data?.tests?.list?.find((test: { question: string }) => test.question === question);
  const one = testOf(s3.body, ONE), other = testOf(s3.body, OTHER_TEST);
  check("Two tests are added, with no result on the version in the handbook", added.every((item) => item.status === 200) && !!on && !!one && !!other && !one.results?.[on] && !other.results?.[on],
    added.map((item) => item.body?.error ?? item.status).join(", "));
  const openPage = draw(s3.body, { tab: "tests", open: one?.id ?? "" });
  rendered.push({ name: "tests, one test open", html: openPage });
  check("The opened test draws the button \"Run this test\" with its calls, 1 to 7 model calls", /data-run-one="[^"]+"/.test(openPage) && text(openPage).includes("Run this test 1 to 7 model calls (Sonnet)."));
  const wrong = await post("screen-questions-run", { project: key, versionId: on, questionId: "not-a-test", expect: 1, confirmed: true });
  const gone = await post("screen-questions-run", { project: key, versionId: on, questionId: "00000000-0000-0000-0000-00000000dead", expect: 1, confirmed: true });
  const goneJob = await waitJob();
  check("A test id that is not valid, or not saved, runs nothing", wrong.status !== 200 && goneJob?.state === "failed" && /not saved any more/.test(goneJob?.error ?? ""), `${wrong.body?.error ?? wrong.status}; ${goneJob?.error ?? goneJob?.state}`);
  const callsBefore = calls().length;
  const ran = await post("screen-questions-run", { project: key, versionId: on, questionId: one?.id, expect: 1, confirmed: true });
  const ranJob = await waitJob();
  const s4 = await post("screen", { project: key });
  const oneAfter = testOf(s4.body, ONE)?.results?.[on ?? ""], otherAfter = testOf(s4.body, OTHER_TEST)?.results?.[on ?? ""];
  check("Running one test with the fake model gives a result for that test only, and the other test stays without a result", ran.status === 200 && ranJob?.state === "done" && !!oneAfter && !otherAfter && calls().length > callsBefore,
    `${ran.body?.error ?? ranJob?.error ?? ranJob?.state}, ${oneAfter?.verdict ?? "no result"} and ${otherAfter?.verdict ?? "no result"}, ${calls().length - callsBefore} fake calls`);
  const againPage = draw(s4.body, { tab: "tests", open: one?.id ?? "" });
  rendered.push({ name: "tests, a run test open", html: againPage });
  // What the agent did: the result keeps the first model call of the test in its recorded run.
  const trace = oneAfter?.trace as { runId: string; callId: string } | null | undefined;
  const base = `/workspace/trace/${encodeURIComponent(key)}`;
  const recorded = trace ? await get(`${base}/runs/${encodeURIComponent(trace.runId)}`) : null;
  let recordedRun: any = null;
  try { recordedRun = recorded && JSON.parse(recorded.text); } catch { /* not JSON */ }
  const recordedCall = recordedRun?.items?.find((item: { kind: string; id: string }) => item.kind === "call" && item.id === trace?.callId);
  check("The result keeps its recorded run and call, and the route of the recorded runs answers that run with that call", !!trace?.runId && !!trace?.callId && recorded?.status === 200 && !!recordedCall,
    `${trace ? `${trace.runId} ${trace.callId}` : "no trace"}, ${recorded?.status ?? "no request"}, ${recordedCall?.label ?? "no call"}`);
  const tab = `${base}/view/${encodeURIComponent(trace?.runId ?? "")}?call=${encodeURIComponent(trace?.callId ?? "")}`;
  const tabLink = againPage.match(/<a [^>]*data-trace-tab=""[^>]*>See the trace ↗<\/a>/)?.[0] ?? "";
  check("The opened test draws one link \"See the trace\" to the page of agent-trace for that run and call, and no viewer inside the page", !text(againPage).includes("See what the agent did") && !againPage.includes("data-trace-show")
    && tabLink.includes(`href="${tab.replace(/&/g, "&amp;")}"`) && tabLink.includes('target="_blank"') && tabLink.includes('rel="noopener"'), tabLink || "no link");
  const page = await get(tab);
  check("The page of that run answers through the viewer route: HTML with only the viewer of agent-trace", page.status === 200 && page.type.startsWith("text/html") && page.text.includes("createElement('agent-trace')") && page.text.includes(`${base}/viewer.js`),
    `${page.status} ${page.type}`);
  const bundle = await get(base + "/viewer.js");
  check("The trace page loads the installed viewer module", bundle.status === 200 && bundle.type.includes("javascript") && bundle.text.includes("customElements.define"));
  const retryBundle = await get(base + "/viewer.js?retry=1");
  check("Reopening the live trace can request the viewer again", retryBundle.status === 200 && retryBundle.type.includes("javascript") && retryBundle.text === bundle.text);
  // Execute the returned page against the call rows from the recorded run, without a browser.
  let selected = "", scrolled = "", onRender = () => {};
  const root = { getElementById(id: string) {
    const call = recordedRun?.items.find((item: { kind: string; id: string }) => item.kind === "call" && "call-" + item.id === id);
    if (!call) return null;
    return { querySelector: () => ({ getAttribute: () => "false", click: () => { selected = call.id; } }),
      scrollIntoView: () => { scrolled = call.id; } };
  } };
  const element = { src: "", run: "", shadowRoot: root };
  const script = page.text.match(/<script type="module">\s*import "[^"]+\/viewer\.js";([\s\S]*?)<\/script>/)?.[1];
  if (script) runInNewContext(script, {
    location: new URL(tab, "http://localhost"), URLSearchParams,
    document: { createElement: () => element, body: { append: () => onRender() } },
    MutationObserver: class {
      constructor(readonly callback: () => void) {}
      observe() { onRender = this.callback; }
      disconnect() {}
    },
  });
  check("The page opens the saved run and expands and scrolls to the saved call", !!trace && element.src === base &&
    element.run === trace.runId && selected === trace.callId && scrolled === trace.callId);
  const far = await get(tab, "example.com");
  check("The route of the recorded runs refuses a Host that is not this machine", far.status === 403, String(far.status));
  const crossOrigin = await get(tab, "127.0.0.1", "https://example.com");
  check("The trace page refuses a foreign Origin", crossOrigin.status === 403, String(crossOrigin.status));
  const otherOpen = draw(s4.body, { tab: "tests", open: other?.id ?? "" });
  const untraced = structuredClone(s4.body);
  for (const test of untraced?.tests?.list ?? []) for (const result of Object.values(test.results ?? {}) as Array<{ trace: unknown }>) result.trace = null;
  const oldPage = draw(untraced, { tab: "tests", open: one?.id ?? "" });
  check("A test with no result, or a result saved with no recorded call, draws no link", !text(otherOpen).includes("See the trace") && !otherOpen.includes("data-trace-tab")
    && !text(oldPage).includes("See the trace") && !oldPage.includes("data-trace-tab") && text(oldPage).includes("Run again"));
  check("With a result on the version, the button says \"Run again\"", text(againPage).includes("Run again 1 to 7 model calls (Sonnet)."));
  await new Promise((done) => setTimeout(done, 20));
  // This run is slow on purpose (the fake model waits 2.5 seconds), to look at it while it goes on.
  const control = join(run, "fake-control.json");
  writeFileSync(control, JSON.stringify({ pauseBenchmark: 2500 }));
  process.env.CONTEXT_HEALTH_FAKE_CONTROL = control;
  const again = await post("screen-questions-run", { project: key, versionId: on, questionId: one?.id, expect: 1, confirmed: true });
  let liveJob: any = null;
  for (let n = 0; n < 100 && !liveJob?.traceRunId && liveJob?.state !== "done"; n += 1) { liveJob = (await post("screen-job", { project: key })).body; if (!liveJob?.traceRunId) await new Promise((done) => setTimeout(done, 50)); }
  const liveRunId = liveJob?.traceRunId as string | undefined;
  const sLive = await post("screen", { project: key });
  const livePage = draw(sLive.body, { tab: "tests", open: one?.id ?? "" });
  rendered.push({ name: "tests, a test running", html: livePage });
  const liveTab = `${base}/view/${encodeURIComponent(liveRunId ?? "")}`;
  const liveLink = livePage.match(/<a [^>]*data-live-tab=""[^>]*>Open in a new tab<\/a>/)?.[0] ?? "";
  check("While the test runs, the job carries the id of its recorded run, and the screen data too", liveJob?.state === "running" && /^[0-9a-f-]{36}$/.test(liveRunId ?? "") && sLive.body?.job?.traceRunId === liveRunId,
    `${liveJob?.state ?? "no job"}, ${liveRunId ?? "no id"}`);
  check("While the test runs, the Tests view draws \"Watch it live\" and \"Open in a new tab\" to the page of that run", text(livePage).includes("Watch it live") && livePage.includes(`data-live-trace="${liveRunId}"`)
    && liveLink.includes(`href="${liveTab}"`) && liveLink.includes('target="_blank"'), liveLink || "no link");
  const livePageAnswer = await get(liveTab);
  const liveRun = await get(`${base}/runs/${encodeURIComponent(liveRunId ?? "")}`);
  let liveRecorded: any = null;
  try { liveRecorded = JSON.parse(liveRun.text); } catch { /* not JSON */ }
  check("While the test runs, the page of that run answers 200, and the run is recorded and not ended yet", livePageAnswer.status === 200 && livePageAnswer.type.startsWith("text/html") && liveRun.status === 200 && !liveRecorded?.endedAt,
    `${livePageAnswer.status}, ${liveRun.status}, ended ${liveRecorded?.endedAt ?? "no"}`);
  const againJob = await waitJob();
  writeFileSync(control, "{}");
  const sEnded = await post("screen", { project: key });
  const endedPage = draw(sEnded.body, { tab: "tests", open: one?.id ?? "" });
  check("When the run ends, the job has no run id, the live links leave the page, and the new result keeps that same run", againJob?.traceRunId === null && !endedPage.includes("data-live-trace")
    && testOf(sEnded.body, ONE)?.results?.[on ?? ""]?.trace?.runId === liveRunId, `${againJob?.traceRunId}, ${testOf(sEnded.body, ONE)?.results?.[on ?? ""]?.trace?.runId ?? "no trace"}`);
  const s5 = await post("screen", { project: key });
  const oneLast = testOf(s5.body, ONE)?.results?.[on ?? ""];
  check("Run again replaces the result of that test, and the other test still has no result", again.status === 200 && againJob?.state === "done" && !!oneLast && !!oneAfter && oneLast.at > oneAfter.at
    && !testOf(s5.body, OTHER_TEST)?.results?.[on ?? ""] && s5.body?.tests?.list?.length === 2,
    `${again.body?.error ?? againJob?.error ?? againJob?.state}, ${oneLast?.verdict ?? "no result"}, ${oneAfter?.at} to ${oneLast?.at}`);

  // ---------- 6. test on version A, test on version B, compare ----------
  section("6. Test on two versions and compare");
  const A = on ?? "", B = draft.body?.versionId as string;
  const resultsOf = (data: any, id: string) => Object.fromEntries((data?.tests?.list ?? []).map((test: any) => [test.question, test.results?.[id] ?? null]));
  const runAll = async (versionId: string, expect: number) => {
    const sent = await post("screen-questions-run", { project: key, versionId, expect, confirmed: true });
    const job = await waitJob();
    return `${sent.status}${sent.body?.error ? ` ${sent.body.error}` : ""}, ${job?.error ?? job?.state}`;
  };
  const onA = await runAll(A, 1);
  const s6 = await post("screen", { project: key });
  const aBefore = resultsOf(s6.body, A);
  check("Run all on version A runs the test with no result there, so both tests have a result on A, and none on B", Object.values(aBefore).every(Boolean) && Object.values(resultsOf(s6.body, B)).every((result) => !result), onA);
  const onB = await runAll(B, 2);
  const s7 = await post("screen", { project: key });
  const aAfter = resultsOf(s7.body, A), bAfter = resultsOf(s7.body, B);
  check("Run all on version B gives a result for each test on B, and the results on A stay as they were", Object.values(bAfter).length === 2 && Object.values(bAfter).every(Boolean)
    && JSON.stringify(aAfter) === JSON.stringify(aBefore), onB);
  const compare = draw(s7.body, { tab: "versions", sub: "compare", a: A, b: B });
  rendered.push({ name: "compare A and B", html: compare });
  const nameOf = (id: string) => s7.body?.versions?.list?.find((version: { id: string }) => version.id === id)?.name ?? id;
  const heads = (html: string) => [...html.matchAll(/<div class="ps-cmp-cell"><a [^>]*>([^<]+)<\/a>/g)].map((match) => match[1]);
  const rows = (html: string) => [...html.matchAll(/<div class="ps-cmp-row"><div class="ps-cmp-q">([^<]+)<\/div>/g)].map((match) => match[1]);
  const verdict = (html: string) => text(html.match(/<p class="ps-verdict"[^>]*>(.*?)<\/p>/)?.[1] ?? "");
  // The fake model misses both tests on both versions, with the same cost: no row differs.
  check("Compare of A and B: the two versions of the address, no row when no result differs, and totals over the 2 tests", JSON.stringify(heads(compare)) === JSON.stringify([nameOf(A), nameOf(B)])
    && rows(compare).length === 0 && text(compare).includes("The 2 tests run on both") && text(compare).includes("2 tests gave the same result in both") && /No real difference/.test(verdict(compare)),
    `${heads(compare).join(" with ")}: ${verdict(compare)}`);
  // The better rule, on a copy of the data: ONE passes on B; OTHER reads 20 percent fewer tokens on A.
  const shaped = structuredClone(s7.body);
  const shape = (question: string, id: string, change: Record<string, unknown>) => { const test = shaped.tests.list.find((item: any) => item.question === question); test.results[id] = { ...test.results[id], ...change }; };
  shape(ONE, A, { verdict: "missed" }); shape(ONE, B, { verdict: "found" });
  shape(OTHER_TEST, A, { verdict: "found", tokens: 800, seconds: 10 }); shape(OTHER_TEST, B, { verdict: "found", tokens: 1000, seconds: 10 });
  const better = draw(shaped, { tab: "versions", sub: "compare", a: A, b: B });
  rendered.push({ name: "compare with a better version", html: better });
  const winOf = (question: string) => better.split(`<div class="ps-cmp-q">${question}</div>`)[1]?.split('<div class="ps-cmp-row')[0] ?? "";
  const side = (part: string) => { const cells = part.split('<div class="ps-cmp-cell'); return cells[1]?.includes("ps-better") ? "A" : cells[2]?.includes("ps-better") ? "B" : "none"; };
  check("Both differing tests show, and Better follows the rule: a pass beats a miss (B), 20 percent fewer tokens wins (A)", rows(better).length === 2 && side(winOf(ONE)) === "B" && side(winOf(OTHER_TEST)) === "A",
    `${rows(better).length} rows, ${side(winOf(ONE))} and ${side(winOf(OTHER_TEST))}`);
  check("The totals count all the tests, and the verdict names the version with more passes", /1 of 2 pass/.test(text(better)) && /2 of 2 pass/.test(text(better))
    && verdict(better).replace(" :", ":").startsWith(`${nameOf(B)} is better: 2 of 2 pass instead of 1`), verdict(better));
  // As many passes: the cost of the tests that pass on both decides, and the cost of a missed answer does not count.
  shape(ONE, B, { verdict: "missed", tokens: 5000 });
  const cheaper = draw(shaped, { tab: "versions", sub: "compare", a: A, b: B });
  check("With as many passes, the verdict follows the cost of the tests that pass on both, not of the missed ones", verdict(cheaper).replace(" :", ":").startsWith(`${nameOf(A)} is better: 200 fewer tokens`), verdict(cheaper));
  shape(ONE, B, { verdict: "found" }); shape(OTHER_TEST, B, { tokens: 900 });
  const close = draw(shaped, { tab: "versions", sub: "compare", a: A, b: B });
  check("Under 15 percent fewer tokens is no difference: that test leaves the rows", rows(close).length === 1 && rows(close)[0] === ONE, rows(close).join(", "));
  const third = s7.body?.versions?.list?.find((version: { id: string }) => version.id !== A && version.id !== B)?.id ?? "";
  const swapped = draw(s7.body, { tab: "versions", sub: "compare", a: B, b: third });
  check("Another pair in the address compares those two versions", JSON.stringify(heads(swapped)) === JSON.stringify([nameOf(B), nameOf(third)]), heads(swapped).join(" with "));
  // Use this version B: it writes only the files the confirm showed, deletes none, and its fix is watched.
  const beforeUse = JSON.parse(snapshot()) as { all: Record<string, string> };
  const shown = (await post("screen-version-diff", { project: key, a: "handbook", b: B })).body?.changes?.filter((change: { kind: string }) => change.kind !== "removed").map((change: { path: string }) => change.path) ?? [];
  const wrongList = await post("screen-version-use", { project: key, versionId: B, shown: [...shown, "docs/index.md"] });
  const used = await post("screen-version-use", { project: key, versionId: B, shown });
  const afterUse = JSON.parse(snapshot()) as { all: Record<string, string> };
  const changed = Object.keys(afterUse.all).filter((path) => afterUse.all[path] !== beforeUse.all[path]);
  check("Use this version refuses a list of files that the confirm did not show", wrongList.status !== 200, wrongList.body?.error ?? String(wrongList.status));
  check("Use this version writes only the files it showed, and deletes no file", used.status === 200 && JSON.stringify(changed) === JSON.stringify(shown)
    && Object.keys(beforeUse.all).every((path) => path in afterUse.all), `${used.body?.error ?? used.status}, wrote ${changed.join(", ") || "nothing"}`);
  const s8 = await post("screen", { project: key });
  check("Version B is in the handbook now, and the problem of its fix waits in \"Fixed, waiting to see\"", s8.body?.versions?.inHandbook === B && !s8.body?.versions?.changed
    && !s8.body?.oldProblems?.open?.some((item: { id: string }) => item.id === OTHER) && s8.body?.oldProblems?.fixed?.some((item: { id: string }) => item.id === OTHER),
    `in the handbook: ${nameOf(s8.body?.versions?.inHandbook)}`);

  // ---------- 7. no dash ----------
  section("7. The words");
  const dashed = rendered.filter((page) => /[\u2013\u2014]/.test(text(page.html)));
  check("No rendered text has an en dash or an em dash", dashed.length === 0, dashed.map((page) => page.name).join(", ") || `${rendered.length} pages`);
  check("The model calls of the analysis went to the fake claude, which wrote each one to its log", calls().length > 0, `${calls().length} fake calls`);

  // ---------- the parts ----------
  const fake = (task: string, table: Record<string, unknown>) => {
    writeFileSync(join(answers, `${task}.json`), JSON.stringify(table));
    writeFileSync(join(answers, `${task}.json.used`), "{}");
  };
  let copies = 0;
  // A new copy of the tides project, with the files of version B of the fixture store, and that store.
  const v6Store = () => {
    copies += 1;
    const root = join(run, `v6-${copies}`, "tides");
    const texts = { ...files, "CLAUDE.md": "# Tides\n\n- Run Python with uv run.\n- Read [the docs](docs/index.md) first.\n",
      "docs/run.md": "# Run\n\nRun the pipeline with make run. Python runs with uv run.\n" };
    for (const [name, value] of Object.entries(texts)) write(join(root, name), value);
    for (const args of [["init", "-q"], ["add", "-A"], ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", "start"]]) execFileSync("git", ["-C", root, ...args]);
    const rootKey = `tides-${createHash("sha256").update(root).digest("hex").slice(0, 6)}`;
    const dir = join(health, rootKey), file = join(dir, "map-versions", "versions.sqlite");
    mkdirSync(dirname(file), { recursive: true });
    copyFileSync(join(repo, "tests/e2e/fixtures/project-screen/versions-v6.sqlite"), file);
    // The fixture was built in another folder, and holds the project path "/fixture/tides". This sets the path of the copy.
    const db = new DatabaseSync(file);
    try {
      db.prepare("UPDATE versions SET basis = replace(basis, ?, ?)").run("/fixture/tides", root);
      db.prepare("UPDATE questionBatches SET projectRoot = replace(projectRoot, ?, ?)").run("/fixture/tides", root);
    } finally { db.close(); }
    return { root, key: rootKey, dir, file };
  };
  const ctx: Ctx = { repo, run, project, key, health, cli, answers, post, get, cmd, draw, load: (path) => vite.ssrLoadModule(path), text, rendered,
    check, section, note: (text: string) => { lines.push(text); }, snapshot, calls, waitJob, fake, v6Store };
  for (const name of PARTS) {
    if (only !== null && name !== only) continue;
    const path = join(repo, "tests/e2e/project-screen-parts", `${name}.ts`);
    if (!existsSync(path)) { if (only !== null) console.log(`\nThe part "${name}" has no file yet: no check.`); continue; }
    try {
      const part = (await import(pathToFileURL(path).href)).default as Part;
      await part(ctx);
    } catch (error) {
      check(`The part "${name}" runs to its end`, false, error instanceof Error ? error.stack ?? error.message : String(error));
    }
  }
  // Supply an external Happy DOM entry point to exercise native links and history without a browser.
  const domModule = process.env.GCONTEXT_TEST_DOM;
  if (domModule) {
    const { Window } = await import(domModule);
    const win = new Window({ url: "http://localhost/" });
    const globals = {
      window: win, document: win.document, Event: win.Event, CSS: win.CSS, ResizeObserver: win.ResizeObserver,
      requestAnimationFrame: win.requestAnimationFrame.bind(win), cancelAnimationFrame: win.cancelAnimationFrame.bind(win),
      getComputedStyle: win.getComputedStyle.bind(win), IS_REACT_ACT_ENVIRONMENT: true,
    };
    const previous = Object.keys(globals).map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const);
    try {
      Object.assign(globalThis, globals);
      const { createRoot } = await import("react-dom/client");
      const { routeHash, useRoute } = await vite.ssrLoadModule("/src/common.tsx");
      const projectRoute = { screen: "project", key };
      const plain = routeHash(projectRoute);
      const saved = routeHash({ ...projectRoute, open: intent.id });
      function Project() {
        const route = useRoute();
        return route.view === "session" ? null : h(screenModule.ProjectScreenView, { project: key, route, initial: viaRoute.body });
      }
      for (const selector of [".ps-date", "a:has(q)"]) {
        win.history.replaceState(null, "", plain);
        const host = document.body.appendChild(document.createElement("div"));
        const root = createRoot(host);
        try {
          await act(async () => root.render(h(Project)));
          const row = () => host.querySelector<HTMLButtonElement>("[data-open-id]");
          assert.equal(row()?.dataset.openId, intent.id);
          assert.equal(row()?.getAttribute("aria-expanded"), "false");
          await act(async () => row()!.click());
          assert.equal(win.location.hash, plain);
          const quote = "always use uv run for Python, never pip";
          const line = Array.from(host.querySelectorAll(".ps-quotes li")).find(item => item.querySelector("q")?.textContent === quote);
          const link = line?.querySelector<HTMLAnchorElement>(selector);
          assert.ok(link);
          const destination = routeHash({ ...projectRoute, view: "session", id: U1, transcript: true, message: 2 });
          assert.equal(link.hash, destination);
          for (const change of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true }, { button: 1 }, { cancelled: true }]) {
            if (change.cancelled) link.addEventListener("click", event => event.preventDefault(), { once: true });
            // Suppress default navigation after React has seen the click.
            document.addEventListener("click", event => event.preventDefault(), { once: true });
            await act(async () => { link.dispatchEvent(new win.MouseEvent("click", { bubbles: true, cancelable: true, ...change })); });
            assert.equal(win.location.hash, plain);
          }
          let origin = "";
          document.addEventListener("click", () => { origin = win.location.hash; }, { once: true });
          await act(async () => { link.click(); await win.happyDOM.waitUntilComplete(); });
          assert.equal(origin, saved);
          assert.equal(win.location.hash, destination);
          assert.equal(row(), null);
          await act(async () => { win.history.back(); await win.happyDOM.waitUntilComplete(); });
          assert.equal(win.location.hash, saved);
          assert.equal(row()?.dataset.openId, intent.id);
          assert.equal(row()?.getAttribute("aria-expanded"), "true");
          assert.ok(Array.from(host.querySelectorAll(".ps-quotes q")).some(item => item.textContent === quote));
          check(`Back from the intent ${selector === ".ps-date" ? "date" : "quote"} restores the evidence`, true);
        } finally { await act(async () => root.unmount()); host.remove(); }
      }
    } finally {
      await win.close();
      for (const [name, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else Reflect.deleteProperty(globalThis, name);
      }
    }
  }
} finally { await vite.close(); }

if (only === null) {
  lines.push("", failed ? `${failed} checks failed.` : "All checks pass.", "", "Repeat: `npm run e2e:project-screen`");
  writeFileSync(join(repo, "tests/e2e/artifacts/project-screen.md"), lines.join("\n") + "\n");
}
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}.${only === null ? " Artifact: tests/e2e/artifacts/project-screen.md" : ` Only the part "${only}": no artifact.`}`);
await exitTempRun(failed ? 1 : 0);
