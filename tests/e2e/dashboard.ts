import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the Dashboard (viewer/server/health.ts, viewer/src/dashboard.tsx, the health actions of route.ts). It
// makes no model call. A small report in the form that context-health writes is in a temporary folder, and a stand-in
// for the context-health command answers the estimate and the runs. The proof checks what the actions read, what the
// page draws in each state, analysis and benchmark runs through the local route, and that gcontext serve denies them.
//
//   npm run e2e:dashboard   writes tests/e2e/artifacts/dashboard.md. Exit 0 only when every check passes.
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import type { SessionView } from "../../viewer/server/session-data.js";
import type { BenchGeneratedBatch, BenchGeneratedCandidate, BenchInspectReply, BenchInspectStep, BenchState, BenchVersion } from "../../viewer/server/dashboard-data.js";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

const repo = resolve(".");
const run = makeTempRun("gcontext-dashboard-");
const health = join(run, "health"), tool = join(run, "tool"), log = join(run, "tool-calls.txt"), slow = join(run, "slow");
const project = join(run, "tides"), bare = join(run, "empty-project"), fresh = join(run, "new-project");
process.env.GCONTEXT_DATA_DIR = join(run, "data");
process.env.CONTEXT_HEALTH_HOME = health;
process.env.GCONTEXT_HEALTH_TOOL = tool;
// The sessions that are open now and the saved chats are in a folder of the proof, never in ~/.claude.
process.env.CLAUDE_CONFIG_DIR = join(run, "claude");
const write = (path: string, value: unknown) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, typeof value === "string" ? value : JSON.stringify(value)); };
for (const folder of [project, bare, fresh, join(run, "data")]) mkdirSync(folder, { recursive: true });

write(join(tool, "src", "ui", "address.mjs"), "// Supports the Dashboard handoff.\n");

const benchLog = join(run, "benchmark-calls.jsonl"), benchHold = join(run, "bench-hold"), benchChild = join(run, "bench-child");
const benchData = join(run, "bench-data");
const generatedData = join(run, "generated-data");
const generationMode = join(run, "generation-mode");
const generationCost = { model: "opus", minCalls: 1, maxCalls: 2, maxBudgetUsd: 30, reportKey: "tides-report" };
const requestStep: BenchInspectStep = {
  label: "Draft questions", prompt: "\nStart here.\n\tRead <script> literally.\n", input: "\n{\n  \"task\": \"tides & charts\"\n}\n",
  cwd: null, location: "Local Claude Code runner", tools: ["Read", "Grep"], files: ["AGENTS.md", "docs/configuration.md"],
};
const recordedRequest: BenchInspectStep = {
  ...requestStep, label: "Repair draft", cwd: join(run, "recorded-snapshot"), input: "{\"previous\":true}", requestedAt: "2026-11-23T09:05:00Z",
};
const inspectionFixture: BenchInspectReply = {
  operation: "generate", projectRoot: project, versionId: "baseline",
  preview: { steps: [requestStep, { ...requestStep, label: "Repair draft", prompt: "", input: null, note: "Runs only if the draft needs repair." }] },
  runs: [{ id: "recorded-run", startedAt: "2026-11-23T09:00:00Z", versionId: "baseline" }],
  recorded: { id: "recorded-run", steps: [recordedRequest] },
};
const generatedQuestion: BenchGeneratedCandidate = {
  id: "q-first", question: "Which clock does the cache use?", answer: "UTC", source: "docs/configuration.md",
  quote: "Use UTC for cache timestamps.", otherSources: [], points: ["UTC"], inContext: true,
  kind: "case", part: "cache", work: "Tune the tide cache", need: "Cache timestamps",
  check: { kept: true, quoteMatch: "exact", problems: [] }, selectable: true, status: "available",
};
const generatedFixture: BenchGeneratedBatch = {
  id: "draft-1", versionId: "baseline", revision: "baseline-revision", createdAt: "2026-11-23T09:00:00Z",
  reportKey: generationCost.reportKey, model: "opus", resolvedModel: "claude-opus-fixture", costUsd: null,
  setProblems: ["No question covers the chart publish job."], stale: false,
  candidates: [generatedQuestion, { ...generatedQuestion, id: "q-second", question: "When does the next tide arrive?",
    source: "", quote: "Use the next midnight cutoff.", inContext: false },
    { ...generatedQuestion, id: "q-common", question: "What is a timestamp?", status: "rejected", selectable: false }],
};
const original: BenchVersion = { id: "original", name: "Original", createdAt: "2026-11-20T09:00:00Z", parentId: null, parentName: null, fileCount: 2, results: { total: 4, answered: 1, found: 1, missed: 0, waiting: 0, notRun: 3 } };
const baseline: BenchVersion = { ...original, id: "baseline", revision: "baseline-revision", name: "Working baseline", createdAt: "2026-11-21T09:00:00Z", parentId: original.id, parentName: original.name, results: { total: 4, answered: 3, found: 1, missed: 1, waiting: 1, notRun: 1 } };
const trial: BenchVersion = { ...baseline, id: "trial", revision: "trial-revision", name: "Trial", createdAt: "2026-11-22T09:00:00Z" };
const changed = { added: [], edited: ["CLAUDE.md"], removed: [] };
const benchFixture: BenchState = {
  versions: [trial, baseline, original],
  current: { versionId: trial.id, name: trial.name, filesChanged: true, changed },
  working: { versionId: baseline.id, name: baseline.name, filesChanged: true, changed },
  comparison: original,
  questions: [
    { id: "missed", question: "When is the tide chart updated?", expected: "Each morning at 6", results: {
      [baseline.id]: { verdict: "missed", answer: "At noon", citedFile: "docs/configuration.md", seconds: 2 },
      [original.id]: { verdict: "found", answer: "Each morning at 6", citedFile: "docs/configuration.md", seconds: 1 },
    } },
    { id: "found", question: "Which job publishes the chart?", expected: "The tide job", results: { [baseline.id]: { verdict: "found", answer: "The tide job", citedFile: null, seconds: 1 } } },
    { id: "waiting", question: "What happens at midnight?", expected: "Refresh", results: { [baseline.id]: { verdict: "waiting", answer: "Refresh", citedFile: null, seconds: 1 } } },
    { id: "pending", question: "Where is the cache?", expected: "In memory", results: {} },
  ],
};
write(benchData, benchFixture);

const benchTool = String.raw`
const [root, action, ...args] = process.argv.slice(3);
const files = FILES;
appendFileSync(files.log, JSON.stringify({ root, action, args }) + "\n");
const empty = { versions: [], current: null, working: null, questions: [] };
const state = root === files.project ? JSON.parse(readFileSync(files.data, "utf8")) : empty;
const print = (payload) => process.stdout.write(JSON.stringify(payload) + "\n");
const fail = (error) => { print({ error }); process.exit(1); };
const value = (flag) => [action, ...args].find((arg) => arg.startsWith(flag + "="))?.slice(flag.length + 1);
const persist = () => writeFileSync(files.data, JSON.stringify(state));
const batch = root === files.project && existsSync(files.generated) ? JSON.parse(readFileSync(files.generated, "utf8")) : null;
if (action === "--state") {
  const versions = state.versions.map((version) => {
    const results = { total: state.questions.length, answered: 0, found: 0, missed: 0, waiting: 0, notRun: 0 };
    for (const question of state.questions) {
      const verdict = question.results[version.id]?.verdict ?? "not-run";
      if (verdict === "not-run") results.notRun++;
      else { results[verdict]++; results.answered++; }
    }
    return { ...version, results };
  });
  const { comparison, ...reply } = state;
  print({ ...reply, versions, generation: { ...files.cost, reportAvailable: root === files.project, reason: null, batches: batch ? [batch] : [] } });
} else if (action === "--inspect-requests") {
  const { recorded, ...inspect } = files.inspection;
  const operation = value("--operation");
  const versionId = value("--version");
  const runId = value("--run-id");
  if (root !== files.project) {
    if (runId) fail("This run was not recorded for this project.");
    print({ operation, projectRoot: root, versionId, preview: { steps: [] }, runs: [] });
  } else {
    print({ ...inspect, operation, versionId, ...(runId === recorded.id && { recorded }) });
  }
} else if (action === "--generate-estimate") {
  const version = state.versions.find(({ id }) => id === value("--version"));
  const available = !!version && root === files.project;
  print({ ...files.cost, available, reason: available ? null : "Analyze this project first.", versionId: value("--version"), revision: version?.revision ?? "", batch });
} else if (action === "--generate" && args.includes("--yes")) {
  const version = state.versions.find(({ id }) => id === value("--version"));
  const mode = existsSync(files.mode) ? readFileSync(files.mode, "utf8") : "";
  if (!version || version.revision !== value("--revision") || value("--report-key") !== files.cost.reportKey) fail("The saved version or report changed.");
  if (mode === "hold") await new Promise(() => setInterval(() => {}, 1000));
  if (mode === "fail") fail("The model did not return questions.");
  const next = { ...files.draft, versionId: version.id, revision: version.revision };
  writeFileSync(files.generated, JSON.stringify(next));
  print({ batch: next });
} else if (action === "--generated") {
  if (!batch || batch.id !== value("--batch")) fail("No generated draft.");
  print({ batch });
} else if (action === "--save-generated") {
  if (!batch || batch.id !== value("--batch") || batch.stale || batch.revision !== value("--revision")) fail("The draft is out of date.");
  const ids = args.filter((arg) => arg.startsWith("--candidate=")).map((arg) => arg.slice("--candidate=".length));
  const chosen = batch.candidates.filter((candidate) => ids.includes(candidate.id) && candidate.selectable);
  if (chosen.length !== ids.length) fail("Choose available questions.");
  for (const candidate of chosen) {
    state.questions.push({ id: candidate.id, question: candidate.question, expected: candidate.answer, results: {} });
    candidate.selectable = false;
    candidate.status = "saved";
  }
  persist();
  writeFileSync(files.generated, JSON.stringify(batch));
  print({ batch, imported: { added: chosen.length, skipped: 0 } });
} else if (action.startsWith("--save-version=")) {
  const parent = state.working;
  if (!parent?.filesChanged) fail("These files already match a saved version.");
  const version = { id: "saved", revision: "saved-revision", name: value("--save-version"), createdAt: "2026-11-23T09:00:00Z", parentId: parent.versionId, parentName: parent.name, fileCount: 3,
    results: { total: 4, answered: 0, found: 0, missed: 0, waiting: 0, notRun: 4 } };
  state.versions.unshift(version);
  state.working = state.current = { versionId: version.id, name: version.name, filesChanged: false, changed: { added: [], edited: [], removed: [] } };
  persist();
  print({ version });
} else if (action === "--add-question") {
  const question = { id: "added", question: value("--question"), expected: value("--expected"), results: {} };
  state.questions.push(question);
  persist();
  print({ question });
} else {
  const versionId = value("--version");
  if (!state.versions.some((version) => version.id === versionId)) fail("Choose a saved version with --version <id>.");
  const pending = state.questions.filter((question) => (question.results[versionId]?.verdict ?? "not-run") === "not-run");
  if (action === "--estimate") print({ questions: pending.length, calls: pending.length, model: "sonnet" });
  else if (action === "--run" && args.includes("--yes")) {
    const { spawn } = await import("node:child_process");
    const { randomUUID } = await import("node:crypto");
    const marker = process.pid + "-" + randomUUID();
    let descendant;
    if (existsSync(files.hold) && readFileSync(files.hold, "utf8") === "yes") {
      descendant = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)", "--", marker], { stdio: "ignore" });
      writeFileSync(files.child, JSON.stringify({ pid: descendant.pid, marker }));
      process.on("SIGTERM", () => {});
    }
    const pidFile = join(files.health, basename(root) + "-" + createHash("sha256").update(root).digest("hex").slice(0, 6), "map-versions", "bench-run.json");
    mkdirSync(dirname(pidFile), { recursive: true });
    const started = { pid: process.pid, versionId, questions: pending.length, startedAt: new Date().toISOString() };
    writeFileSync(pidFile, JSON.stringify(started));
    print({ started: { ...started, pidFile } });
    let completed = 0;
    for (const question of pending) {
      const result = { verdict: "found", answer: question.expected, citedFile: "CLAUDE.md", seconds: 1 };
      question.results[versionId] = result;
      persist();
      print({ question: question.id, ...result });
      completed++;
      if (descendant) {
        await new Promise((resolve) => descendant.once("exit", resolve));
        print({ done: { versionId, ran: completed, stopped: true } });
        process.exit(0);
      }
    }
    print({ done: { versionId, ran: completed, found: completed, failed: 0 } });
  } else fail("The benchmark fixture needs an explicit start.");
}
`.replace("FILES", JSON.stringify({ log: benchLog, data: benchData, project, hold: benchHold, child: benchChild, health,
  generated: generatedData, mode: generationMode, cost: generationCost, draft: generatedFixture, inspection: inspectionFixture }));

// The stand-in for the context-health command. It writes each call to a file. --estimate answers as the command does.
// A run writes a report as the command would. With the slow file it waits, so the proof can stop it.
write(join(tool, "bin", "context-health.mjs"), `import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join } from "node:path";
if (process.argv[2] === "bench") { ${benchTool}
process.exit(0); }
const args = process.argv.slice(2);
const [root, ...flags] = args[0] === "check" ? args.slice(1) : args;
if (root === "ui" && flags[1] === "--no-open" && process.send) {
  const folder = flags[0];
  const key = basename(folder) + "-" + createHash("sha256").update(folder).digest("hex").slice(0, 6);
  const parent = process.env.CONTEXT_HEALTH_WORKSPACE_PARENT;
  const url = "http://127.0.0.1:4821" + (parent
    ? "/workspace?" + new URLSearchParams({ project: key, parent, ticket: "a".repeat(64) })
    : "/#/p/" + encodeURIComponent(key));
  process.send({ url }, () => process.disconnect());
  process.exitCode = 0;
} else {

appendFileSync(${JSON.stringify(log)}, flags.join(" ") + "\\n");
appendFileSync(${JSON.stringify(log + ".full")}, args.join(" ") + "\\n");
// The help text: a tool of tonight lists --read-only, an older one (the old-tool file) does not.
if (root === "--help") { console.log(existsSync(${JSON.stringify(run + "/old-tool")}) ? "  --no-save   do not read or write the saved options" : "  --read-only   a fresh report from the saved model answers"); process.exit(0); }
// --read-only: a fresh report in --out only, with the changes of today (since, missing) and the saved changes that went
// away (readOnly.gone), as src/since-saved.mjs of context-health writes them.
if (flags.includes("--read-only")) {
  const out = flags[flags.indexOf("--out") + 1];
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "report.json"), JSON.stringify({ startLoad: { items: [{ path: "CLAUDE.md", tokens: 30 }, { path: "AGENTS.md", tokens: 1749 }] }, contextFiles: [{ path: "CLAUDE.md", tokens: 30 }, { path: "AGENTS.md", tokens: 1749 }, { path: "docs/configuration.md", tokens: 900 }], map: { totals: { brokenLinks: 0 }, files: [{ path: "docs/configuration.md", steps: 1 }] },
    fixes: { total: 3, list: [
      { id: "x1", kind: "searched", needs: 8, files: ["docs/configuration.md"], target: "CLAUDE.md", text: "Link docs/configuration.md from CLAUDE.md.", since: "changed", savedId: "x1", missing: [] },
      { id: "x2", kind: "no-route", needs: 2, files: ["docs/gone.md"], target: "CLAUDE.md", text: "In CLAUDE.md, add a link to docs/gone.md.", since: "new", savedId: null, missing: ["docs/gone.md"] }],
      smaller: [{ id: "x11", kind: "no-route", needs: 1, files: ["docs/small.md"], target: "CLAUDE.md", text: "In CLAUDE.md (line 4), add a link to docs/small.md.", since: "same", savedId: "x11", missing: [] }] },
    readOnly: { savedReport: { at: "2026-11-24T11:50:31.184Z", fixes: 4, smaller: 1, missingFiles: [] }, gone: [{ id: "x2", kind: "no-route", target: "AGENTS.md", files: ["src/agents/index.md"], text: "In AGENTS.md (line 18), add a link to src/agents/index.md.", missing: ["src/agents/index.md"] },
      // A saved change that an older context-health put in gone though its twin fits: the page must not say both.
      { id: "x9", kind: "searched", target: "CLAUDE.md", files: ["docs/configuration.md"], text: "Link docs/configuration.md from CLAUDE.md, with one line.", missing: [] }] } }));
  process.exit(0);
}
// A context-health of tonight names the sessions that it counts (ids) and the ones that it leaves out (skipped).
if (flags.includes("--estimate")) { console.log(JSON.stringify({ sessions: 3, total: 5, model: "sonnet", ids: ["77777777-0000-4000-8000-000000000007", "a1", "a2"], skipped: [{ id: "66666666-0000-4000-8000-000000000006", reason: "one-message" }, { id: "bad" }], skippedTotal: 4 })); process.exit(0); }
// A count with no save writes only in the folder of --out, as the command does: here the files after the agent made
// the changes (one file more at the start, no file without a link, one broken link).
if (flags.includes("--no-save")) {
  const out = flags[flags.indexOf("--out") + 1];
  if (existsSync(${JSON.stringify(slow + "-check")})) await new Promise((done) => setTimeout(done, 400));
  mkdirSync(out, { recursive: true });
  // With the fail file the count fails after it wrote in its folder, as a command that stops in the middle.
  if (existsSync(${JSON.stringify(run + "/fail-check")})) { writeFileSync(join(out, "part.json"), "{}"); console.error("The count stopped."); process.exit(1); }
  writeFileSync(join(out, "report.json"), JSON.stringify({ startLoad: { items: [{ path: "CLAUDE.md", tokens: 23 }, { path: "AGENTS.md", tokens: 1749 }, { path: "docs/index.md", tokens: 120 }] }, contextFiles: [{ path: "CLAUDE.md", tokens: 23 }, { path: "AGENTS.md", tokens: 1749 }, { path: "docs/index.md", tokens: 120 }, { path: "docs/configuration.md", tokens: 900 }, { path: "src/agents/index.md", tokens: 300 }], map: { totals: { brokenLinks: 1 }, files: [{ path: "docs/configuration.md", steps: 1 }, { path: "src/agents/index.md", steps: 2 }] } }));
  process.exit(0);
}
if (root !== ${JSON.stringify(bare)} && existsSync(${JSON.stringify(slow)})) await new Promise((done) => setTimeout(done, 60000));
const dir = join(process.env.CONTEXT_HEALTH_HOME, basename(root) + "-" + createHash("sha256").update(root).digest("hex").slice(0, 6));
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, "settings.json"), JSON.stringify({ root }));
const scored = flags.includes("--yes");
writeFileSync(join(dir, "summary.json"), JSON.stringify({ at: "2026-11-30T10:00:00.000Z", shown: scored ? "score" : "no-data", score: scored ? 70 : null, label: scored ? "mixed" : null, sessions: 4, pending: { sessions: scored ? 0 : 3 } }));
writeFileSync(join(dir, "report.json"), JSON.stringify({ project: { name: basename(root), root }, health: { v1: { score: scored ? 70 : null, label: scored ? "mixed" : null, shown: scored ? "score" : "no-data", base: { analysed: scored ? 3 : 0, total: 4, needs: scored ? 30 : 0 }, grades: { served: scored ? 21 : 0, slow: scored ? 9 : 0, searched: 0, missed: 0, total: scored ? 30 : 0 }, questions: [] } }, fixes: { total: 0, list: [] }, startLoad: { items: [{ path: "CLAUDE.md", tokens: 40 }] }, contextFiles: [{ path: "CLAUDE.md", tokens: 40 }], map: { totals: { brokenLinks: 0 }, files: [] } }));
}
`);

