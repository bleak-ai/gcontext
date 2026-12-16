// The project screen of the viewer (src/simple.tsx): one JSON object from `context-health screen <folder>`
// (health/src/screen.mjs), and its actions. The long actions (check new sessions, prepare a change with an agent) run as
// child processes that this server keeps by project, so the page can ask how they stand.
import { execFile, spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { readProjectScore } from "../../health/src/project-score.mjs";
import { ITEM_ID_LIMIT } from "../src/screen/types.js";
import { z } from "zod";
import { mkdirSync, unlinkSync } from "node:fs";
import { autoOf, healthCommand, healthMark, liveRun, markHealthRun, startOnce, setAuto } from "../../src/local/health-tool.js";
import { olderCount, readOlder, sweepFinished } from "../../src/local/finished.js";
import { latestQuietSession, latestSessionChange } from "../../src/local/recent.js";
import { projects, registered, registration } from "../../src/local/registry.js";
import { dataRoot, json, projectKey, rootOf, HealthRequest } from "./health.js";

const tilde = (path: string) => path.startsWith(homedir() + "/") ? "~" + path.slice(homedir().length) : path;

export function run(args: string[], timeout = 120000): Promise<unknown> {
  const tool = healthCommand();
  if (!tool) return Promise.reject(new Error("The health tool is not on this machine."));
  return new Promise((done, fail) => execFile(process.execPath, [tool, ...args], { maxBuffer: 64 * 1024 * 1024, timeout }, (error, stdout) => {
    const line = stdout.trim().split("\n").at(-1) ?? "";
    let value: { error?: string } | undefined;
    try { value = JSON.parse(line); } catch { value = undefined; }
    if (value?.error) return fail(new Error(value.error));
    if (error || !value) return fail(new Error("The health tool did not answer."));
    done(value);
  }));
}

// ---------- the long jobs ----------

// suggest: Suggest tests. rewrite: Rewrite with AI of one test. test-fix: Propose changes for one test. id: the test.
// problem-rewrite: "Ask the AI to rewrite it" of one problem of the Problems view. id: the problem.
type Job = { kind: "check" | "prepare" | "questions" | "suggest" | "rewrite" | "test-fix" | "problem-rewrite"; id?: string; state: "running" | "done" | "failed"; at: string; error?: string; child?: ChildProcess };
const jobs = new Map<string, Job>();
const BUSY: Record<Job["kind"], string> = {
  check: "A check of the new sessions is running. Wait for it to finish.",
  questions: "The questions are running. Wait for them to finish.",
  prepare: "An agent is preparing another change. Wait for it to finish.",
  suggest: "The tests are being suggested. Wait for it to finish.",
  rewrite: "An expected answer is being rewritten. Wait for it to finish.",
  "test-fix": "An agent is proposing changes for a test. Wait for it to finish.",
  "problem-rewrite": "The AI is rewriting the change of a problem. Wait for it to finish.",
};
// The job of a project that runs now, if any.
export const runningJob = (key: string) => { const job = jobs.get(key); return job?.state === "running" ? job : undefined; };
export function startJob(key: string, root: string, kind: Job["kind"], args: string[], id?: string): Job {
  const running = jobs.get(key);
  if (running?.state === "running") {
    if (running.kind === kind && running.id === id) return running;
    throw new Error(BUSY[running.kind]);
  }
  const tool = healthCommand();
  if (!tool) throw new Error("The health tool is not on this machine.");
  // The same run file as the check after each session (health-tool.ts): one run of a project at a time.
  const data = dataRoot();
  const mark = data && kind === "check" ? healthMark(data, key) : null;
  if (mark && liveRun(mark, root)) throw new Error("A check of this project is already running in the background. Wait for it to finish.");
  const job: Job = { kind, id, state: "running", at: new Date().toISOString() };
  let errorText = "";
  const child = spawn(process.execPath, [tool, ...args], { stdio: ["ignore", "pipe", "pipe"] });
  child.stderr?.on("data", (part) => { errorText = (errorText + part).slice(-2000); });
  child.on("close", (code) => {
    if (job.state === "failed") return;
    job.state = code === 0 ? "done" : "failed";
    if (code !== 0) job.error = errorText.trim().split("\n").map(line => line.trim()).filter(line =>
      line && !/^\(node:\d+\) \w*Warning:|^\(Use .*--trace-warnings/.test(line)).at(-1) ?? "The job stopped.";
    job.child = undefined;
  });
  child.on("error", (error) => { job.state = "failed"; job.error = error.message; job.child = undefined; });
  job.child = child;
  if (mark) { try { mkdirSync(dirname(mark), { recursive: true }); markHealthRun(mark, child.pid, true); } catch { /* the run goes on without its file */ } }
  child.on("exit", () => { if (mark && json<{pid: number}>(mark)?.pid === child.pid) { try { unlinkSync(mark); } catch { /* gone */ } } });
  jobs.set(key, job);
  return job;
}
// traceRunId: while a job with model calls runs, the recorded run of its calls (agent-trace), so the page can show it live.
// The health tool writes it in a file of map-versions/ when its run starts and deletes the file when it ends: bench-run.json
// for the tests (health/src/bench.mjs), suggest-run.json, rewrite-run.json, test-fix-run.json for the jobs of the Tests
// view, and check-run.json for Check again (check in health/src/screen.mjs). Before that, and for the other jobs, it is null.
const TRACE_RUN_ID = /^[0-9a-f-]{36}$/;
const RUN_FILE: Partial<Record<Job["kind"], string>> = { questions: "bench-run.json", suggest: "suggest-run.json", rewrite: "rewrite-run.json", "test-fix": "test-fix-run.json", check: "check-run.json" };
function liveTraceRun(key: string, kind: Job["kind"]): string | null {
  const data = dataRoot();
  const file = RUN_FILE[kind];
  const id = data && file ? json<{ traceRunId?: unknown }>(join(data, key, "map-versions", file))?.traceRunId : undefined;
  return typeof id === "string" && TRACE_RUN_ID.test(id) ? id : null;
}
export const jobView = (key: string, job?: Job) => job ? { kind: job.kind, id: job.id ?? null, state: job.state, at: job.at, error: job.error ?? null,
  traceRunId: job.state === "running" ? liveTraceRun(key, job.kind) : null } : null;

// ---------- the actions ----------

const Target = HealthRequest;
const ItemRequest = HealthRequest.extend({ id: z.string().min(1).max(ITEM_ID_LIMIT) });

export function target(body: unknown) {
  const request = Target.parse(body);
  const { root, handbook } = rootOf(request);
  return { root, handbook, key: projectKey(root) };
}

// The project screen. edition: "handbook" when the project has a handbook of gcontext.
export async function screenView(body: unknown) {
  const { root, handbook, key } = target(body);
  await sweepFinished(root);
  const screen = await run(["screen", root]) as Record<string, unknown>;
  const auto = autoOf(key);
  const check = screen.check as { last?: { sessions?: string[]; calls?: { check?: number; capture?: number; total?: number } }; running?: { sessions: string[]; done: number; total: number; traceRunId: string | null } } | undefined;
  if (check?.last) {
    const project = registered(root), notes = dataRoot();
    let capture = 0;
    if (project && notes) for (const session of check.last.sessions ?? []) {
      const note = json<{ captureId?: string }>(join(notes, key, "finished", `${session}.json`));
      if (!note?.captureId) continue;
      const usage = json<Array<number | null>>(join(registration(root), "usage", `${note.captureId}.json`));
      capture += usage?.length ?? 0;
    }
    const checkCalls = check.last.calls?.check ?? 0;
    check.last.calls = { check: checkCalls, capture, total: checkCalls + capture };
  }
  const data = dataRoot(), mark = data ? healthMark(data, key) : null;
  if (mark && liveRun(mark, root) && check) {
    check.running ??= { sessions: [], done: 0, total: 0, traceRunId: null };
    check.running.traceRunId = liveTraceRun(key, "check");
  } else if (check) check.running = undefined;
  if (check) (check as { on?: boolean }).on = auto.on !== false;
  const project = handbook && registered(root);
  const latestChange = project ? latestSessionChange(project) : undefined;
  const latestQuiet = project ? latestQuietSession(project, latestChange?.legacyTime) : undefined;
  return { ...screen, latestQuiet, latestChange, edition: handbook ? "handbook" : "basic", handbook, auto: auto.on !== false, path: tilde(root), job: jobView(key, jobs.get(key)) };
}

// The projects screen: one row per project that has a report, with the numbers of its last screen.
export function screenProjects() {
  const data = dataRoot();
  if (!data || !existsSync(data)) return { projects: [] };
  const handbooks = new Map(projects().map((item) => [item.project, item.name]));
  const rows = readdirSync(data, { withFileTypes: true }).filter((entry) => entry.isDirectory()).flatMap((entry) => {
    const root = json<{ root?: string }>(join(data, entry.name, "settings.json"))?.root;
    if (!root || projectKey(root) !== entry.name || !existsSync(root)) return [];
    const summary = json<{ at?: string; score?: number | null; label?: string | null; fixes?: number; analysed?: number; shown?: string }>(join(data, entry.name, "summary.json"));
    const screen = json<{ at?: string; score?: number | null; label?: string | null; toFix?: number; sample?: string; problemsOpen?: number }>(join(data, entry.name, "screen-summary.json"));
    const analysed = summary?.analysed ?? 0;
    return [{ key: entry.name, name: basename(root), path: tilde(root), handbook: handbooks.get(root) ?? null,
      ...readProjectScore(join(data, entry.name), summary),
      toFix: screen?.toFix ?? summary?.fixes ?? 0,
      // open: the open problems of the last screen, the count of Problems in the sidebar of a project.
      ...(typeof screen?.problemsOpen === "number" && { open: screen.problemsOpen }),
      sample: screen?.sample ?? (summary?.shown === "score" ? `${analysed} sessions` : `early, ${analysed} session${analysed === 1 ? "" : "s"}`),
      at: summary?.at ?? null }];
  }).sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  return { projects: rows };
}

// Check the newest sessions or retry the failed sessions the person confirmed.
export async function screenCheck(body: unknown) {
  if ((body as { confirmed?: unknown } | null)?.confirmed !== true) throw new Error("Confirm the check before it makes model calls.");
  const { root, key } = target(body);
  const { retry, expect } = z.object({ retry: z.boolean().optional(), expect: z.number().int().positive().optional() }).parse(body);
  if (retry && !expect) throw new Error("Confirm the number of failed sessions first.");
  const args = ["check", root, "--yes", ...(retry ? ["--retry", `--expect=${expect}`] : [])];
  const data = dataRoot();
  if (!data) throw new Error("The health tool is not on this machine.");
  return startOnce(healthMark(data, key), () => jobView(key, startJob(key, root, "check", args)));
}

// Run the questions with no result, on the current files and on the map from before the fixes (model calls, Sonnet).
// The engine checks the confirmed count against the due tests on the saved version.
// An explicit question id asks for one attempt, including a retry.
export function screenQuestionsRun(body: unknown) {
  if ((body as { confirmed?: unknown } | null)?.confirmed !== true) throw new Error("Confirm the run before it makes model calls.");
  const { root, key } = target(body);
  const expect = (body as { expect?: unknown } | null)?.expect;
  if (!Number.isSafeInteger(expect) || (expect as number) < 0) throw new Error("Reload the page and run again.");
  const versionId = (body as { versionId?: unknown } | null)?.versionId;
  if (versionId !== undefined && (typeof versionId !== "string" || !VERSION_ID.test(versionId))) throw new Error("Choose a saved version.");
  // byMap: the old Questions view, which runs on the files now and on the map from before the fixes.
  const byMap = (body as { byMap?: unknown } | null)?.byMap === true;
  // The engine checks that the test is still saved, as the expect count protects a run of all the tests.
  const questionId = (body as { questionId?: unknown } | null)?.questionId;
  if (questionId !== undefined && (typeof questionId !== "string" || !VERSION_ID.test(questionId) || byMap)) throw new Error("Choose a saved test.");
  return jobView(key, startJob(key, root, "questions", ["questions-run", root, "--yes", `--expect=${expect}`, ...(versionId ? [`--version=${versionId}`] : []), ...(questionId ? [`--question-id=${questionId}`] : []), ...(byMap ? ["--by-map"] : [])], versionId));
}

// ---------- versions ----------

export const VERSION_ID = /^[0-9a-f-]{36}$/;
export const VersionId = z.string().regex(VERSION_ID, "Choose a saved version.");

// A draft: the files now plus the picked fixes, saved only as a version. No file of the project changes. Free.
export async function screenVersionNew(body: unknown) {
  const request = HealthRequest.extend({
    name: z.string().trim().min(1, "Give the version a name.").max(80),
    fixes: z.array(z.string().min(1).max(600)).min(1, "Pick at least one fix.").max(40),
  }).parse(body);
  const { root } = target(request);
  return run(["version-new", root, `--name=${request.name}`, ...request.fixes.flatMap((id) => [`--fix=${id}`])]);
}

// The changed files between two versions. "handbook" is the files now. Free.
export async function screenVersionDiff(body: unknown) {
  const side = z.union([z.literal("handbook"), VersionId]);
  const request = HealthRequest.extend({ a: side, b: side }).parse(body);
  const { root } = target(request);
  return run(["version-diff", root, `--a=${request.a}`, `--b=${request.b}`]);
}

// The map of one saved version. Free.
export async function screenVersionMap(body: unknown) {
  const request = HealthRequest.extend({ versionId: VersionId }).parse(body);
  const { root } = target(request);
  return run(["version-map", root, `--version=${request.versionId}`]);
}

// Write the added and edited files of a version into the project. shown: the files the confirm showed. It deletes nothing.
export async function screenVersionUse(body: unknown) {
  const request = HealthRequest.extend({ versionId: VersionId, shown: z.array(z.string().min(1).max(1000)).max(500) }).parse(body);
  const { root, key } = target(request);
  if (jobs.get(key)?.state === "running") throw new Error("A job of this project is running. Use the version when it is over.");
  return run(["version-use", root, `--version=${request.versionId}`, ...request.shown.map((file) => `--file=${file}`)]);
}

// Add a question: words or a file as the expected answer. A question from a session keeps the session and its goal.
export async function screenQuestionAdd(body: unknown) {
  const request = HealthRequest.extend({
    question: z.string().trim().min(1, "Write a question.").max(1000),
    expected: z.string().trim().max(240).optional(),
    expectedFile: z.string().trim().max(1024).optional(),
    session: z.string().regex(/^[0-9a-f-]{8,64}:[A-Za-z0-9_-]{1,40}$/).optional(),
    goal: z.string().max(500).optional(),
    intent: z.string().regex(/^r\d{1,6}$/, "Choose an intent of the list.").optional(),
  }).parse(body);
  if (!request.expected && !request.expectedFile) throw new Error("Give the expected answer: a few words or a file.");
  const { root } = target(request);
  return run(["question-add", root, `--question=${request.question}`,
    ...(request.expectedFile ? [`--expected-file=${request.expectedFile}`] : [`--expected=${request.expected}`]),
    ...(request.session ? [`--session=${request.session}`, `--goal=${request.goal ?? ""}`] : []),
    ...(request.intent ? [`--intent=${request.intent}`] : [])]);
}

// Remove a test: the health tool retires it (its row, its results and its history stay, and test-restore puts it back).
// Not while the questions run: the run would write a result for it.
export async function screenQuestionRemove(body: unknown) {
  const request = ItemRequest.parse(body);
  const { root, key } = target(request);
  if (jobs.get(key)?.kind === "questions" && jobs.get(key)?.state === "running") throw new Error("The questions are running. Remove it when the run is over.");
  return run(["question-remove", root, `--id=${request.id}`]);
}

export function screenJob(body: unknown) {
  const { key } = target(body);
  return jobView(key, jobs.get(key));
}

// A problem from the report needs an agent to prepare the change in a copy of the project. The diff is then in fix.json.
export function screenPrepare(body: unknown) {
  const request = ItemRequest.extend({ reportId: z.string().regex(/^[a-z0-9-]{1,40}$/i) }).parse(body);
  const { root, key } = target(request);
  return jobView(key, startJob(key, root, "prepare", ["fix", root, "--headless", "--finding", request.reportId, "--no-open"], request.id));
}

// The prepared change: its files and their patches.
export function screenDraft(body: unknown) {
  const { key } = target(body);
  const data = dataRoot();
  const fix = data ? json<{ status?: string; files?: Array<{ path: string; patch: string; status: string }>; findings?: Array<{ id: string }> }>(join(data, key, "fix.json")) : undefined;
  if (!fix || fix.status !== "ready") return { ready: false, files: [] };
  return { ready: true, files: (fix.files ?? []).map(({ path, patch, status }) => ({ path, patch, status })), findings: (fix.findings ?? []).map((item) => item.id) };
}

export async function screenApply(body: unknown) {
  const request = ItemRequest.extend({ files: z.array(z.string().max(1000)).max(200).optional(), shown: z.string().max(200000).optional() }).parse(body);
  const { root } = target(request);
  return run(["apply", root, `--id=${request.id}`, ...(request.files ?? []).map((file) => `--file=${file}`), ...(request.shown !== undefined ? [`--shown=${request.shown}`] : [])]);
}

// The Problems view (health/src/problem-fix.mjs). new: the line as the person typed it; it is what gets written.
const ProblemLine = ItemRequest.extend({ new: z.string().max(2000) });
// Apply: writes the line, and saves the version before and the version with the fix. No model call.
export async function screenProblemApply(body: unknown) {
  const request = ProblemLine.parse(body);
  const { root } = target(request);
  return run(["problem-apply", root, `--id=${request.id}`, `--new=${request.new}`]);
}
// Undo: writes the line back, only when the file still holds what the fix wrote. No model call.
export async function screenProblemUndo(body: unknown) {
  const request = ItemRequest.parse(body);
  const { root } = target(request);
  return run(["problem-undo", root, `--id=${request.id}`]);
}
// Send as a proposal: a draft version with the change. No file of the project changes. No model call.
export async function screenProblemPropose(body: unknown) {
  const request = ProblemLine.parse(body);
  const { root } = target(request);
  return run(["problem-propose", root, `--id=${request.id}`, `--new=${request.new}`]);
}
// Ask the AI to rewrite it: a job with one model call. ask: what the person wants, in their words. new: the line now.
export function screenProblemRewrite(body: unknown) {
  const request = ProblemLine.extend({ ask: z.string().trim().min(1, "Say what you want first, in your own words.").max(2000) }).parse(body);
  const { root, key } = target(request);
  return jobView(key, startJob(key, root, "problem-rewrite", ["problem-rewrite", root, "--yes", `--id=${request.id}`, `--ask=${request.ask}`, `--new=${request.new}`], request.id));
}

export async function screenDismiss(body: unknown) {
  const request = ItemRequest.extend({ undo: z.boolean().optional() }).parse(body);
  const { root } = target(request);
  return run(["dismiss", root, "--id", request.id, ...(request.undo ? ["--undo"] : [])]);
}

// The check after each session, on or off for one project. It is on unless the person turned it off.
export async function screenAuto(body: unknown) {
  const request = HealthRequest.extend({ on: z.boolean() }).parse(body);
  const { key } = target(request);
  await setAuto(key, { on: request.on });
  return { on: request.on };
}

export async function screenReadOlder(body: unknown) {
  const request = HealthRequest.extend({ confirmed: z.literal(true), expect: z.number().int().min(1) }).parse(body);
  const { root } = target(request), count = olderCount(root);
  if (count !== request.expect) throw new Error("The older session count changed. Reload the page and try again.");
  return readOlder(root);
}

// The text of a file of the project, for the diff of a fix (only a markdown file inside the project).
export function screenFile(body: unknown) {
  const request = HealthRequest.extend({ file: z.string().max(1000) }).parse(body);
  const { root } = target(request);
  if (!/\.mdx?$/.test(request.file) || request.file.includes("..")) throw new Error("Only a markdown file of the project.");
  const file = join(root, request.file);
  return { text: existsSync(file) ? readFileSync(file, "utf8") : "" };
}