const { healthProjects, healthView, projectKey, sessionRead } = await import("../../viewer/server/health.js");
const key = projectKey(project), bareKey = projectKey(bare), freshKey = projectKey(fresh);
write(join(health, key, "settings.json"), { root: project, sessions: "10", intentsModel: "sonnet", ignore: ["user", "skills"], oldPaths: [] });
write(join(health, key, "summary.json"), { at: "2026-11-24T11:50:31.184Z", shown: "score", score: 62, label: "mixed", sessions: 78, fixes: 3, pending: { sessions: 3 } });
write(join(health, key, "history.json"), [{ at: "2026-11-20T10:00:00.000Z", score: null }, { at: "2026-11-24T11:50:31.184Z", score: 62 }]);
// The fields are the ones of a real report: a fix has id, kind, needs, files, target, line, text, question.
write(join(health, key, "report.json"), {
  project: { name: "tides", root: project },
  health: { v1: { score: 62, label: "mixed", shown: "score", base: { analysed: 10, total: 78, needs: 219 }, grades: { served: 58, slow: 156, searched: 1, missed: 4, total: 219 },
    questions: [
      { key: "find", title: "Can the agent find what it needs?", answer: "1 file searched and 4 facts missed", n: 1, lines: [], items: [
        { kind: "file", label: "src/agents/index.md", count: "2 needs", text: "The file has no link." },
        { kind: "fact", label: "Use UTC for cache timestamps", path: "docs/limits.md", count: "1 need", grade: "missed", text: "The fact is in docs/limits.md, but that file has no route from the start." },
      ] },
      { key: "close", title: "Are the needed files close to the start?", answer: "103 files slow", n: 7, lines: [], items: Array.from({ length: 7 }, (_, index) => ({ kind: "file", label: `docs/page-${index}.md`, count: "2 needs", steps: 2, text: "It is 2 steps from the start." })) },
      { key: "lean", title: "Is the start load lean?", answer: "Yes", n: 0, lines: [], items: [] },
      { key: "told", title: "Did you have to tell the agent?", answer: "4 rules typed, 0 already saved", n: 0, lines: [], items: [{ kind: "fact", label: "Keep answers brief", count: "4 times", saved: false }, { kind: "fact", label: "Use UTC for cache timestamps", path: "docs/limits.md", savedPath: "docs/limits.md", saved: false, count: "1 time" }] }] } },
  fixes: { limit: 10, total: 5, left: {}, list: [
    { id: "x1", kind: "searched", needs: 8, files: ["docs/configuration.md", "docs/limits.md"], target: "CLAUDE.md", line: null, text: "Link these files from CLAUDE.md.", question: "close" },
    { id: "x2", kind: "no-route", needs: 1, files: ["src/agents/index.md"], target: "AGENTS.md", line: 18, text: "In AGENTS.md (line 18), add a link to src/agents/index.md.", question: "find" },
    { id: "x3", kind: "told", needs: 1, files: [], target: "CLAUDE.md", line: null, text: "Add this fact to CLAUDE.md, or to a file that it links: \"Keep answers brief\". The user typed it 1 time.", question: "told" },
    // A change with 7 files: the report names 5 and says "and 2 more", as context-health does.
    { id: "x4", kind: "searched", needs: 7, files: ["a/1.md", "a/2.md", "a/3.md", "a/4.md", "a/5.md", "a/6.md", "a/7.md"], target: "CLAUDE.md", line: null, text: "Link these files from CLAUDE.md, with one line each that says when to read it: a/1.md (1 time), a/2.md (1 time), a/3.md (1 time), a/4.md (1 time), a/5.md (1 time), and 2 more. The agent got them with no link 7 times.", question: "close" }],
    smaller: [{ id: "x11", kind: "no-route", needs: 1, files: ["docs/small.md"], target: "CLAUDE.md", line: 4, text: "In CLAUDE.md (line 4), add a link to docs/small.md.", question: "find" }] },
  startLoad: { items: [{ path: "CLAUDE.md", tokens: 23 }, { path: "AGENTS.md", tokens: 1749 }] },
  contextFiles: [{ path: "CLAUDE.md", tokens: 23 }, { path: "AGENTS.md", tokens: 1749 }, { path: "docs/configuration.md", tokens: 900 }, { path: "src/agents/index.md", tokens: 300 }],
  map: { totals: { brokenLinks: 2 }, files: [{ path: "docs/configuration.md", steps: 2 }, { path: "src/agents/index.md", steps: null }] },
  routes: { metrics: { directReach: { percent: 32, direct: 71, counted: 219 }, averageRoute: { steps: 1.5, needs: 213 } } },
  needs: { sessions: [{ intents: [{ needs: [{ path: "docs/configuration.md", state: "path" }, { path: "docs/old.md", state: "gone" }] }] }] },
  sessions: { list: [{ sessionId: "11111111-aaaa", title: "Tide cache", startedAt: "2026-11-20T09:00:00.000Z", totals: { reads: 40, readTokens: 52000, searches: 9 } }, { sessionId: "22222222-bbbb", title: null, startedAt: "2026-11-23T10:00:00.000Z", messages: [{ n: 1, kind: "user", text: "Why is the <pasted_content id=\"1\">tide</pasted_content> slow" }], totals: { reads: 2, readTokens: 900, searches: 1 } }] },
  // The analysis of each session with the price that Claude Code gave, and the price of the checks.
  intents: { sessions: [{ sessionId: "11111111-aaaa", status: "ok", costUsd: 0.02 }, { sessionId: "22222222-bbbb", status: "not-selected" }, { sessionId: "x-1", status: "ok", costUsd: 0.05 }, { sessionId: "x-2", status: "ok", costUsd: 0.01 }] },
  groups: { status: "ok", costUsd: 0.03 },
});
// The files that the changes name are there, older than the report, so no change is stale.
const OLD = new Date("2026-11-20T10:00:00.000Z");
for (const name of ["CLAUDE.md", "AGENTS.md", "docs/configuration.md", "docs/limits.md", "src/agents/index.md", "docs/small.md", ...Array.from({ length: 7 }, (_, index) => `docs/page-${index}.md`), ...[1, 2, 3, 4, 5, 6, 7].map((n) => `a/${n}.md`)]) { write(join(project, name), "# x\n"); utimesSync(join(project, name), OLD, OLD); }
// A session newer than the report, in the Claude projects folder of the project: the report does not have it yet. And a
// session of a command (claude -p, as the analysis itself runs it), which is no session of the person.
const claudeDir = join(run, "claude", "projects", project.replace(/[^A-Za-z0-9]/g, "-")), NEWER = "77777777-0000-4000-8000-000000000007", HEADLESS = "88888888-0000-4000-8000-000000000008";
write(join(claudeDir, `${NEWER}.jsonl`), [{ type: "user", entrypoint: "cli", cwd: project, timestamp: "2026-11-29T09:00:00.000Z", message: { role: "user", content: "Make a tide chart for the week" } }, { type: "ai-title", aiTitle: "Tide chart" }].map((line) => JSON.stringify(line)).join("\n") + "\n");
// A session of 21 Nov that went on after the report of 24 Nov (its file is newer): the report does not have it, and it
// did not start after the report.
const MEASURED = "11111111-aaaa";
const sessionTranscript = [
  { type: "user", cwd: project, timestamp: "2026-11-20T09:00:00.000Z", message: { role: "user", content: "Check the tide cache" } },
  { type: "assistant", cwd: project, timestamp: "2026-11-20T09:01:00.000Z", message: { id: "m1", role: "assistant", usage: { input_tokens: 100 }, content: [{ type: "tool_use", id: "r1", name: "Read", input: { file_path: join(project, "docs/configuration.md") } }] } },
  { type: "user", cwd: project, timestamp: "2026-11-20T09:01:01.000Z", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "r1", content: "1\tEach morning at 6.\n2\tUse the cache." }] } },
  { type: "assistant", cwd: project, timestamp: "2026-11-20T09:02:00.000Z", message: { id: "m2", role: "assistant", usage: { input_tokens: 180 }, content: [{ type: "text", text: "The chart is updated each morning." }] } },
];
// Large search results fill the session page's ten heaviest slots. The Dashboard still needs its file reads.
const crowdedTranscript: unknown[] = [...sessionTranscript];
let measuredTokens = 180, nextRead = 0;
const measureRead = (name: string, input: object, content: string, tokens: number) => {
  const id = "tool-" + ++nextRead;
  const time = new Date(Date.parse("2026-11-20T09:05:00.000Z") + nextRead * 10000);
  const fields = { cwd: project, timestamp: time.toISOString() };
  crowdedTranscript.push(
    { ...fields, type: "assistant", message: { id: id + "-use", role: "assistant", usage: { input_tokens: measuredTokens }, content: [{ type: "tool_use", id, name, input }] } },
    { ...fields, type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, content }] } },
    { ...fields, type: "assistant", message: { id: id + "-answer", role: "assistant", usage: { input_tokens: measuredTokens += tokens }, content: [{ type: "text", text: "Read the tool result." }] } },
  );
};
for (let index = 0; index < 11; index++) {
  measureRead("Bash", { command: `grep -rn cache-key-${index} docs`, description: `Find cache key ${index}` }, "Large result from a search. ".repeat(120), 320);
}
crowdedTranscript.push({ cwd: project, timestamp: "2026-11-20T09:06:55.000Z", type: "user", message: { role: "user", content: "Check the configuration file again and read the limits." } });
measureRead("Read", { file_path: join(project, "docs/configuration.md") }, "1\tUse a different cache key.", 30);
measureRead("Read", { file_path: join(project, "docs/limits.md") }, "1\tUse UTC for cache timestamps.", 20);
write(join(claudeDir, `${MEASURED}.jsonl`), crowdedTranscript.map((row) => JSON.stringify(row)).join("\n") + "\n");
const EARLIER = "66666666-0000-4000-8000-000000000006";
write(join(claudeDir, `${EARLIER}.jsonl`), [{ type: "user", entrypoint: "cli", cwd: project, timestamp: "2026-11-21T09:00:00.000Z", message: { role: "user", content: "Rename the tide table" } }].map((line) => JSON.stringify(line)).join("\n") + "\n");
write(join(claudeDir, `${HEADLESS}.jsonl`), [{ type: "user", entrypoint: "sdk-cli", cwd: project, timestamp: "2026-11-29T10:00:00.000Z", message: { role: "user", content: "Analyze this session" } }].map((line) => JSON.stringify(line)).join("\n") + "\n");
// A second project: too few needs for a score. Its numbers are the ones of a real thin report: no route, no reach.
write(join(health, bareKey, "settings.json"), { root: bare });
write(join(health, bareKey, "report.json"), { project: { name: "empty-project", root: bare }, health: { v1: { score: 31, label: "poor", shown: "thin", base: { analysed: 2, total: 3, needs: 8 }, grades: { served: 0, slow: 0, searched: 5, missed: 3, total: 8 }, questions: [{ key: "close", title: "Are the needed files close to the start?", answer: "Yes", items: [] }] } }, fixes: { total: 0, list: [] }, startLoad: { items: [{ path: "CLAUDE.md", tokens: 58 }] }, contextFiles: [{ path: "CLAUDE.md", tokens: 58 }], map: { totals: { brokenLinks: 0 }, files: [] }, routes: { metrics: { directReach: { percent: 0, direct: 0, counted: 8 }, averageRoute: { steps: null, needs: 0 } } }, analysis: { pending: { sessions: 2 } } });

let failed = 0;
const lines: string[] = ["# Proof of the Dashboard", "", "No model call. A small report in the form of context-health, and a stand-in for its command, in a temporary folder.", ""];
const check = (name: string, ok: boolean, detail = "") => { if (!ok) failed += 1; lines.push(`- ${ok ? "ok" : "FAILED"}: ${name}${detail ? ` (${detail})` : ""}`); console.log(`${ok ? "ok    " : "FAILED"} ${name}${detail ? ` (${detail})` : ""}`); };
const calls = () => existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").filter(Boolean) : [];

// ---------- what the actions read ----------
const { projects: rows } = healthProjects();
check("The list has the projects with a report and no handbook, by name", rows.map((row) => row.name).join(",") === "empty-project,tides", rows.map((row) => row.name).join(","));
check("A scored project carries its score and its level in the list, and a project with too few needs has none", rows[1]?.score === 62 && rows[1]?.label === "mixed" && rows[0]?.score === null);
check("A row of the list carries the suggested changes and the sessions that wait, as the report counted them", rows[1]?.fixes === 3 && rows[1]?.waits === 3 && rows[0]?.fixes === 0 && rows[0]?.waits === 0, JSON.stringify(rows[1]));
const view = healthView({ project: key });
check("The view has the score, the level, and the time of the report", view.state === "score" && view.score === 62 && view.label === "mixed" && view.at === "2026-11-24T11:50:31.184Z");
check("The four results keep their order and their counts", view.parts.map((part) => `${part.grade}:${part.count}`).join(" ") === "served:58 slow:156 searched:1 missed:4" && view.needs === 219);
check("A question shows at most five items and counts the rest", view.questions[1]?.items.length === 5 && view.questions[1]?.more === 2);
check("A change that names files says the first and counts the others, with the file for mono", view.fixes[0]?.title === "Make docs/configuration.md and 1 other file easier to find" && view.fixes[0]?.path === "docs/configuration.md" && view.fixes[1]?.title === "Link src/agents/index.md from AGENTS.md", view.fixes[0]?.title);
check("A typed rule is named in its own change, from the text of the edit", view.fixes[2]?.title === "Write down: Keep answers brief" && view.fixes[2]?.path === undefined, view.fixes[2]?.title);
check("The total of the changes is the one of the report", view.fixTotal === 5);
check("A copied change names every file of the change: the report names 5 and says \"and 2 more\", the copy names all 7", view.fixes[3]?.text.includes("and 2 more") === true && view.fixes[3]?.copy.includes("a/5.md (1 time), a/6.md, a/7.md. The agent") === true && !view.fixes[3]?.copy.includes("more") && view.fixes[0]?.copy === view.fixes[0]?.text, view.fixes[3]?.copy);
check("The smaller changes of the report are in the view, to show them", view.smaller.length === 1 && view.smaller[0]?.id === "x11" && view.smaller[0]?.copy.includes("docs/small.md"));
check("The view knows how many newest sessions the score reads, and marks the sessions that are in it", view.limit === 10 && view.recent.find((item) => item.id === "11111111-aaaa")?.scored === true && view.recent.find((item) => item.id === "22222222-bbbb")?.scored === undefined, String(view.limit));
check("The price of past runs: the lowest and highest price of one session, and the checks", view.price?.low === 0.01 && view.price?.high === 0.05 && view.price?.checks === 0.03 && view.price?.runs === 3, JSON.stringify(view.price));
check("A change carries the needs that it covers, and the view counts the sessions and the reports of the history", view.fixes[0]?.needs === 8 && view.fixes[2]?.needs === 1 && view.sessions === 2 && view.reports === 2 && thinReports() === 0, `${view.fixes[0]?.needs} ${view.sessions} ${view.reports}`);
check("The files: count, tokens, the files and the tokens of the start, a file with no route, broken links", view.files.count === 4 && view.files.tokens === 2972 && view.files.start === 2 && view.files.startTokens === 1772 && view.files.unreachable === 1 && view.files.broken === 2);
check("A need of a file that is gone does not count as a needed file", view.files.needed === 1, String(view.files.needed));
check("The sessions come newest first by their start, the ones the report does not have among the others, with what the agent read, and a row with no title has the first message, as its page has", view.recent.map((item) => `${item.title}|${item.readTokens}`).join(" ") === "Tide chart|0 Why is the tide slow|900 Rename the tide table|0 Tide cache|52000", view.recent.map((item) => item.title).join(" | "));
check("A session newer than the report is on top of the list, marked as not in the report, and a session of a command (claude -p) is not listed", view.recent[0]?.id === NEWER && view.recent[0]?.fresh === true && view.recent[0]?.start === "2026-11-29T09:00:00.000Z" && !view.recent.some((item) => item.id === HEADLESS) && view.recent.filter((item) => item.id === "11111111-aaaa").length === 1, JSON.stringify(view.recent[0]));
check("No change of a report is stale when the files that it names are there and older than the report", view.stale === 0 && view.fixes.every((fix) => !fix.stale), String(view.stale));
check("The server calculates the score from full and half points before the unused-file penalty", view.scoreMath?.needs === 219 && view.scoreMath.full === 58 && view.scoreMath.half === 157 && view.scoreMath.halfPoints === 78.5 && view.scoreMath.points === 136.5 && view.scoreMath.missed === 4 && view.scoreMath.penalty === 0);
check("The server assembles missed needs, distant files, missing links and typed rules, including rows beyond the display limit", view.errors.map(({kind}) => kind).join(",") === "missed,far,links,rules" && view.errors.find(({kind}) => kind === "far")?.items.length === 7 && view.errors.find(({kind}) => kind === "rules")?.items[0]?.text.includes("Keep answers brief") === true);
const thin = healthView({ project: bareKey });
function thinReports() { return healthView({ project: bareKey }).reports; }
check("A question that says Yes next to 0 needs found directly says what is true", thin.questions[0]?.answer === "No need was reached by a link from the start", thin.questions[0]?.answer);
check("A question with more than five items gives the next ones for More", view.questions[1]?.rest?.length === 2 && view.questions[1]?.rest?.[1]?.label === "docs/page-6.md");
check("Fewer than 20 needs give no score and explain the minimum", thin.state === "thin" && thin.score === null && thin.scoreReason === "A score needs 20 recorded needs, and the report has 8." && thin.needs === 8 && thin.files.needed === 0 && !thin.numbers.some((item) => /null/.test(item.value)), JSON.stringify(thin.numbers));
const heldRoot = join(run, "held"), heldKey = projectKey(heldRoot);
mkdirSync(heldRoot, { recursive: true });
write(join(health, heldKey, "settings.json"), { root: heldRoot });
write(join(health, heldKey, "summary.json"), { at: "2026-11-24T11:00:00.000Z", shown: "not-proven", score: 76, label: "mixed", sessions: 9 });
write(join(health, heldKey, "report.json"), { project: { name: "held", root: heldRoot }, health: { v1: { score: 76, label: "mixed", shown: "not-proven", base: { analysed: 6, total: 9, needs: 40 }, grades: { served: 28, slow: 8, searched: 2, missed: 2, total: 40 }, questions: [] } }, fixes: { total: 0, list: [] }, startLoad: { items: [] }, contextFiles: [], map: { totals: { brokenLinks: 0 }, files: [] } });
const held = healthView({ project: heldKey });
check("A score that context-health holds back is not shown, on the page and in the list", held.state === "not-proven" && held.score === null && held.label === null && healthProjects().projects.find((row) => row.name === "held")?.score === null, `${held.state} ${held.score}`);
// A report whose files moved on: a change names a file that is gone, another one names a file that changed after the
// report, a third one is as it was.
const driftRoot = join(run, "drift"), driftKey = projectKey(driftRoot);
for (const name of ["AGENTS.md", "docs/ok.md", "CLAUDE.md", "docs/new.md"]) write(join(driftRoot, name), "# x\n");
for (const name of ["AGENTS.md", "docs/ok.md"]) utimesSync(join(driftRoot, name), OLD, OLD);
write(join(health, driftKey, "settings.json"), { root: driftRoot });
write(join(health, driftKey, "summary.json"), { at: "2026-11-24T11:00:00.000Z", shown: "score", score: 61, label: "mixed", sessions: 9 });
write(join(health, driftKey, "report.json"), { project: { name: "drift", root: driftRoot }, health: { v1: { score: 61, label: "mixed", shown: "score", base: { analysed: 6, total: 9, needs: 40 }, grades: { served: 20, slow: 16, searched: 2, missed: 2, total: 40 }, penalty: { points: 2, unusedTokens: 1400 }, questions: [
    { key: "find", items: ["docs/gone.md", "docs/ok.md"].map((label) => ({ kind: "file", label, count: "2 needs" })) },
    { key: "close", items: [{ kind: "file", label: "docs/new.md", count: "2 needs", steps: 2 }] },
    { key: "lean", items: [{ kind: "start-item", label: "AGENTS.md", count: "1,400 tokens", tokens: 1400 }] },
  ] } },
  fixes: { total: 3, list: [
    { id: "x1", kind: "no-route", needs: 5, files: ["docs/gone.md"], target: "AGENTS.md", text: "In AGENTS.md, add a link to docs/gone.md.", question: "find" },
    { id: "x2", kind: "told", needs: 1, files: [], target: "CLAUDE.md", text: "Add this fact to CLAUDE.md: \"Use metres\".", question: "told" },
    { id: "x3", kind: "no-route", needs: 2, files: ["docs/ok.md"], target: "AGENTS.md", text: "In AGENTS.md, add a link to docs/ok.md.", question: "find" },
    { id: "x4", kind: "no-route", needs: 2, files: ["docs/new.md"], target: "AGENTS.md", text: "In AGENTS.md, add a link to docs/new.md.", question: "find" }] },
  startLoad: { items: [{ path: "AGENTS.md", tokens: 40 }] }, contextFiles: [{ path: "AGENTS.md", tokens: 40 }], map: { totals: { brokenLinks: 0 }, files: [{ path: "CLAUDE.md", steps: 0 }] } });
const drift = healthView({ project: driftKey });
check("At each load the view looks at the files of each saved change: gone when a file is gone, changed when a file that it is about changed after the report, and not when only its target (the file it edits) changed", drift.stale === 2 && drift.fixes.map((fix) => fix.stale ?? "ok").join(",") === "gone,ok,ok,changed", drift.fixes.map((fix) => fix.stale ?? "ok").join(","));
check("Errors about deleted files disappear while edited files keep their findings", drift.errors.some(({ items }) => items.some(({ paths }) => paths.includes("docs/ok.md"))) && drift.errors.find(({ kind }) => kind === "far")?.items[0]?.paths.includes("docs/new.md") === true && drift.errors.every(({ items }) => items.every(({ paths }) => !paths.includes("docs/gone.md"))));
check("Unused start files appear as errors only when they lower the score", drift.scoreMath?.penalty === 2 && drift.errors.find(({ kind }) => kind === "unused")?.items[0]?.paths.includes("AGENTS.md") === true && !view.errors.some(({ kind }) => kind === "unused"));
let refused = "";
try { healthView({ project: "no-such-project-000000" }); } catch (error) { refused = (error as Error).message; }
check("A report folder that does not exist is refused", refused === "No report of this project.", refused);
let notOurs = "";
try { await sessionRead({ project: key, session: "33333333-cccc" }); } catch (error) { notOurs = (error as Error).message; }
check("A session that is not a session of the project is not opened", notOurs === "This session is not a session of the project.", notOurs);

// ---------- what the page draws ----------
let dashboardFileReads: (turns: SessionView["turns"]) => Array<{ label: string; tokens: number | null }>;
const vite = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
try {
  const page = await vite.ssrLoadModule("/src/dashboard.tsx");
  const generation = await vite.ssrLoadModule("/src/dashboard-generation.tsx");
  const operationalDetail = /\$\s*\d|\b(?:USD|budget|account|Opus|Sonnet|tokens?|calls?)\b/i;
  const confirmDraft = renderToStaticMarkup(h(generation.GenerationConfirmation, { version: baseline.name }));
  check("Generation explains its saved inputs, the quote check, and that the user chooses the questions to save",
    [baseline.name, "An agent reads", "context files", "analyzed sessions", "your tasks and corrections", "checks quotes", "choose which questions to save"].every((word) => confirmDraft.includes(word)) &&
    !operationalDetail.test(confirmDraft));
  const drawDraft = (batch: BenchGeneratedBatch, stale = false) => renderToStaticMarkup(h(generation.GeneratedQuestions, {
    batch, stale, chosen: ["q-first"], disabled: false, toggle() {},
  }));
  const draftReview = drawDraft(generatedFixture);
  const staleReview = drawDraft(generatedFixture, true);
  const emptyReview = drawDraft({ ...generatedFixture, candidates: [] });
  check("Draft review renders only eligible options, shows both kinds of evidence and flags empty or stale drafts",
    (draftReview.match(/type="checkbox"/g) ?? []).length === 2 && (draftReview.match(/checked=""/g) ?? []).length === 1 &&
    [generatedQuestion.question, generatedQuestion.answer, generatedQuestion.source, generatedQuestion.quote, "From your corrections",
      "Use the next midnight cutoff.", generatedFixture.setProblems[0]!].every((word) => draftReview.includes(word)) &&
    (staleReview.match(/disabled=""/g) ?? []).length === 2 && emptyReview.includes("no questions to save"));
  dashboardFileReads = page.topFileReads;
  const analysis = (phase: string, more: object = {}) => ({ estimate: { sessions: 3, total: 5, model: "sonnet" }, looking: false, problem: null, phase, run: { state: "none" }, open() {}, close() {}, start: async () => {}, stop: async () => {}, ...more });
  const bench = { state: benchFixture, available: true, run: { state: "none" } };
  const draw = (value: unknown, target: unknown, state: unknown, benchmarks: unknown = bench) =>
    renderToStaticMarkup(h(page.DashboardPage, { view: value, target, analysis: state, bench: benchmarks }));
  const filled = (markup: string) => (markup.match(/class="page-main-act"/g) ?? []).length;
  const place = await vite.ssrLoadModule("/src/keep-place.ts");
  const scored = draw(view, { project: key }, analysis("idle"));
  const nothingPending = draw(view, { project: key }, analysis("idle", { estimate: { sessions: 0 } }), {
    ...bench, state: { ...benchFixture, questions: [] },
  });
  check("Request inspection stays available and closed when there is nothing to run",
    ["analysis", "benchmark"].every((operation) => nothingPending.includes(`data-dash-inspect="${operation}"`)) &&
    (nothingPending.match(/<summary>Inspect requests<\/summary>/g) ?? []).length === 2 &&
    !/data-dash-analyze|data-dash-bench-run|data-dash-request-view|Loading requests/.test(nothingPending));
  const inspector = await vite.ssrLoadModule("/src/dashboard-requests.tsx");
  const drawRequests = (reply: BenchInspectReply, recorded: boolean) => renderToStaticMarkup(h(inspector.RequestDetails, { reply, recorded }));
  const previewRequests = drawRequests(inspectionFixture, false);
  const recordedRequests = drawRequests(inspectionFixture, true);
  const conditional = drawRequests({ ...inspectionFixture, preview: { steps: [inspectionFixture.preview.steps[1]!] } }, false);
  const oldRun = drawRequests({ ...inspectionFixture, recorded: { id: "older-run", steps: [] } }, true);
  check("Request details distinguish preview and recording and preserve literal whitespace and markup",
    previewRequests.includes('data-dash-request-view="preview"') && previewRequests.includes("\nStart here.\n\tRead &lt;script&gt; literally.\n") &&
    previewRequests.includes("\n{\n  &quot;task&quot;: &quot;tides &amp; charts&quot;\n}\n") && !previewRequests.includes("<script>") &&
    [requestStep.location, "Working folder", "Read, Grep", "docs/configuration.md"].every((word) => previewRequests.includes(word)) &&
    recordedRequests.includes('data-dash-request-view="recorded"') && recordedRequests.includes(recordedRequest.cwd!) &&
    recordedRequests.includes("{&quot;previous&quot;:true}") && conditional.includes("Runs only if the draft needs repair.") &&
    conditional.includes("No exact input is available before the run.") && oldRun.includes("The exact requests were unavailable for this run."));
  const early = draw(thin, { project: bareKey }, analysis("idle"));
  const heldPage = draw(held, { project: heldKey }, analysis("idle"));
  const asking = draw(view, { project: key }, analysis("asking", { estimate: { sessions: 3, total: 5, model: "sonnet", cost: { low: 0.09, high: 4.3 } } }));
  const running = draw(view, { project: key }, analysis("running", { run: { state: "running", calls: true, sessions: 3 } }));
  check("The Dashboard shows the numeric score and the worked sum, with no report subtitle or routes bar", scored.includes("62") && scored.includes("of 100") && scored.includes("How this is scored") && scored.includes("219") && !/data-dash-at|data-dash-routes|>Mixed<|Suggested changes|What the report found|Check the files again/.test(scored));
  check("The Dashboard gives the reason when a score is missing", early.includes("No score yet") && early.includes(thin.scoreReason ?? "missing reason") && heldPage.includes("No score yet") && heldPage.includes(held.scoreReason ?? "missing reason") && !heldPage.includes(">76<"));
  const confirmAnalysis = asking.match(/data-dash-ask=""[^>]*>.*?<\/div>/s)?.[0] ?? "";
  check("Analyze explains the session input and Dashboard updates, offers an unchecked automatic trigger, and can be stopped",
    scored.includes("Analyze 3 sessions") && !scored.includes("data-dash-start") &&
    ["session records", "files and facts", "context health score", "list of errors", "Analyze when a Claude Code session ends", "data-dash-start", "data-dash-also"].every((word) => confirmAnalysis.includes(word)) &&
    !/<input(?=[^>]*data-dash-also)(?=[^>]*checked="")/.test(confirmAnalysis) && !operationalDetail.test(confirmAnalysis) &&
    running.includes("Analyzing 3 sessions") && running.includes("data-dash-stop"));
  const askingFresh = draw(view, { project: key }, analysis("asking", { looking: true }));
  const lost = draw(view, { project: key }, analysis("lost", { run: { state: "running" } }));
  const failed = draw(view, { project: key }, analysis("failed", { run: { state: "failed", error: "The analysis stopped early." } }));
  check("Analysis waits for a new estimate, shows failures, and can reconnect to a run", /<button[^>]*disabled=""[^>]*data-dash-start/.test(askingFresh) && failed.includes("The analysis stopped early.") && lost.includes("data-dash-again"));
  check("Session rows can open in place and keep the session name and read total", scored.includes("Tide cache") && scored.includes("52,000") && scored.includes('data-dash-session="11111111-aaaa"') && scored.includes("data-dash-session-toggle"));
  place.placePart("session " + MEASURED, true);
  const expandedSession = draw(view, { project: key }, analysis("idle"));
  place.placePart("session " + MEASURED, undefined);
  check("Opening a session keeps its row in place, loads its reads, and links to the full session", expandedSession.includes("Loading session reads") && expandedSession.includes("Open full session") && expandedSession.includes("/session/" + MEASURED) && !scored.includes("Open full session"));
  place.placePart("order", "tokens");
  const byTokens = draw(view, { project: key }, analysis("idle"));
  place.placePart("order", undefined);
  const withMarks = draw(view, { project: key }, analysis("idle", { estimate: { sessions: 1, total: 3, model: "sonnet", ids: [NEWER], skipped: [{ id: EARLIER, reason: "one-message" }] } }));
  check("Sessions sort by read tokens and preserve waiting and skipped labels", byTokens.indexOf('data-dash-session="' + MEASURED) < byTokens.indexOf('data-dash-session="' + NEWER) && withMarks.includes("Waits for an analysis") && withMarks.includes("One message only, not analyzed"));
  const benchmarkPage = await vite.ssrLoadModule("/src/dashboard-benchmarks.tsx");
  const confirmBenchmark = renderToStaticMarkup(h(benchmarkPage.BenchmarkConfirmation, { name: baseline.name, questions: 2 }));
  check("Benchmark confirmation names the version, what the agent uses and checks, and where results are saved",
    ["Run 2 questions", baseline.name, "saved context files", "questions without a result", "expected answers", "saves each result for this version"].every((word) => confirmBenchmark.includes(word)) &&
    !operationalDetail.test(confirmBenchmark));
  const collapsed = "docs/page-6.md";
  const prompt = page.fixPrompt(view.errors, benchmarkPage.benchmarkFailures(benchFixture));
  check("Copy includes every error including collapsed rows, the benchmark question, both answers and the citation", !scored.includes(collapsed) && scored.includes("4 more") && [collapsed, benchFixture.questions[0]!.question, "Each morning at 6", "At noon", "docs/configuration.md"].every((word) => prompt.includes(word)) && /list.*chang/i.test(prompt) && !prompt.includes("{{errors}}"));
  check("The fix prompt identifies a needed fact in a file without a route", (prompt.match(/Use UTC for cache timestamps/g) ?? []).length === 1 && (prompt.match(/Keep answers brief/g) ?? []).length === 1 && prompt.includes("docs/limits.md"));
  check("One copy button covers all errors, with failed benchmarks first", (scored.match(/data-dash-copy-fix/g) ?? []).length === 1 && scored.includes("What is wrong") && scored.indexOf(benchFixture.questions[0]!.question) < scored.indexOf("Keep answers brief") && scored.includes("data-dash-errors"));
  const benchmarkHeadings = (markup: string) => (markup.match(/<h2[^>]*>Benchmarks<\/h2>/g) ?? []).length;
  const fullBench = scored.slice(scored.indexOf('data-dash-benchmarks=""'));
  check("A populated Dashboard has one Benchmarks heading with both results, the questions, and the actions", benchmarkHeadings(scored) === 1 && fullBench.includes("Working baseline") && fullBench.includes("1 of 4 answered") && fullBench.includes("Original: 1 of 4") && fullBench.includes(benchFixture.questions[0]!.question) && ["data-dash-bench-run", "data-dash-bench-add", "data-dash-bench-save"].every((action) => fullBench.includes(action)));
  const emptyBench = draw(thin, { project: bareKey }, analysis("idle"), { ...bench, state: { versions: [], current: null, working: null, comparison: null, questions: [] } });
  check("An empty Dashboard has one Benchmarks heading with one setup sentence and both setup actions", benchmarkHeadings(emptyBench) === 1 && emptyBench.includes("Save a version and add a question to test what your agent can find.") && emptyBench.includes("data-dash-bench-save") && emptyBench.includes("data-dash-bench-add") && !/No benchmark questions yet|data-dash-bench-run/.test(emptyBench));
  place.placePart("benchmark baseline missed", true);
  const expandedBench = draw(view, { project: key }, analysis("idle"));
  place.placePart("benchmark baseline missed", undefined);
  const benchRow = expandedBench.match(/data-dash-bench-question="missed".*?<\/li>/s)?.[0] ?? "";
  check("A failed row opens to show its expected answer, answer, and cited file beside the two verdicts", ["Working baseline: Missed", "Original: Found", "Each morning at 6", "At noon", "<code>docs/configuration.md</code>"].every((word) => benchRow.includes(word)) && !scored.includes("dash-answer"));
  const benchRunning = draw(view, { project: key }, analysis("idle"), { ...bench, run: { state: "running", completed: 1, questions: 5 } });
  check("A running benchmark shows its progress and offers Stop", benchRunning.includes("Running benchmarks: 1 of 5 done") && benchRunning.includes("data-dash-bench-stop") && !benchRunning.includes("data-dash-bench-run"));

  const autoOn = draw({ ...view, auto: { on: true, last: null } }, { project: key }, analysis("idle"));
  check("Automatic analysis explains what starts it and shows Turn off only when enabled", autoOn.includes("Analysis starts when a Claude Code session ends") && autoOn.includes("Turn off") && !scored.includes('role="switch"') && !scored.includes("Turn off"));
  // No context analysis on the machine: one calm state, the words that say why, and one sentence for the agent with
  // Copy for your agent as the one filled button. The sentence names only the tools that are missing.
  const kit = await vite.ssrLoadModule("/src/page-kit.tsx"), sessionKit = await vite.ssrLoadModule("/src/session-page.tsx");
  const noTool = { ...thin, state: "tool-missing", needs: 0, parts: [], recent: [], handbook: "local-tides" };
  const missing = draw({ ...noTool, missing: ["context-health"] }, { instance: "local-tides" }, analysis("idle", { estimate: null }));
  const ONE = "Install context-health on this Mac with npm install -g context-health (context-health needs Node.js 24 or later, show-context needs Node.js 22 or later).";
  const BOTH = "Install context-health and show-context on this Mac with npm install -g context-health show-context (context-health needs Node.js 24 or later, show-context needs Node.js 22 or later).";
  check("Without context-health the Dashboard offers no run", !/data-dash-start|data-dash-bench-run/.test(missing));
  check("Installation copy names only the tools that are missing and agrees with the session page", kit.installLine(["show-context"]) === sessionKit.INSTALL && kit.installLine(["context-health"]) === ONE && kit.installLine(["context-health", "show-context"]) === BOTH, kit.installLine(["show-context"]));
  const wait = draw(view, { project: key }, analysis("idle", { estimate: null, looking: true }));
  check("While gcontext asks what waits, the page says that it looks for new sessions", wait.includes("Looking for sessions to analyze"));
  const common = await vite.ssrLoadModule("/src/common.tsx");
  check("The routes of the Dashboard keep their form", ["#/home/tides/dashboard", "#/home/tides", "#/home/tides/rules", `#/project/${key}`].every((hash) => common.routeHash(common.parseRoute(hash)) === hash));
  // The key of a project is the name of its folder: a space or another sign is encoded in the address, and comes back.
  const spaced = "My App #2?-abc123", same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  const projectRoutes = [key, spaced].flatMap((item) => [{ screen: "project", key: item }, { screen: "project", key: item, view: "map" }, { screen: "project", key: item, view: "history" }, { screen: "project", key: item, view: "session", id: "11111111-aaaa" }]);
  const trips = projectRoutes.map((item) => ({ item, hash: common.routeHash(item) as string }));
  check("parseRoute and routeHash agree on each page of a project, also with a key that has a space and other signs", trips.every(({ item, hash }) => same(common.parseRoute(hash), item) && common.routeHash(common.parseRoute(hash)) === hash) && trips[5]!.hash === "#/project/My%20App%20%232%3F-abc123/map", trips.map((trip) => trip.hash).join(" "));
  check("An address with a broken key or a key that is a path is not a project page", ["#/project/..", "#/project/a%2Fb", "#/project/%E0%A4", "#/project/x/session/../y"].every((hash) => common.parseRoute(hash).screen === "instances"));
  // The rows of the home page, drawn one time with the projects and the scores that the server gives.
  const homeRows = healthProjects().projects;
  const drawnRows = renderToStaticMarkup(h(page.ProjectRows, { rows: homeRows }));
  check("The home list draws one row for each project, with its name, its line, and its score and level or No score yet", homeRows.length === 4 && (drawnRows.match(/data-project-row="/g) ?? []).length === 4 && /data-project-row="tides-[0-9a-f]{6}".*?<strong>tides<\/strong><small data-do="">3 suggested changes\.<\/small><\/span><span class="dash-row-score" data-level="mixed"><b>62<\/b>.*?Mixed<small data-row-report="">Report of /s.test(drawnRows) && /<strong>empty-project<\/strong>.*?No score yet/s.test(drawnRows) && /<strong>held<\/strong>.*?No score yet/s.test(drawnRows) && renderToStaticMarkup(h(page.RowScore, {})).includes("No score yet"), homeRows.map((row) => `${row.name}:${row.score}`).join(","));
  const screen = await vite.ssrLoadModule("/src/project-screen.tsx");
  const scoreRow = (score: number | null, fixes: number) => renderToStaticMarkup(h(page.RowScore, { score: { score, label: score == null ? null : "mixed", at: "2026-11-24T11:00:00.000Z", fixes, waits: 0 }, now: new Date("2026-12-01T10:00:00.000Z") }));
  check("A row says the day of its report under the score, when the report has a score or suggested changes, and a report that only counted files has no day", scoreRow(61, 0).includes('Mixed<small data-row-report="">Report of 24 Nov</small>') && scoreRow(null, 2) === '<span class="dash-row-score">No score yet<small data-row-report="">Report of 24 Nov</small></span>' && scoreRow(null, 0) === '<span class="dash-row-score">No score yet</span>', scoreRow(null, 2));
  const loadingBar = renderToStaticMarkup(h(screen.ProjectScreen, { project: spaced, route: { screen: "project", key: spaced } }));
  check("While the project loads, its top bar has the name of the folder from the key, never the raw key, and the five tabs", loadingBar.includes('data-project-name="">My App #2?</a>') && !loadingBar.includes("abc123<") && (loadingBar.match(/data-(?:dashboard|handbook|rules|review|agents)-link=""/g) ?? []).length === 5);
  const shell = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
  const home = (on: boolean) => renderToStaticMarkup(h(shell.HomePage, { instances: [], dashboard: on, health: on }));
  check("The home page is Your projects with the Dashboard, and Your handbooks with none", home(true).includes(">Your projects<") && home(false).includes(">Your handbooks<"));
  check("The empty list of a local viewer has one way to start: the sentence for the agent, and what then happens, with no bare Start a handbook; gcontext serve keeps its page", (() => { const empty = renderToStaticMarkup(h(shell.HomePage, { instances: [], dashboard: true, health: true, given: { projects: [], handbooks: {}, ready: true } })); return empty.includes("data-home-empty") && !empty.includes("data-new-link") && empty.includes("The agent sets up a handbook for that project and connects it to Claude Code. The project then shows up here by itself."); })() && home(false).includes("data-new-link") && !renderToStaticMarkup(h(shell.HomePage, { instances: [{ name: "local-tides", traces: "/d/t", handbook: "/h/t", inputs: [], local: true, todo: 0 }], dashboard: true, health: true })).includes("data-new-link"));
  check("A row of a handbook with something to do says of what: sessions to review", renderToStaticMarkup(h(shell.HomePage, { instances: [{ name: "local-tides", traces: "/d/t", handbook: "/h/t", inputs: [], local: true, todo: 3 }], dashboard: true, health: true })).includes(">3 sessions to review. No change yet.<") && renderToStaticMarkup(h(shell.HomePage, { instances: [{ name: "x", traces: "/d/x", handbook: "/h/x", inputs: [], todo: 3 }], dashboard: false })).includes(">3 to do. No change yet.<"));
  check("The list of projects says in one line what the score is", home(true).includes("Each score says how well your agent finds what it needs in the files of a project, from 0 to 100.") && !home(false).includes("Each score says"));
  // A local viewer with no context analysis: still Your projects, a handbook still opens on its Dashboard, and the list
  // says one time, over the rows, why no row has a score, with the sentence for the agent.
  const rowOf = (name: string) => ({ name, traces: `/d/${name}`, handbook: `/h/${name}`, inputs: [], local: true, todo: 0 });
  const noToolList = renderToStaticMarkup(h(shell.HomePage, { instances: [rowOf("local-tides"), rowOf("local-other")], dashboard: true, health: false, missing: ["context-health"] }));
  check("No context analysis: the list is still Your projects, says one time why no row has a score with the sentence for the agent, and no row has a score", noToolList.includes(">Your projects<") && (noToolList.match(/data-home-tool=""/g) ?? []).length === 1 && noToolList.includes("Each project gets a score from 0 to 100 for how well your agent finds what it needs in its files. The scores need context-health, which is not on this Mac yet. To add it, give this sentence to your agent. The scores show here when it is done.") && noToolList.includes(`<code>${ONE}</code>`) && (noToolList.match(/data-home-row="/g) ?? []).length === 2 && !/dash-row-score|No score yet|Context health<|Each score says/.test(noToolList) && filled(noToolList) === 0 && noToolList.indexOf("data-home-tool") < noToolList.indexOf("data-home-row"));
  const emptyNoTool = renderToStaticMarkup(h(shell.HomePage, { instances: [], dashboard: true, health: false, missing: ["context-health", "show-context"] }));
  check("No context analysis and no project yet: the sentence for the tools names both, and its copy is no filled button, so the sentence that starts a handbook stays the main action", filled(emptyNoTool) === 0 && emptyNoTool.includes(`<code>${BOTH}</code>`) && /class="page-act" data-tool-copy="">Copy for your agent</.test(emptyNoTool));
  const ctx = await vite.ssrLoadModule("/src/context-pages.tsx");
  const mapNoTool = renderToStaticMarkup(h(ctx.ContextMapView, { map: { state: "tool-missing", missing: ["context-health"], name: "tides", path: "~/tides", at: null, start: { tokens: 0, items: [], later: 0 }, files: { count: 0, tokens: 0 }, groups: [], heaviest: [], broken: { total: 0, list: [] }, unreached: { total: 0, tokens: 0, list: [] }, needed: null } }));
  const historyNoTool = renderToStaticMarkup(h(ctx.HistoryPageView, { view: { state: "tool-missing", missing: ["context-health", "show-context"], name: "tides", path: "~/tides", at: null, reports: [], versions: null, weeks: [], now: { direct: null, averageSteps: null, sessions: 0, analysed: 0 } } }));
  check("No context analysis: the Context map and History have the words of the Dashboard and the sentence for the agent", mapNoTool.includes(">Context map<") && mapNoTool.includes("This page needs context-health, which is not on this Mac yet.") && mapNoTool.includes(`<code>${ONE}</code>`) && filled(mapNoTool) === 1 && historyNoTool.includes(">History<") && historyNoTool.includes(`<code>${BOTH}</code>`) && filled(historyNoTool) === 1);
  const app = await vite.ssrLoadModule("/src/app.tsx");
  check("The browser tab names the project and the page", app.pageTitle({ screen: "project", key }) === "tides · Home" && app.pageTitle({ screen: "project", key, tab: "problems" }) === "tides · Problems" && app.pageTitle({ screen: "project", key, tab: "score" }) === "tides · Home" && app.pageTitle({ screen: "project", key, tab: "intents" }) === "tides · Relearning" && app.pageTitle({ screen: "project", key, view: "session", id: "x" }) === "tides · Session" && app.pageTitle({ screen: "project", key, view: "map" }) === "tides · Context map" && app.pageTitle({ screen: "instances" }) === "Your projects · gcontext", app.pageTitle({ screen: "project", key }));
  check("Detail tabs identify the saved change or capture", ["change", "receipt"].every(field => app.pageTitle({ screen: "home", name: "tides", [field]: "example" }) === "tides · Handbook changes") && app.pageTitle({ screen: "capture", instance: "tides", dir: "example", piece: null, step: null }).endsWith(" · Capture details"));
  const top = await vite.ssrLoadModule("/src/home.tsx"), appShell = await vite.ssrLoadModule("/src/app-shell.tsx");
  const bar = (on: boolean) => renderToStaticMarkup(h(appShell.ProjectShell, { name: "tides", traces: "/d", running: false, dashboard: on, page: "Files", current: "files" }));
  // Every local viewer has the project screen (src/local/health-tool.ts), and gcontext serve has its own bar: the Problems
  // item does not wait for the page to know it, so it is there from the first view on.
  check("The sidebar of a handbook has the Problems item from the first view on, before the page knows its project screen", bar(true).includes("><span>Problems</span>") && bar(false).includes("><span>Problems</span>"));
  const fullBar = renderToStaticMarkup(h(appShell.ProjectShell, { name: "local-tides", title: "tides", traces: "/d", running: false, dashboard: true, project: key, current: null, page: "Context map" }));
  check("With the report folder, the Home item of a handbook opens the project screen and Problems its table, the older Context map marks no item, and the path bar shows the name of the project and the page", [`href="#/project/${key}" data-home-link="" class="side-item"><span>Home<`, `href="#/project/${key}/problems" data-dashboard-link="" class="side-item"><span>Problems<`, 'data-project-name="">tides<', ">Files<", ">Rules<", '<span class="path-page" aria-current="page">Context map</span>'].every((word) => fullBar.includes(word)) && !/<a [^>]*aria-current="page"/.test(fullBar));
  // The one shell of a project with a handbook: the same items in the same order on each of its pages.
  const tabsOf = (markup: string) => [...markup.matchAll(/<a href="[^"]*"(?: aria-current="page")? data-(\w+)-link=""/g)].map((found) => found[1]).join(",");
  const reviewBar = renderToStaticMarkup(h(appShell.ProjectShell, { name: "local-tides-0123456789ab", traces: "/d", running: false, dashboard: true, project: key, current: "review", page: "Review", todo: 3 }));
  check("Every page of a project with a handbook has one sidebar: Home, Review, Problems, Relearning, Tests, Files, Versions, Rules, Agents, with no Sessions, no Advanced and no Settings", tabsOf(fullBar) === "home,review,dashboard,relearning,tests,handbook,versions,rules,agents" && tabsOf(reviewBar) === tabsOf(fullBar) && !/>(Sessions|Advanced|Settings)</.test(fullBar + reviewBar), tabsOf(reviewBar));
  check("The path bar names the folder of the project, never the long name of the handbook, the name leads to the project screen, and Review has the To do count of the home row only when it is over 0", reviewBar.includes(`class="path-project" href="#/project/${encodeURIComponent(key)}" title="local-tides-0123456789ab" data-project-name="">tides<`) && /aria-current="page" data-review-link="" class="side-item"><span>Review<\/span><span class="side-count" data-todo-count="">.*?3<span class="visually-hidden"> to do/.test(reviewBar) && !bar(true).includes("data-todo-count"), reviewBar.match(/<nav aria-label="Main navigation".*?<\/nav>/)?.[0] ?? "");
  const old = await vite.ssrLoadModule("/src/inspection-workspace.tsx");
  check("The review pages of a local handbook mark the right item: sessions and captures are Review, Agents is Agents, the older Handbook page is Files", ["sessions", "history", "handbook", "rules", "gcontext", "connection"].map((mode) => old.projectTab(mode)).join() === "review,review,files,rules,rules,agents");
  const notHere = renderToStaticMarkup(h(top.Missing, { error: "No handbook local-x-000000000000 in /tmp/data. Run gcontext setup in the project folder." }));
  check("A handbook that is not on the machine gives a sentence for the agent with Copy for your agent, and no command or data path", notHere.includes("give this sentence to your agent") && notHere.includes("Copy for your agent") && !/Run gcontext|\/tmp\/data/.test(notHere));
  check("The line of a project in the list says what its Dashboard has", page.projectLine({ score: 62, label: "mixed", at: "x", fixes: 3, waits: 3 }) === "3 suggested changes." && page.projectLine({ score: null, label: null, at: "x", fixes: 0, waits: 1 }) === "1 session waits for an analysis." && page.projectLine({ score: 80, label: "good", at: "x", fixes: 0, waits: 0 }) === "No change to suggest." && page.projectLine({ score: null, label: null, at: "x", fixes: 0, waits: 0 }) === "No session to analyze yet.");
  // Older thin reports and current reports can both carry proof that history was checked.
  const shortHistory = {
    status: "not-enough", checks: { enough: false, searchRate: null, typedFactRate: null },
    grades: { served: { needs: 0 }, other: { needs: 0 } },
  };
  const failedHistory = { status: "fail", checks: { enough: true, searchRate: false, typedFactRate: true }, grades: { served: { needs: 10 }, other: { needs: 10 } } };
  const oldReports = [
    { name: "old-proven", shown: "thin", needs: 20, score: 75, proof: { status: "pass", checks: { enough: true, searchRate: true, typedFactRate: true }, grades: { served: { needs: 10 }, other: { needs: 10 } } } },
    { name: "old-no-commits", shown: "thin", needs: 30, score: 67, proof: { ...shortHistory, sessions: { used: 0, leftOut: Array.from({ length: 4 }, () => ({ reason: "no-commit-before" })) } } },
    { name: "no-git", shown: "not-proven", needs: 20, score: 55, proof: { ...shortHistory, text: "The project is not a git repository." } },
    { name: "short-history", shown: "not-proven", needs: 20, score: 0, proof: { ...shortHistory, grades: { served: { needs: 0 }, other: { needs: 5 } } } },
    { name: "history-failed", shown: "not-proven", needs: 20, score: 60, proof: failedHistory },
    { name: "old-no-proof", shown: "thin", needs: 30, score: 67, proof: null },
    { name: "malformed-proof", shown: "not-proven", needs: 30, score: 67, proof: { ...shortHistory, grades: { served: { needs: "0" } } } },
    { name: "missing-score", shown: "not-proven", needs: 30, score: null, proof: shortHistory },
  ];
  for (const { name, shown, needs, score, proof } of oldReports) {
    const root = join(run, name), key = projectKey(root), folder = join(health, key);
    mkdirSync(root, { recursive: true });
    write(join(folder, "settings.json"), { root });
    write(join(folder, "summary.json"), { shown, score, label: "mixed", needs, at: "2026-11-24T11:00:00.000Z" });
    write(join(folder, "report.json"), { project: { name, root }, health: { v1: { shown, score, label: "mixed", base: { analysed: 4, total: 4, needs }, proof } } });
  }
  const oldRows = healthProjects().projects;
  const oldView = (name: string) => healthView({ project: projectKey(join(run, name)) });
  const oldRow = (name: string) => oldRows.find((row) => row.name === name);
  const proven = oldView("old-proven"), noCommits = oldView("old-no-commits");
  check("An older report with four sessions, 20 needs and passing proof shows the saved confirmed score on both pages", proven.state === "score" && proven.score === 75 && proven.label === "mixed" && oldRow("old-proven")?.score === 75 && proven.scoreEstimate == null);
  const estimatePage = draw(noCommits, { project: noCommits.key }, analysis("idle"));
  const scoredDetails = estimatePage.match(/<details[^>]*data-dash-how=.*?<\/details>/s)?.[0] ?? "";
  const estimateRow = renderToStaticMarkup(h(page.RowScore, { score: oldRow("old-no-commits") }));
  check("The Dashboard and Projects row label 67 as an estimate and keep it separate from the confirmed score", noCommits.state === "not-proven" && noCommits.score === null && noCommits.scoreEstimate === 67 && oldRow("old-no-commits")?.score === null && oldRow("old-no-commits")?.scoreEstimate === 67 && estimatePage.includes("<b>67</b><span>of 100</span><span>Estimate</span>") && !estimatePage.includes("No score yet") && estimateRow.includes("<b>67</b> Estimate") && !estimateRow.includes("data-level="));
  check("The reason the check could not use sessions is inside the closed scoring details", Boolean(noCommits.scoreReason?.includes("no commit before they started") && scoredDetails.includes(noCommits.scoreReason) && !scoredDetails.split(">")[0]!.includes(" open=") && !estimatePage.replace(scoredDetails, "").includes(noCommits.scoreReason)));
  check("No repository or too few needs with a matching commit can both give an estimate, including a score of zero", oldView("no-git").scoreEstimate === 55 && oldRow("no-git")?.scoreEstimate === 55 && oldView("short-history").scoreEstimate === 0 && oldRow("short-history")?.scoreEstimate === 0);
  check("Failed, missing or malformed proof and missing scores never show an estimate", ["history-failed", "old-no-proof", "malformed-proof", "missing-score"].every((name) => {
    const value = oldView(name), row = oldRow(name);
    return value.score === null && value.scoreEstimate == null && row?.score === null && row.scoreEstimate == null;
  }));
  const css = readFileSync(join(repo, "viewer/src/dashboard.css"), "utf8");
  check("The styles of the Dashboard use the tokens: no hex color, no uppercase, no colored strip", css.length > 2000 && !/#[0-9a-f]{3,8}\b/i.test(css) && !/uppercase|border-(left|right): [2-9]px/.test(css));
  // The keeper of the place, on a window of the proof: a page that comes back tall enough gets its place, and a page that
  // stays shorter than its place stays where it is at the time limit (no jump to its bottom).
  {
    const heard = new Map<string, Set<() => void>>(), scrolls: number[] = [];
    const fake = { history: { scrollRestoration: "auto" } as Record<string, unknown>, location: { hash: "#/a" }, scrollY: 0, innerHeight: 800,
      addEventListener(name: string, run: () => void) { heard.set(name, (heard.get(name) ?? new Set()).add(run)); },
      removeEventListener(name: string, run: () => void) { heard.get(name)?.delete(run); },
      requestAnimationFrame: (run: () => void) => setTimeout(run, 5) as unknown as number, cancelAnimationFrame: (id: number) => clearTimeout(id),
      scrollTo(_x: number, y: number) { scrolls.push(y); fake.scrollY = y; } };
    const fire = (name: string) => { for (const run of heard.get(name) ?? []) run(); };
    const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
    const globals = globalThis as unknown as Record<string, unknown>;
    globals.window = fake; globals.document = { documentElement: { scrollHeight: 3000 } };
    place.PLACE_WAIT.ms = 200;
    const end = place.keepPlaces();
    fake.scrollY = 1500; fire("scroll");
    fake.location.hash = "#/b"; fire("hashchange");
    // Back to the page, which is short at first (its data loads) and then tall enough.
    (globals.document as { documentElement: { scrollHeight: number } }).documentElement.scrollHeight = 1000;
    fake.location.hash = "#/a"; fire("hashchange");
    await pause(60);
    (globals.document as { documentElement: { scrollHeight: number } }).documentElement.scrollHeight = 3000;
    await pause(60);
    const tall = [...scrolls];
    // Away and back again, and the page stays short past the time limit.
    fake.location.hash = "#/b"; fire("hashchange");
    (globals.document as { documentElement: { scrollHeight: number } }).documentElement.scrollHeight = 1000;
    scrolls.length = 0;
    fake.location.hash = "#/a"; fire("hashchange");
    await pause(400);
    const short = [...scrolls];
    end();
    place.PLACE_WAIT.ms = 6000;
    delete globals.window; delete globals.document;
    check("A page that comes back gets its place when it is tall enough, and a page that stays shorter is not scrolled at the time limit", JSON.stringify(tall) === "[0,1500]" && short.length === 0 && fake.history.scrollRestoration === "manual", `${JSON.stringify(tall)} ${JSON.stringify(short)}`);
  }
} finally { await vite.close(); }

// ---------- the run of an analysis, through the route ----------
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");
const route = workspaceRoute(repo, { run: (action: string, body: unknown) => workspaceAction(action, body) }) as unknown as (req: unknown, res: unknown) => Promise<void>;
const post = (action: string, body: unknown, headers: { host?: string; origin?: string } = {}) => new Promise<{ status: number; body: any }>((done) => {
  const chunks: string[] = [];
  const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: "POST", url: `/workspace/${action}`, headers: { host: "127.0.0.1", "content-type": "application/json", ...headers } });
  const res = { statusCode: 0, setHeader() {}, writeHead(status: number) { this.statusCode = status; return this; }, write(text: string) { chunks.push(String(text)); }, end(text?: string) { if (text) chunks.push(String(text)); let value: unknown = null; try { value = JSON.parse(chunks.join("")); } catch { /* not JSON */ } done({ status: this.statusCode, body: value }); } };
  void route(req, res);
});
const ended = async (target: object) => { for (let turn = 0; turn < 100; turn += 1) { const job = await post("health-job", target); if (job.body?.state !== "running") return job.body; await new Promise((done) => setTimeout(done, 100)); } return { state: "timeout" }; };

// The free check of the files, through the route. The report folder must stay as it was, byte for byte.
{
  const { readdirSync, statSync } = await import("node:fs");
  const folder = join(health, key);
  const snapshot = () => readdirSync(folder).sort().map((name) => `${name}:${statSync(join(folder, name)).mtimeMs}:${readFileSync(join(folder, name), "utf8").length}`).join("|") + "#" + readdirSync(health).sort().join(",");
  const before = snapshot(), callsBefore = calls().length;
  // First an older context-health, with no --read-only in its help text: the check counts with --no-calls --no-save.
  writeFileSync(join(run, "old-tool"), "");
  writeFileSync(slow + "-check", "");
  const [first, second] = await Promise.all([post("health-check", { project: key }), post("health-check", { project: key })]);
  const { unlinkSync } = await import("node:fs");
  unlinkSync(slow + "-check");
  const made = calls().slice(callsBefore), line = made[0] ?? "", out = line.split(" ")[line.split(" ").indexOf("--out") + 1] ?? "";
  check("Check the files again counts the files with no model call and no save, in a new temp folder, with the options of the project", first.status === 200 && made.length === 1 && /^--no-calls --no-open --no-save --out \S+ --cache \S+ --sessions 10 --intents-model sonnet --ignore user,skills$/.test(line) && !out.startsWith(health) && !out.startsWith(project), line);
  check("Two checks at the same time make one count", second.status === 200 && JSON.stringify(second.body) === JSON.stringify(first.body));
  check("The check gives the files now and the counts of the saved report", first.body?.now?.startTokens === 1892 && first.body?.now?.unreachable === 0 && first.body?.now?.broken === 1 && first.body?.now?.count === 5 && first.body?.was?.startTokens === 1772 && first.body?.was?.unreachable === 1 && first.body?.was?.broken === 2, JSON.stringify(first.body));
  check("The check writes nothing in the report folder or the data folder, keeps the score, and leaves no temp folder", snapshot() === before && healthView({ project: key }).score === 62 && !existsSync(dirname(out)), out);
  // A count that fails in the middle, after it wrote in its folder: the page gets the reason, and no temp folder stays.
  // A folder of an earlier check that a stopped viewer left goes at the next check when it is older than 10 minutes,
  // and a newer one stays.
  const { tmpdir } = await import("node:os"), { utimesSync } = await import("node:fs");
  const leftOld = join(tmpdir(), `gcontext-check-proof-old-${process.pid}`), leftNew = join(tmpdir(), `gcontext-check-proof-new-${process.pid}`);
  mkdirSync(join(leftOld, "report"), { recursive: true }); mkdirSync(leftNew, { recursive: true });
  const eleven = new Date(Date.now() - 11 * 60000);
  utimesSync(leftOld, eleven, eleven);
  writeFileSync(join(run, "fail-check"), "");
  const callsAtFail = calls().length;
  const failedCheck = await post("health-check", { project: key });
  unlinkSync(join(run, "fail-check"));
  const failLine = calls()[callsAtFail] ?? "", failOut = failLine.split(" ")[failLine.split(" ").indexOf("--out") + 1] ?? "";
  check("A check that fails says why and leaves no temp folder", failedCheck.status !== 200 && /The count stopped/.test(failedCheck.body?.error ?? "") && failOut !== "" && !existsSync(dirname(failOut)), `${failedCheck.status} ${failedCheck.body?.error} ${failOut}`);
  check("A check removes the folder of an earlier check older than 10 minutes, and keeps a newer one", !existsSync(leftOld) && existsSync(leftNew), `${existsSync(leftOld)} ${existsSync(leftNew)}`);
  // The newer folder is old now: the next check removes it, so the proof leaves nothing in the temp folder.
  utimesSync(leftNew, eleven, eleven);
  await post("health-check", { project: key });
  check("The next check removes that folder too, once it is old", !existsSync(leftNew));
  // context-health of tonight: its help text lists --read-only. A new version of the command (another time of its file)
  // is asked again, one time.
  const helpsAsked = () => (existsSync(log + ".full") ? readFileSync(log + ".full", "utf8") : "").split("\n").filter((line) => line.startsWith("--help")).length;
  const askedOld = helpsAsked();
  unlinkSync(join(run, "old-tool"));
  const later = new Date(Date.now() + 1000);
  utimesSync(join(tool, "bin", "context-health.mjs"), later, later);
  const atFresh = calls().length;
  const [freshOne, freshTwo] = await Promise.all([post("health-check", { project: key }), post("health-check", { project: key })]);
  const freshLine = calls()[atFresh] ?? "", freshOut = freshLine.split(" ")[freshLine.split(" ").indexOf("--out") + 1] ?? "";
  check("The help text is asked one time for each version of the command", askedOld === 1 && helpsAsked() === 2, `${askedOld} ${helpsAsked()}`);
  check("With a context-health that knows --read-only, Check the files again runs it with no saved option and no cache: it reads them itself", /^--read-only --no-open --out \S+$/.test(freshLine) && calls().length === atFresh + 1 && JSON.stringify(freshTwo.body) === JSON.stringify(freshOne.body), freshLine);
  const got = freshOne.body?.fresh;
  check("The check gives the changes that fit the files now, the saved changes that went away, and how many fresh changes name a file that is gone", freshOne.status === 200 && got?.fixes?.map((fix: { title: string }) => fix.title).join() === "Make docs/configuration.md easier to find" && got?.fixes?.[0]?.needs === 8 && got?.smaller?.length === 1 && got?.unfit === 1 && got?.gone?.map((fix: { title: string }) => fix.title).join() === "Link src/agents/index.md from AGENTS.md" && got?.kept?.join() === "x1,x11,x9" && got?.added === 0 && JSON.stringify(got?.counts) === JSON.stringify({ had: 4, done: 1, fit: 3, added: 0, unchecked: 0 }) && got?.unchecked?.length === 0 && freshOne.body?.now?.startTokens === 1779 && freshOne.body?.was?.startTokens === 1772, JSON.stringify(got));
  check("The read-only check leaves the report folder and the score as they were, and no temp folder", snapshot() === before && healthView({ project: key }).score === 62 && freshOut !== "" && !existsSync(dirname(freshOut)), freshOut);
  // Back to the older tool for the rest of the proof.
  writeFileSync(join(run, "old-tool"), "");
}
const estimate = await post("health-estimate", { project: key });
const again = await post("health-estimate", { project: key });
const estimates = () => calls().filter((line) => !line.includes("--no-save") && !line.includes("--read-only"));
check("A second question in the same minute does not start the command again", again.body?.sessions === 3 && estimates().length === 1);
check("The estimate asks the command and makes no run", estimate.status === 200 && estimate.body?.sessions === 3 && estimate.body?.total === 5 && estimate.body?.model === "sonnet" && estimates().join() === "--estimate", JSON.stringify(estimate.body));
check("The estimate gives the sessions that an analysis reads and the ones it leaves out with their reason, and drops an item with no reason", estimate.body?.ids?.length === 3 && estimate.body?.ids?.[0] === NEWER && JSON.stringify(estimate.body?.skipped) === JSON.stringify([{ id: EARLIER, reason: "one-message" }]) && estimate.body?.skippedTotal === 4, JSON.stringify(estimate.body));
const unconfirmed = await post("health-run", { project: key, calls: true });
check("A run with model calls and no confirmed click is refused before the command starts", unconfirmed.status === 400 && unconfirmed.body?.error === "Confirm the analysis before it makes model calls." && estimates().length === 1);
// The first look of a project with no report: a registered report folder is needed, so the proof registers the folder.
write(join(health, freshKey, "settings.json"), { root: fresh });
const noRecount = await post("health-run", { project: key, calls: false });
check("A project that has a report cannot be counted again with no analysis", noRecount.status === 400 && estimates().length === 1, `${noRecount.status}`);
const look = await post("health-run", { project: freshKey, calls: false });
const looked = await ended({ project: freshKey });
check("The first look runs with no model call, and the page then has a report", look.status === 202 && looked.state === "done" && calls().at(-1) === "--no-calls --no-open" && healthView({ project: freshKey }).state === "no-data", `${look.status} ${JSON.stringify(looked)}`);
const confirmed = await post("health-run", { project: freshKey, calls: true, confirmed: true, sessions: 3, auto: true });
const analyzed = await ended({ project: freshKey });
const after = healthView({ project: freshKey });
check("A confirmed run analyzes, and the report that the page reads next has the score", confirmed.status === 202 && confirmed.body?.sessions === 3 && analyzed.state === "done" && calls().at(-1) === "--yes --no-open" && after.state === "score" && after.score === 70, `${JSON.stringify(analyzed)} ${after.state}`);
writeFileSync(slow, "");
const long = await post("health-run", { project: freshKey, calls: true, confirmed: true });
const second = await post("health-run", { project: freshKey, calls: true, confirmed: true });
const other = await post("health-job", { project: key });
check("One run for a project: a second one waits, and another project is free", long.status === 202 && second.status === 409 && other.body?.state === "none", `${long.status} ${second.status} ${JSON.stringify(other.body)}`);
check("A page that comes back sees the run", (await post("health-job", { project: freshKey })).body?.state === "running");
const markFile = join(health, ".runs", `${freshKey}.json`);
check("The run is a file beside the reports, with its process", existsSync(markFile) && JSON.parse(readFileSync(markFile, "utf8")).calls === true);
// A second viewer process: its route has no run in memory. It finds the run by the file.
const route2 = workspaceRoute(repo, { run: (action: string, body: unknown) => workspaceAction(action, body) }) as unknown as (req: unknown, res: unknown) => Promise<void>;
const post2 = (action: string, body: unknown) => new Promise<{ status: number; body: any }>((done) => {
  const chunks: string[] = [];
  const req = Object.assign((async function* () { yield Buffer.from(JSON.stringify(body)); })(), { method: "POST", url: `/workspace/${action}`, headers: { host: "127.0.0.1", "content-type": "application/json" } });
  const res = { statusCode: 0, setHeader() {}, writeHead(status: number) { this.statusCode = status; return this; }, write(text: string) { chunks.push(String(text)); }, end(text?: string) { if (text) chunks.push(String(text)); let value: unknown = null; try { value = JSON.parse(chunks.join("")); } catch { /* not JSON */ } done({ status: this.statusCode, body: value }); } };
  void route2(req, res);
});
const seen = await post2("health-job", { project: freshKey }), twice = await post2("health-run", { project: freshKey, calls: true, confirmed: true });
check("Another viewer process sees the run and starts no second one", seen.body?.state === "running" && seen.body?.calls === true && twice.status === 409, `${JSON.stringify(seen.body)} ${twice.status}`);
const stopped = await post("health-stop", { project: freshKey });
check("Stop ends the run, the report stays as it was, and the file of the run is gone", stopped.body?.state === "stopped" && (await ended({ project: freshKey })).state === "stopped" && healthView({ project: freshKey }).score === 70 && !existsSync(markFile));
// A file of a run that ended, and a file with the number of a process that is not the analysis (this proof itself).
write(markFile, { pid: 2147480000, calls: true, sessions: 3 });
const stale = await post2("health-job", { project: freshKey });
check("A file of a run whose process is gone shows no run, and is removed", stale.body?.state === "none" && !existsSync(markFile), JSON.stringify(stale.body));
write(markFile, { pid: process.pid, calls: true, sessions: 3 });
const foreign = await post2("health-stop", { project: freshKey });
check("A file with the number of another process shows no run, Stop ends nothing, and the file is removed", foreign.body?.state === "none" && !existsSync(markFile) && process.exitCode === undefined, JSON.stringify(foreign.body));
// The address that /gcontext opens: the Dashboard when the context analysis is on the machine, else the sessions.
const { registration } = await import("../../src/local/registry.js");
const { projectDestination } = await import("../../src/local/door.js");
write(join(registration(project), "project.json"), { project, name: "local-tides", phase: "active", since: "", session: "", host: "claude", yesAt: "", mode: "full" });
const withTool = projectDestination("local-tides");
process.env.GCONTEXT_HEALTH_TOOL = join(run, "no-tool");
const withoutTool = projectDestination("local-tides");
process.env.GCONTEXT_HEALTH_TOOL = tool;
check("The registered project opens its project screen with context-health and its handbook without it", withTool === "/#/p/" + encodeURIComponent(key) && withoutTool === "/#/home/local-tides" && projectDestination("other") === "/", `${withTool} ${withoutTool}`);
check("A project with a handbook reads its report by the name of the handbook, and the home page has its score by that name", healthView({ instance: "local-tides" }).score === 62 && healthView({ instance: "local-tides" }).handbook === "local-tides" && healthProjects().handbooks["local-tides"]?.score === 62 && !healthProjects().projects.some((row) => row.name === "tides"));
check("The home page gets the folder of the project of a handbook, for the name of its row and the ways to its context pages", healthProjects().handbooks["local-tides"]?.project === "tides" && healthProjects().handbooks["local-tides"]?.key === key && healthView({ instance: "local-tides" }).key === key, JSON.stringify(healthProjects().handbooks["local-tides"]));
// The update by itself. The first analysis of that project had its choice checked (auto: true), so it is on. At the end of a
// session the analysis starts by itself, in the folder of the project or in a folder under it. Off: nothing starts.
{
  const tools = await import("../../src/local/health-tool.js");
  const wait = async (test: () => boolean) => { for (let turn = 0; turn < 60 && !test(); turn += 1) await new Promise((done) => setTimeout(done, 100)); return test(); };
  const full = () => existsSync(log + ".full") ? readFileSync(log + ".full", "utf8").trim().split("\n") : [];
  const autoRuns = (folder = fresh) => full().filter((line) => line === "check " + folder + " --yes --auto").length;
  check("The first analysis that the user starts turns on the update by itself when its choice is checked, and the page says so", healthView({ project: freshKey }).auto.on === true && healthView({ project: key }).auto.on === null);
  const before = autoRuns();
  mkdirSync(join(fresh, "src"), { recursive: true });
  await tools.requestCheck(join(fresh, "src"));
  check("At the end of a session the analysis of the project starts by itself", await wait(() => autoRuns() === before + 1), String(autoRuns()));
  check("The automatic check records when it started", healthView({ project: freshKey }).auto.last !== null);
  const defaultRuns = autoRuns(project);
  await tools.requestCheck(project);
  check("A project with a report starts a check when no switch choice was saved", await wait(() => autoRuns(project) === defaultRuns + 1));
  await post("health-stop", { project: key });
  // The run above still goes on (the stand-in is slow). Stop ends it, also a run that started by itself.
  const stopAuto = await post("health-stop", { project: freshKey });
  await wait(() => !existsSync(markFile));
  const single = autoRuns();
  // Three hook processes at the same instant, with the file of a run that ended still in place.
  write(markFile, { pid: 2147480000, calls: true, auto: true });
  const { spawn: start } = await import("node:child_process");
  const hook = (cwd: string) => new Promise<void>((done) => start(process.execPath, ["--import", "tsx", "-e", `const t = await import(${JSON.stringify(join(repo, "src/local/health-tool.ts"))}); await t.requestCheck(${JSON.stringify(cwd)});`, "--input-type=module"], { cwd: repo, env: process.env, stdio: "ignore" }).on("close", () => done()));
  await Promise.all([hook(fresh), hook(fresh), hook(join(fresh, "src"))]);
  check("Sessions that end in the same instant start one run, not more", await wait(() => autoRuns() > single) && (await new Promise((done) => setTimeout(done, 500)), autoRuns() === single + 1), String(autoRuns() - single));
  check("The Dashboard can stop a run that started by itself", stopAuto.body?.state === "stopped", JSON.stringify(stopAuto.body));
  await post("health-stop", { project: freshKey });
  const off = await post("health-auto", { project: freshKey, on: false });
  await wait(() => !existsSync(markFile) || !tools.liveRun(markFile, fresh));
  const count = autoRuns();
  await tools.requestCheck(fresh);
  await new Promise((done) => setTimeout(done, 400));
  check("The switch turns it off, and then the end of a session starts nothing", off.status === 200 && healthView({ project: freshKey }).auto.on === false && autoRuns() === count);
}
// The choice of the first question unchecked: the run starts, and the update by itself stays off.
{
  const declined = await post("health-run", { project: bareKey, calls: true, confirmed: true, sessions: 2, auto: false });
  await ended({ project: bareKey });
  check("A first run with the choice unchecked leaves the update by itself off", declined.status === 202 && healthView({ project: bareKey }).auto.on === false, `${declined.status} ${JSON.stringify(declined.body)}`);
  // A request with no choice at all (an older page, or another client) never turns the update by itself on.
  const before = healthView({ project: heldKey }).auto.on;
  const silent = await post("health-run", { project: heldKey, calls: true, confirmed: true, sessions: 1 });
  // The stand-in is slow here: the proof stops the run, the choice was written before the start.
  await post("health-stop", { project: heldKey });
  check("A first run with no auto field on a project with no choice leaves the update by itself off, never on", before === null && silent.status === 202 && healthView({ project: heldKey }).auto.on === false, `${before} ${silent.status} ${healthView({ project: heldKey }).auto.on}`);
  // The switch and the hook write .auto.json at the same instant: both writes stay.
  const tools = await import("../../src/local/health-tool.js");
  await tools.setAuto(heldKey, { on: true });
  await Promise.all([tools.setAuto(heldKey, { on: false }), tools.setAuto(heldKey, { last: "2026-11-30T11:00:00.000Z" }), tools.setAuto(bareKey, { last: "2026-11-30T11:00:00.000Z" })]);
  const both = healthView({ project: heldKey }).auto;
  check("A switch that turns off and a hook that writes the time of a run in the same instant both stay (.auto.json under a lock)", both.on === false && both.last === "2026-11-30T11:00:00.000Z" && healthView({ project: bareKey }).auto.on === false && !readdirSync(health).some((name) => name.endsWith(".tmp")), JSON.stringify(both));
}
// A folder whose name has a space and other signs: its key goes through the real route, and its page opens.
{
  const spacedRoot = join(run, "My App #2"), spacedKey = projectKey(spacedRoot);
  mkdirSync(spacedRoot, { recursive: true });
  write(join(health, spacedKey, "settings.json"), { root: spacedRoot });
  write(join(health, spacedKey, "summary.json"), { at: "2026-11-24T11:00:00.000Z", shown: "no-data", score: null, label: null, sessions: 0 });
  write(join(health, spacedKey, "report.json"), { project: { name: "My App #2", root: spacedRoot }, health: { v1: { score: null, label: null, shown: "no-data", base: { analysed: 0, total: 0, needs: 0 }, questions: [] } }, fixes: { total: 0, list: [] }, startLoad: { items: [] }, contextFiles: [], map: { totals: { brokenLinks: 0 }, files: [] } });
  const row = healthProjects().projects.find((item) => item.name === "My App #2");
  const opened = await post("health", { project: row?.key }), map = await post("health-map", { project: spacedKey });
  check("A project whose folder has a space is in the list, and its Dashboard and Context map open through the route", row?.key === spacedKey && opened.status === 200 && opened.body?.name === "My App #2" && opened.body?.key === spacedKey && map.status === 200 && map.body?.name === "My App #2", `${spacedKey} ${opened.status} ${map.status} ${JSON.stringify(map.body?.error ?? "")}`);
  const bad = await Promise.all(["..", ".", "a/b", "a\\b", "a\u0000b", ""].map((item) => post("health", { project: item })));
  const other = await post("health", { project: "My App #2-000000" });
  check("A key that is a path, a dot, or empty is refused, and a key with the wrong hash has no report", bad.every((answer) => answer.status === 400) && other.status === 400 && other.body?.error === "No report of this project.", `${bad.map((answer) => answer.status).join(",")} ${other.status} ${other.body?.error}`);
}
// A handbook that context-health has not looked at yet: no report folder. Its Dashboard has the tabs Context map and
// History, and the session that is open now. Each link uses its key, so each page must open, with its empty state.
{
  const hbRoot = join(run, "first-handbook"), hbKey = projectKey(hbRoot), sid = "55555555-0000-4000-8000-00000000000e";
  mkdirSync(hbRoot, { recursive: true });
  write(join(registration(hbRoot), "project.json"), { project: hbRoot, name: "local-first", phase: "active", since: "", session: "", host: "claude", yesAt: "", mode: "full" });
  write(join(run, "claude", "sessions", "open.json"), { pid: process.pid, sessionId: sid, cwd: hbRoot, kind: "interactive", startedAt: Date.parse("2026-11-30T09:00:00.000Z") });
  const chat = join(run, "claude", "projects", hbRoot.replace(/[^A-Za-z0-9]/g, "-"), `${sid}.jsonl`);
  write(chat, [{ type: "user", cwd: hbRoot, timestamp: "2026-11-30T09:00:01.000Z", message: { role: "user", content: "Where is the config?" } }, { type: "assistant", cwd: hbRoot, timestamp: "2026-11-30T09:00:05.000Z", message: { id: "m1", role: "assistant", content: [{ type: "text", text: "In docs/config.md." }], usage: { input_tokens: 900, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 } } }].map((line) => JSON.stringify(line)).join("\n") + "\n");
  check("The handbook has no report folder in the proof", !existsSync(join(health, hbKey)));
  const dash = await post("health", { instance: "local-first" });
  const byKey = await post("health", { project: hbKey });
  check("Its Dashboard gives its key, says no report, and lists the session that is open now", dash.status === 200 && dash.body?.key === hbKey && dash.body?.state === "none" && dash.body?.recent?.[0]?.id === sid && dash.body?.recent?.[0]?.open === true, JSON.stringify(dash.body?.recent));
  check("By its key the server finds the handbook, with its name and the name of its folder (so the top bar is the one of the handbook)", byKey.status === 200 && byKey.body?.handbook === "local-first" && byKey.body?.name === "first-handbook" && byKey.body?.state === "none", `${byKey.status} ${JSON.stringify(byKey.body?.error ?? byKey.body?.handbook)}`);
  const hbMap = await post("health-map", { project: hbKey }), hbHistory = await post("health-history", { project: hbKey });
  check("Its Context map and its History open with the calm state none", hbMap.status === 200 && hbMap.body?.state === "none" && hbMap.body?.name === "first-handbook" && hbHistory.status === 200 && hbHistory.body?.state === "none", `${hbMap.status} ${hbMap.body?.state ?? hbMap.body?.error} ${hbHistory.status} ${hbHistory.body?.state ?? hbHistory.body?.error}`);
  const hbSession = await post("session-view", { project: hbKey, session: sid });
  check("The session that is open now opens on its page, with the handbook", hbSession.status === 200 && hbSession.body?.id === sid && hbSession.body?.open === true && hbSession.body?.handbook === "local-first", `${hbSession.status} ${hbSession.body?.error ?? ""}`);
  const notHers = await post("session-view", { project: hbKey, session: "66666666-0000-4000-8000-00000000000f" });
  check("Another session is refused as not a session of the project, not as a project with no report", notHers.status === 400 && /not a session of the project/.test(notHers.body?.error ?? ""), `${notHers.status} ${notHers.body?.error}`);
}
// Only the last two reports stay in memory: a real report can be 170 MB.
{
  const { keptReports } = await import("../../viewer/server/health.js");
  for (const item of [key, bareKey, heldKey, freshKey, key]) healthView({ project: item });
  check("The viewer keeps at most two reports in memory", keptReports() === 2, String(keptReports()));
}
// show-context counts only when its command leads to a checkout of the tool, as the context-health command does.
{
  const { cpSync, symlinkSync } = await import("node:fs");
  const standalone = join(run, "standalone");
  for (const path of ["src", "viewer/server", "package.json"]) {
    cpSync(join(repo, path), join(standalone, path), { recursive: true });
  }
  symlinkSync(join(repo, "node_modules"), join(standalone, "node_modules"), "dir");
  const { showContext } = await import(join(standalone, "viewer/server/health.ts"));
  const { healthToolRoot } = await import(join(standalone, "src/local/health-tool.ts"));
  const fake = join(run, "fake-bin"), toolBin = join(run, "sc-bin"), saved = process.env.PATH;
  write(join(fake, "show-context"), "#!/bin/sh\necho hello\n");
  write(join(run, "sc-tool", "bin", "show-context.mjs"), "");
  mkdirSync(toolBin, { recursive: true });
  symlinkSync(join(run, "sc-tool", "bin", "show-context.mjs"), join(toolBin, "show-context"));
  process.env.PATH = fake;
  const none = showContext();
  process.env.PATH = `${fake}:${toolBin}`;
  const found = showContext();
  process.env.PATH = saved;
  check("A file named show-context that is not the tool is not taken, and the tool behind a link is", none === null && found === join(realpathSync(join(run, "sc-tool")), "bin", "show-context.mjs"), `${none} ${found}`);
  // A relative folder of PATH resolves against the folder where the viewer started: it is never taken.
  const named = process.env.GCONTEXT_HEALTH_TOOL, cwd = process.cwd();
  delete process.env.GCONTEXT_HEALTH_TOOL;
  mkdirSync(join(run, "rel", "context-health-bin"), { recursive: true });
  symlinkSync(join(tool, "bin", "context-health.mjs"), join(run, "rel", "context-health-bin", "context-health"));
  process.chdir(run);
  process.env.PATH = "sc-bin:rel/context-health-bin";
  const checkout = await import("../../viewer/server/health.js");
  const checkoutHealth = await import("../../src/local/health-tool.js");
  check("The checkout finds its bundled companions even without absolute PATH entries",
    checkout.showContext() === join(repo, "show-context/bin/show-context.mjs") && checkoutHealth.healthToolRoot() === join(repo, "health"));
  const relative = [showContext(), healthToolRoot()];
  const absolute = (process.env.PATH = `${toolBin}:${join(run, "rel", "context-health-bin")}`, [showContext(), healthToolRoot()]);
  process.chdir(cwd);
  process.env.PATH = saved;
  process.env.GCONTEXT_HEALTH_TOOL = named;
  check("A relative folder of PATH is not taken for show-context or context-health, and the same folders written whole are", relative.every((item) => item === null) && absolute.every((item) => item !== null), `${JSON.stringify(relative)} ${JSON.stringify(absolute)}`);
  // Open in show-context: the address of the page of the tool gets theme=dark, and its query and its hash stay.
  write(join(run, "sc-read", "bin", "show-context.mjs"), `console.log("Session page: http://127.0.0.1:5999/s/abc?view=turns#top");\n`);
  const readBin = join(run, "sc-read-bin");
  mkdirSync(readBin, { recursive: true });
  symlinkSync(join(run, "sc-read", "bin", "show-context.mjs"), join(readBin, "show-context"));
  const savedShow = process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
  process.env.GCONTEXT_SHOW_CONTEXT_TOOL = join(run, "sc-read");
  try {
    const reply = await post("session-read", { project: key, session: MEASURED });
    check("Open in show-context asks the page of the tool for its dark look, and keeps the query and the hash", reply.status === 200 && reply.body?.url === "http://127.0.0.1:5999/s/abc?view=turns&theme=dark#top", JSON.stringify(reply));
  } finally {
    if (savedShow === undefined) delete process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
    else process.env.GCONTEXT_SHOW_CONTEXT_TOOL = savedShow;
  }
}
// Use fixed install locations so the checkout and PATH cannot supply either companion.
{
  const { symlinkSync } = await import("node:fs");
  const { hasDashboard, hasHealthTool } = await import("../../src/local/health-tool.js");
  const healthRoot = join(run, "later-health"), showRoot = join(run, "later-show");
  const savedShow = process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
  process.env.GCONTEXT_HEALTH_TOOL = healthRoot;
  process.env.GCONTEXT_SHOW_CONTEXT_TOOL = showRoot;
  try {
    const catalog = await post("catalog", {});
    const dash = await post("health", { instance: "local-tides" }), byKey = await post("health", { project: key });
    const map = await post("health-map", { project: key }), history = await post("health-history", { project: key }), rows = await post("health-projects", {});
    check("No context analysis: the catalog says that the Dashboard pages exist, that they have no numbers, and which tools are missing", catalog.status === 200 && catalog.body?.dashboard === true && catalog.body?.health === undefined && JSON.stringify(catalog.body?.missing) === '["context-health","show-context"]' && hasDashboard() && !hasHealthTool(), JSON.stringify({ dashboard: catalog.body?.dashboard, health: catalog.body?.health, missing: catalog.body?.missing }));
    check("No context analysis: the Dashboard of a handbook and of a project key answers the calm state with the missing tools, and reads no report", dash.status === 200 && dash.body?.state === "tool-missing" && dash.body?.handbook === "local-tides" && dash.body?.key === key && dash.body?.score === null && JSON.stringify(dash.body?.missing) === '["context-health","show-context"]' && byKey.status === 200 && byKey.body?.state === "tool-missing", `${dash.status} ${dash.body?.state ?? dash.body?.error} ${byKey.body?.state}`);
    check("No context analysis: the Context map and History answer the calm state with the missing tools", map.status === 200 && map.body?.state === "tool-missing" && JSON.stringify(map.body?.missing) === '["context-health","show-context"]' && history.status === 200 && history.body?.state === "tool-missing" && history.body?.missing?.length === 2, `${map.body?.state ?? map.body?.error} ${history.body?.state ?? history.body?.error}`);
    check("No context analysis: the rows give a handbook its key for the tabs Context map and History, with no score and no project of a report", rows.status === 200 && rows.body?.handbooks?.["local-tides"]?.key === key && rows.body?.handbooks?.["local-tides"]?.score === null && rows.body?.projects?.length === 0, JSON.stringify(rows.body?.handbooks?.["local-tides"]));
    write(join(showRoot, "bin", "show-context.mjs"), "");
    const one = await post("health", { instance: "local-tides" });
    check("With show-context on the machine, the sentence names only context-health", JSON.stringify(one.body?.missing) === '["context-health"]', JSON.stringify(one.body?.missing));
    symlinkSync(tool, healthRoot, "dir");
    const later = await post("catalog", {}), laterDash = await post("health", { project: key }), laterMap = await post("health-map", { project: key });
    check("A tool that appears later is seen on the next read, with no restart: the catalog has numbers, and the Dashboard and the map read the report", later.body?.health === true && JSON.stringify(later.body?.missing) === "[]" && laterDash.body?.state === "score" && laterDash.body?.score === 62 && laterDash.body?.missing === undefined && laterMap.body?.state === "ready" && hasHealthTool(), `${later.body?.health} ${laterDash.body?.state} ${laterMap.body?.state}`);
  } finally {
    process.env.GCONTEXT_HEALTH_TOOL = tool;
    if (savedShow === undefined) delete process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
    else process.env.GCONTEXT_SHOW_CONTEXT_TOOL = savedShow;
  }
}
// The price of a first run: a project with no past price gets the range of the other projects of this Mac, from their
// reports (here tides: $0.01 to $0.05). A project with its own price gets none.
{
  const first = await post("health-estimate", { project: bareKey, fresh: true }), own = await post("health-estimate", { project: key, fresh: true });
  check("A project with no past price gets the price of one session on the other projects of this Mac, and one with its own price does not", first.status === 200 && first.body?.others?.low === 0.01 && first.body?.others?.high === 0.05 && first.body?.others?.projects === 1 && own.body?.others === undefined, `${JSON.stringify(first.body)} ${JSON.stringify(own.body)}`);
  // A session newer than the report opens on its page: its saved chat is in the Claude projects folder of the project.
  const measured = await post("session-view", { project: key, session: MEASURED });
  const sourceRows = measured.body?.heaviest ?? [];
  const fileReads = dashboardFileReads!(measured.body?.turns ?? []);
  check("Large search results crowd file reads out of the heaviest list, but the Dashboard still sums file tokens across turns", measured.status === 200 && measured.body?.turns?.length === 2 && sourceRows.length === 10 && sourceRows.every((item: { how: string }) => item.how === "search") && fileReads.length === 2 && fileReads[0]?.label === "docs/configuration.md" && fileReads[0].tokens === 110 && fileReads[1]?.label === "docs/limits.md" && fileReads[1].tokens === 20, JSON.stringify({ turns: measured.body?.turns?.length, heaviest: sourceRows.map((row: { label: string; how: string }) => row.label + ":" + row.how), fileReads }));
  const newer = await post("session-view", { project: key, session: NEWER }), headless = await post("session-view", { project: key, session: "99999999-0000-4000-8000-000000000009" });
  check("A session newer than the report opens on its page, and a session with no saved chat in the folder is not a session of the project", newer.status === 200 && newer.body?.id === NEWER && headless.status === 400 && headless.body?.code === "not-ours", `${newer.status} ${newer.body?.error ?? ""} ${headless.status}`);
  // The page of a session says the same state as its row: the mark of the same estimate (ids and skipped of the stand-in).
  const left = await post("session-view", { project: key, session: EARLIER });
  check("The page of a session that waits says so, as its row, and one that an analysis leaves out has the reason of its row", JSON.stringify(newer.body?.analysis) === JSON.stringify({ waits: true }) && JSON.stringify(left.body?.analysis) === JSON.stringify({ reason: "one-message" }) && newer.body?.limit === 10, `${JSON.stringify(newer.body?.analysis)} ${JSON.stringify(left.body?.analysis)} ${newer.body?.limit}`);
}
const benchActions = ["state", "estimate", "save", "add", "start", "status", "stop",
  "generate-estimate", "generate-start", "generate-status", "generate-stop", "generated", "save-generated", "inspect-requests"];
const benchmark = (action: string, body: object = {}) => post("health-bench-" + action, { project: key, ...body });
const benchCalls = (): Array<{ root: string; action: string; args: string[] }> =>
  existsSync(benchLog) ? readFileSync(benchLog, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
const paidCalls = () => benchCalls().filter(({ action }) => action === "--run");
const inspectionCalls = () => benchCalls().filter(({ action }) => action === "--inspect-requests").length;
const beforeInspection = inspectionCalls();
{
  const previews = await Promise.all(["analysis", "benchmark", "generate"].map((operation) =>
    benchmark("inspect-requests", { operation, ...(operation !== "analysis" && { versionId: "baseline" }) })));
  const recording = await benchmark("inspect-requests", { operation: "generate", versionId: "baseline", runId: "recorded-run" });
  const wrongProject = await benchmark("inspect-requests", { project: bareKey, operation: "generate", versionId: "baseline", runId: "recorded-run" });
  const wrongOperation = await benchmark("inspect-requests", { operation: "unknown" });
  const calls = benchCalls();
  check("The local inspector requests previews and a scoped recording without running a benchmark or generation",
    previews.every(({ status, body }) => status === 200 && body?.preview?.steps?.[0]?.prompt === requestStep.prompt && !body?.recorded) &&
    recording.status === 200 && recording.body?.recorded?.steps?.[0]?.input === recordedRequest.input &&
    wrongProject.status >= 400 && wrongOperation.status === 400 &&
    calls.every(({ action, args }) => !["--run", "--generate"].includes(action) && !args.includes("--yes")) &&
    beforeInspection === 0 && inspectionCalls() === 5);
  const savedHosts = process.env.GCONTEXT_HOSTS;
  process.env.GCONTEXT_HOSTS = "trusted.example.test";
  try {
    const action = "health-bench-inspect-requests";
    const body = { project: key, operation: "analysis" };
    const trusted = await post(action, body, { host: "trusted.example.test:4320", origin: "https://trusted.example.test:4320" });
    const untrusted = await post(action, body, { host: "untrusted.example.test", origin: "https://untrusted.example.test" });
    const wrongOrigin = await post(action, body, { origin: "https://untrusted.example.test" });
    check("The request inspector accepts configured local viewer hosts and refuses unknown hosts and origins",
      trusted.status === 200 && untrusted.status === 403 && wrongOrigin.status === 403 && inspectionCalls() === 6);
  } finally {
    if (savedHosts === undefined) delete process.env.GCONTEXT_HOSTS;
    else process.env.GCONTEXT_HOSTS = savedHosts;
  }
}
const poll = async <T>(read: () => T | Promise<T>, ready: (value: T) => boolean): Promise<T> => {
  let value = await read();
  for (let turn = 0; turn < 100 && !ready(value); turn++) {
    await new Promise((done) => setTimeout(done, 50));
    value = await read();
  }
  return value;
};
{
  const routedScore = await post("health", { instance: "local-tides" });
  check("The local Dashboard route supplies the worked sum and complete error groups", routedScore.status === 200 && routedScore.body?.score === 62 && routedScore.body?.scoreMath?.points === 136.5 && routedScore.body?.errors?.some((group: { kind: string; items: unknown[] }) => group.kind === "far" && group.items.length === 7) === true);
  const state = await post("health-bench-state", { instance: "local-tides" });
  check("The local route selects the closest working version and its parent, with results and changed paths", state.status === 200 && state.body?.current?.versionId === "trial" && state.body?.working?.versionId === "baseline" && state.body?.working?.changed?.edited?.[0] === "CLAUDE.md" && state.body?.comparison?.id === "original" && state.body?.questions?.[0]?.results?.baseline?.answer === "At noon");
  const estimate = await benchmark("estimate", { versionId: "baseline" });
  check("Only missing results count toward the estimate, excluding found, missed and waiting", estimate.status === 200 && estimate.body?.questions === 1 && estimate.body?.calls === 1 && estimate.body?.model === "sonnet" && paidCalls().length === 0, JSON.stringify(estimate.body));
  const unknown = await benchmark("estimate", { versionId: "unlisted" });
  check("The route passes on a clear error from the benchmark command", unknown.status === 400 && unknown.body?.error === "Choose a saved version with --version <id>.", JSON.stringify(unknown.body));
  const stale = await benchmark("start", { versionId: "trial", confirmed: true });
  const confirmation = await benchmark("start", { versionId: "baseline" });
  check("Start refuses a stale selection and requires explicit confirmation", stale.status === 409 && confirmation.status === 400 && /Confirm/.test(confirmation.body?.error ?? "") && paidCalls().length === 0);
  const startedSnapshot = await benchmark("start", { versionId: "baseline", confirmed: true });
  const finishedSnapshot = await poll(() => benchmark("status"), (status) => status.body?.state !== "running");
  const afterSnapshot = await benchmark("state");
  check("An explicit Start can test a saved snapshot despite local edits, and only runs results that are missing", startedSnapshot.status === 202 && startedSnapshot.body?.questions === 1 && finishedSnapshot.body?.state === "done" && paidCalls().length === 1 && afterSnapshot.body?.questions?.map((row: BenchState["questions"][number]) => row.results.baseline?.verdict).join(",") === "missed,found,waiting,found", JSON.stringify(finishedSnapshot.body));
  const name = "Tides review #2";
  const saved = await benchmark("save", { name });
  const expected = "Cache keys include the project name.";
  const added = await benchmark("add", { question: "How are cache keys built?", expected });
  const updated = await benchmark("state");
  check("The local routes save a named child of the working version and add a question with its answer for free", saved.status === 200 && saved.body?.version?.name === name && saved.body?.version?.parentId === "baseline" && added.status === 200 && added.body?.question?.expected === expected && updated.body?.working?.name === name && updated.body?.comparison?.id === "baseline" && updated.body?.questions?.length === 5 && paidCalls().length === 1);
  const versionId = saved.body?.version?.id;
  const target = { versionId };
  write(benchHold, "yes");
  const started = await benchmark("start", { ...target, confirmed: true });
  const progress = await poll(() => benchmark("status"), (status) => status.body?.completed === 1);
  check("Start launches only the stand-in and reports question progress", started.status === 202 && started.body?.state === "running" && started.body?.questions === 5 && progress.body?.state === "running" && progress.body?.completed === 1 && paidCalls().length === 2 && paidCalls()[1]?.args.includes("--yes") === true, JSON.stringify(progress.body));
  const repeat = await benchmark("start", { ...target, confirmed: true });
  const otherState = await benchmark("state", { project: bareKey });
  const otherStart = await benchmark("start", { project: bareKey, ...target, confirmed: true });
  const otherStatus = await benchmark("status", { project: bareKey });
  const otherStop = await benchmark("stop", { project: bareKey });
  check("A duplicate Start conflicts and another project cannot read, start, or stop this run", repeat.status === 409 && otherState.body?.questions?.length === 0 && otherStart.status === 409 && otherStatus.body?.state === "none" && otherStop.body?.state === "none" && (await benchmark("status")).body?.state === "running");
  const restartedViewer = async (action: string) => {
    const script = `
      const { workspaceAction } = await import("./viewer/server/actions.ts");
      const { workspaceRoute } = await import("./viewer/server/route.ts");
      const route = workspaceRoute(process.cwd(), { run: workspaceAction });
      const action = ${JSON.stringify("health-bench-" + action)};
      const request = Object.assign((async function* () { yield ${JSON.stringify(JSON.stringify({ project: key }))}; })(),
        { method: "POST", url: "/workspace/" + action, headers: { "content-type": "application/json" } });
      await route(request, { setHeader() {}, end(text) { console.log(text); } });
    `;
    return JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { cwd: repo, encoding: "utf8", timeout: 5000 }).trim());
  };
  const afterViewerRestart = await restartedViewer("status");
  const descendant = existsSync(benchChild) ? JSON.parse(readFileSync(benchChild, "utf8")) : null;
  const alive = () => {
    if (!descendant) return false;
    try {
      return execFileSync("/bin/ps", ["-ww", "-o", "command=", "-p", String(descendant.pid)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).includes(descendant.marker);
    } catch { return false; }
  };
  const beforeStop = alive();
  const stoppedBench = await restartedViewer("stop");
  const childExited = await poll(alive, (present) => !present);
  check("A restarted viewer follows the same progress and Stop ends the whole process group", afterViewerRestart.state === "running" && afterViewerRestart.completed === 1 && beforeStop && stoppedBench.state === "stopped" && !childExited);
  const afterStop = await benchmark("estimate", target);
  check("The completed result survives Stop and only four questions remain", afterStop.status === 200 && afterStop.body?.questions === 4 && (await benchmark("status")).body?.state === "stopped");
  write(benchHold, "no");
  const resumed = await poll(() => benchmark("start", { ...target, confirmed: true }), (value) => value.status !== 409);
  const finished = await poll(() => benchmark("status"), (status) => status.body?.state !== "running");
  const afterFinish = await benchmark("state");
  const allDone = await benchmark("start", { ...target, confirmed: true });
  check("Running again skips the completed question, saves the rest, and makes no call when all have results", resumed.status === 202 && resumed.body?.questions === 4 && finished.body?.state === "done" && finished.body?.completed === 4 && afterFinish.body?.questions?.every((row: BenchState["questions"][number]) => row.results[versionId]?.verdict === "found") && allDone.body?.questions === 0 && paidCalls().length === 3, JSON.stringify(finished.body));
}

{
  const generationCalls = () => benchCalls().filter(({ action }) => action === "--generate");
  const target = { versionId: "saved", revision: "saved-revision", reportKey: generationCost.reportKey };
  const start = (retryToken?: string) => benchmark("generate-start", { ...target, retryToken, confirmed: true });
  const status = () => benchmark("generate-status");
  const estimate = await benchmark("generate-estimate", target);
  const withoutVersion = await benchmark("generate-estimate", { project: bareKey, versionId: "missing" });
  const unconfirmed = await benchmark("generate-start", target);
  const staleStart = await benchmark("generate-start", { ...target, revision: "old", confirmed: true });
  check("Question generation estimates for free and cannot start without the current revision and explicit approval",
    estimate.status === 200 && estimate.body?.available === true && estimate.body?.model === "opus" &&
    estimate.body?.minCalls === 1 && estimate.body?.maxCalls === 2 && estimate.body?.maxBudgetUsd === 30 &&
    withoutVersion.body?.available !== true && unconfirmed.status === 400 && staleStart.status === 409 && generationCalls().length === 0,
    JSON.stringify({ estimate, withoutVersion, unconfirmed, staleStart }));

  write(generationMode, "hold");
  const started = await start();
  const heldCalls = await poll(generationCalls, (calls) => calls.length > 0);
  const repeated = await start();
  const other = await benchmark("generate-status", { project: bareKey });
  const stopped = await benchmark("generate-stop");
  check("Generation reports progress, rejects a second Start, lives under its own project and can be stopped",
    started.status === 202 && started.body?.state === "running" && heldCalls.length === 1 && repeated.status === 409 &&
    other.body?.state === "none" && stopped.body?.state === "stopped",
    JSON.stringify({ started, repeated, other, stopped }));

  write(generationMode, "fail");
  const afterStop = await benchmark("generate-estimate", target);
  const attempted = await poll(() => start(afterStop.body?.retryToken), (value) => value.status !== 409);
  const failedDraft = await poll(status, (value) => value.body?.state !== "running");
  check("A failed generation keeps the error and can be retried",
    attempted.status === 202 && failedDraft.body?.state === "error" && typeof failedDraft.body?.error === "string",
    JSON.stringify({ attempted, failedDraft }));

  write(generationMode, "ready");
  const afterFailure = await benchmark("generate-estimate", target);
  const declinedReplay = await start();
  const retried = await start(afterFailure.body?.retryToken);
  const finished = await poll(status, (value) => value.body?.state !== "running");
  const batchId = finished.body?.batchId;
  const draft = await benchmark("generated", { batchId });
  const reopened = await benchmark("generate-estimate", target);
  const beforeImport = await benchmark("state");
  check("A finished generation is a free draft with grounding and a rejected candidate, leaving benchmark questions alone",
    declinedReplay.status === 409 && retried.status === 202 && finished.body?.state === "done" && draft.body?.batch?.candidates?.[0]?.quote === generatedQuestion.quote &&
    draft.body?.batch?.candidates?.[2]?.selectable === false && reopened.body?.batch?.id === batchId &&
    beforeImport.body?.questions?.length === 5 && generationCalls().every(({ args }) => args.includes("--yes")),
    JSON.stringify({ retried: retried.status, finished: finished.body, draft: draft.status, reopened: reopened.body?.batch?.id }));

  const badImport = await benchmark("save-generated", { ...target, batchId, candidateIds: ["q-common"] });
  const staleImport = await benchmark("save-generated", { ...target, revision: "old", batchId, candidateIds: ["q-first"] });
  const imported = await benchmark("save-generated", { ...target, batchId, candidateIds: ["q-first"] });
  const afterImport = await benchmark("state");
  check("Saving the draft subset adds only the chosen question and leaves its result empty",
    badImport.status >= 400 && staleImport.status >= 400 && imported.body?.imported?.added === 1 &&
    afterImport.body?.questions?.length === 6 && afterImport.body?.questions?.at(-1)?.question === generatedQuestion.question &&
    afterImport.body?.questions?.at(-1)?.expected === generatedQuestion.answer &&
    Object.keys(afterImport.body?.questions?.at(-1)?.results ?? {}).length === 0 &&
    imported.body?.batch?.candidates?.[1]?.selectable === true && generationCalls().length === 3,
    JSON.stringify({ badImport: badImport.status, staleImport: staleImport.status, imported: imported.body?.imported, calls: generationCalls().length }));
}

// A findings report with two reads in one session, a missing route, and a count with incomplete session data.
{
  const evidenceProject = join(run, "evidence-tides"), evidenceKey = projectKey(evidenceProject);
  const sid = "df605e85-2efc-447b-8206-4c48f34cb20b", other = "df605e85-2efc-447b-8206-4c48f34cb20c";
  const transcript = join(run, "claude", "projects", evidenceProject.replace(/[^A-Za-z0-9]/g, "-"), sid + ".jsonl");
  const configuration = "docs/configuration.md", limits = "docs/limits.md";
  const start = "2026-11-20T09:00:00.000Z";
  const title = "Tune the tide cache";
  const firstGoal = "Check which cache key the tide job uses";
  const secondGoal = "Verify the tide cache settings";
  const configRow = `${configuration} was needed 3 times and is 2 links from the start.`;
  const missingRow = `No link reaches ${limits} from the start, and it was needed 2 times across 2 sessions. The report records 1 read.`;
  write(join(health, evidenceKey, "settings.json"), { root: evidenceProject });
  write(join(evidenceProject, configuration), "Use the tide key.\n");
  write(join(evidenceProject, limits), "Use UTC for cache timestamps.\n");
  write(transcript, JSON.stringify({ type: "user", cwd: evidenceProject, sessionId: sid, message: { role: "user", content: firstGoal } }) + "\n");
  write(join(dirname(transcript), other + ".jsonl"), JSON.stringify({ type: "user", cwd: evidenceProject, sessionId: other, message: { role: "user", content: "Check the timestamp rule" } }) + "\n");
  const worker = "agent:probe42";
  const fileNeed = (id: string, path: string, state: string, firstEvent: number | null, firstMessage: number, thread: string) =>
    ({ id, kind: "file", path, state, firstEvent, firstMessage, thread });
  const routeNeed = ({ id, path, state }: ReturnType<typeof fileNeed>, steps: number | null, how: string) =>
    ({ needId: id, path, state, steps, route: [{ how }] });
  const first = fileNeed("n1", configuration, "path", 4, 1, "main");
  const second = fileNeed("n2", configuration, "path", 8, 2, worker);
  const found = fileNeed("n3", limits, "search", 10, 2, "main");
  const unresolved = fileNeed("n4", limits, "no_path", null, 1, "main");
  write(join(health, evidenceKey, "report.json"), {
    project: { name: "evidence-tides", root: evidenceProject },
    health: { v1: { shown: "score", score: 60, label: "mixed", base: { analysed: 2, total: 2, needs: 36 }, grades: { total: 36 }, questions: [
      { key: "find", title: "Can the agent find what it needs?", answer: "", items: [{ kind: "file", label: limits, count: "2 needs" }] },
      { key: "close", title: "Are the needed files close to the start?", answer: "", items: [{ kind: "file", label: configuration, count: "3 needs", steps: 2 }] },
    ] } },
    sessions: { list: [{ sessionId: sid, title, startedAt: start, messages: [
      { n: 1, kind: "user", text: firstGoal, firstEvent: 1 }, { n: 2, kind: "user", text: secondGoal, firstEvent: 6 },
    ], events: [first, second, found].map(({ path, firstEvent: i, firstMessage: message, thread }) => ({ i, kind: "read", tool: "Read", path, message, thread })) },
    { sessionId: other, title: "Find the timestamp rule", startedAt: "2026-11-21T09:00:00.000Z" }] },
    intents: { sessions: [{ sessionId: sid, intents: [{ id: "f1", goal: firstGoal, from: 1, to: 1 }, { id: "f2", goal: secondGoal, from: 2, to: 2 }] },
      { sessionId: other, intents: [{ id: "f3", goal: "Find the timestamp rule", from: 1, to: 1 }] }] },
    needs: { sessions: [{ sessionId: sid, intents: [{ intentId: "f1", from: 1, to: 1, needs: [first] }, { intentId: "f2", from: 2, to: 2, needs: [second, found] }] },
      { sessionId: other, intents: [{ intentId: "f3", from: 1, to: 1, needs: [unresolved] }] }] },
    routes: { intents: [
      { sessionId: sid, intentId: "f1", needs: [routeNeed(first, 2, "link")] },
      { sessionId: sid, intentId: "f2", needs: [routeNeed(second, 2, "link"), routeNeed(found, null, "search")] },
      { sessionId: other, intentId: "f3", needs: [routeNeed(unresolved, null, "unknown")] },
    ] },
  });
  write(join(tool, "src", "sessions.mjs"), `export function resolveReadEvent({ expected }) {
    if (expected.path === "docs/configuration.md" && expected.i === 4) return { path: expected.path, toolUseId: "fixture-read" };
    return null;
  }\n`);
  const savedTool = process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
  const showTool = join(run, "sc-read"), toolCalls = join(run, "exact-read-calls.json");
  write(join(run, "sc-read", "bin", "show-context.mjs"), `import { writeFileSync } from "node:fs";
    writeFileSync(${JSON.stringify(toolCalls)}, JSON.stringify(process.argv.slice(2)));
    console.log("Session page: http://127.0.0.1:5999/s/abc?view=turns#top");\n`);
  process.env.GCONTEXT_SHOW_CONTEXT_TOOL = showTool;
  try {
    const routed = await post("health", { project: evidenceKey });
    const rows = routed.body?.errors?.flatMap((group: { items: { paths: string[] }[] }) => group.items) ?? [];
    const far = routed.body?.errors?.find(({ kind }: { kind: string }) => kind === "far")?.items?.[0];
    const links = routed.body?.errors?.find(({ kind }: { kind: string }) => kind === "links")?.items?.[0];
    check("Findings group needs by file, preserve counts, and put a file read without a route under links only", routed.status === 200 && far?.count === 3 && far?.evidence?.length === 2 && far?.evidence.every(({ read }: { read: boolean }) => read) && links?.count === 2 && links?.evidence?.some(({ read }: { read: boolean }) => read) && rows.filter(({ paths }: { paths: string[] }) => paths.includes(limits)).length === 1, JSON.stringify(routed.body?.errors ?? routed.body));
    process.env.GCONTEXT_SHOW_CONTEXT_TOOL = join(run, "missing-show-context");
    const unavailable = await post("health", { project: evidenceKey });
    process.env.GCONTEXT_SHOW_CONTEXT_TOOL = showTool;
    const evidenceUI = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true, hmr: false }, appType: "custom", logLevel: "silent" });
    try {
      const page = await evidenceUI.ssrLoadModule("/src/dashboard.tsx");
      const place = await evidenceUI.ssrLoadModule("/src/keep-place.ts");
      const state = { phase: "idle", estimate: null, run: { state: "none" } };
      const draw = (value: object) => renderToStaticMarkup(h(page.DashboardPage, { view: { ...view, ...value }, analysis: state }));
      const parent = (markup: string) => markup.match(/data-dash-error-group="far".*?<\/details>/s)?.[0] ?? "";
      const collapsed = parent(draw(routed.body));
      place.placePart("finding far " + configRow, true);
      place.placePart("finding links " + missingRow, true);
      const expanded = draw(routed.body);
      const farMarkup = parent(expanded);
      check("Only traceable findings disclose details, with a compact closed row and no duplicated summary", /<summary>/.test(collapsed) && !collapsed.includes(firstGoal) && !/<details[^>]+open/.test(collapsed) && !draw(view).includes("data-dash-finding") && (farMarkup.match(/was needed 3 times/g) ?? []).length === 1);
      check("An expanded finding groups both occasions under one dated title and names each message, agent and task", (farMarkup.match(/data-dash-evidence-session/g) ?? []).length === 1 && (farMarkup.match(/data-dash-occasion/g) ?? []).length === 2 && [title, start, firstGoal, secondGoal, "Message 1", "Message 2", "Main agent", "Subagent", "Session details for 2 of 3 occasions."].every((word) => farMarkup.includes(word)));
      const onPage = (farMarkup.match(/View transcript/g) ?? []).length;
      const without = parent(draw(unavailable.body));
      const copied = page.fixPrompt(routed.body?.errors ?? [], []);
      check("Each linkable occasion has one action, a missing tool leaves the details, and the fix prompt keeps both findings", onPage === 2 && unavailable.body?.showContextAvailable === false && !without.includes("View transcript") && without.includes(firstGoal) && copied.includes(configRow) && copied.includes(missingRow) && !copied.includes(firstGoal));
    } finally { await evidenceUI.close(); }
    const readId = far?.evidence?.find(({ message }: { message: number }) => message === 1)?.readId;
    const accepted = await post("session-read", { project: evidenceKey, session: sid, readId });
    const refused = await post("session-read", { project: evidenceKey, session: other, readId });
    const stale = await post("session-read", { project: evidenceKey, session: sid, readId: far?.evidence?.find(({ message }: { message: number }) => message === 2)?.readId });
    const opened = new URL(accepted.body?.url ?? "http://127.0.0.1");
    const args = existsSync(toolCalls) ? JSON.parse(readFileSync(toolCalls, "utf8")) : [];
    const locator = JSON.parse(opened.searchParams.get("read") ?? "null");
    check("Open in show-context accepts an exact read through the local route, uses the verified transcript, and refuses the identifier in another session", !!readId && accepted.status === 200 && args.includes(transcript) && args.includes("--no-open") && locator?.toolUseId === "fixture-read" && opened.searchParams.get("theme") === "dark" && refused.status === 400 && /no longer|not.*record/i.test(refused.body?.error ?? ""), JSON.stringify({ accepted, refused, args }));
    check("A read that no longer matches the saved transcript fails instead of opening the whole session", stale.status === 400 && typeof stale.body?.error === "string" && !stale.body?.url, JSON.stringify(stale.body));
  } finally {
    if (savedTool === undefined) delete process.env.GCONTEXT_SHOW_CONTEXT_TOOL;
    else process.env.GCONTEXT_SHOW_CONTEXT_TOOL = savedTool;
  }
}

const [projectLink, handbookLink, missingLink, foreignLink] = await Promise.all([
  post("dashboard-open", { project: key }),
  post("dashboard-open", { instance: "local-tides" }),
  post("dashboard-open", { instance: "unregistered" }),
  post("dashboard-open", { project: key }, { host: "remote.example" }),
]);
check("Open Dashboard from a project key", projectLink.status === 200, JSON.stringify(projectLink));
check("Open Dashboard from a handbook name", handbookLink.status === 200, JSON.stringify(handbookLink));
if (projectLink.status === 200 && handbookLink.status === 200) {
  check("Both entries open the registered project and return to its handbook",
    projectLink.body?.url === handbookLink.body?.url &&
    new URL(projectLink.body.url).hash === "#/p/" + key &&
    projectLink.body.back === "#/home/local-tides" && handbookLink.body.back === projectLink.body.back);
}
check("Dashboard rejects an unknown handbook", missingLink.status === 404);
check("Dashboard rejects a remote host", foreignLink.status === 403);
const ownerOrigin = "http://localhost:7788";
const ownerHeaders = { host: "localhost:7788", origin: ownerOrigin };
const [registeredContent, reportContent, foreignContent] = await Promise.all([
  post("dashboard-open", { instance: "local-tides", content: true }, ownerHeaders),
  post("dashboard-open", { project: bareKey, content: true }, ownerHeaders),
  post("dashboard-open", { project: bareKey, content: true }, { ...ownerHeaders, origin: "http://localhost:7789" }),
]);
check("Workspace content addresses are local, pinned to the parent origin, and scoped for registered and report-only projects",
  foreignContent.status === 403 && [registeredContent, reportContent].every(({ status, body }, index) => {
    if (status !== 200 || !body?.url) return false;
    const url = new URL(body.url);
    return url.origin === "http://127.0.0.1:4821" && url.pathname === "/workspace" && !url.hash &&
      url.searchParams.get("parent") === ownerOrigin && url.searchParams.get("project") === [key, bareKey][index];
  }));
const callsBeforeServe = benchCalls().length;
check("Normal Dashboard results and estimates do not load inspector payloads", inspectionCalls() === beforeInspection + 6);
process.env.GCONTEXT_SERVE = "1";
const served = await Promise.all(["dashboard-open", "health", "health-projects", "health-root", "health-estimate", "health-check", "health-run", "health-job", "health-stop", "session-read", "health-auto", "health-map", "health-history", "session-view", ...benchActions.map((action) => "health-bench-" + action)].map((action) => post(action, { project: key, calls: true, confirmed: true })));
delete process.env.GCONTEXT_SERVE;
check("gcontext serve has none of the Dashboard actions", served.every((answer) => answer.status === 404) && benchCalls().length === callsBeforeServe, served.map((answer) => answer.status).join(","));

lines.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/dashboard.md"), lines.join("\n") + "\n");
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/dashboard.md`);
await exitTempRun(failed ? 1 : 0);
