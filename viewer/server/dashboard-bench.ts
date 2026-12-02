import { execFile, execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, openSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { healthCommand, startOnce } from "../../src/local/health-tool.js";
import { dataRoot, HealthRequest, json, projectKey, rootOf } from "./health.js";
import type { BenchEstimate, BenchGenerateEstimate, BenchGenerateRun, BenchGeneratedReply, BenchInspectReply, BenchRun, BenchSaveGeneratedReply, BenchState } from "./dashboard-data.js";

export const benchActions = ["health-bench-state", "health-bench-estimate", "health-bench-save", "health-bench-add",
  "health-bench-start", "health-bench-status", "health-bench-stop", "health-bench-generate-estimate",
  "health-bench-generate-start", "health-bench-generate-status", "health-bench-generate-stop",
  "health-bench-generated", "health-bench-save-generated", "health-bench-inspect-requests"] as const;
type Action = typeof benchActions[number];

class BenchConflict extends Error {}
export const benchFailure = (error: unknown) => ({
  status: error instanceof BenchConflict ? 409 : 400,
  message: error instanceof z.ZodError ? error.issues[0]?.message ?? "The benchmark request is invalid."
    : error instanceof Error ? error.message : String(error),
});
const cleanText = (limit: number, message: string) => z.string({ error: message }).trim().min(1, message).max(limit).refine((text) => !text.includes("\0"), message);
const versionRequest = HealthRequest.extend({ versionId: cleanText(300, "Choose a saved version.") });
const saveRequest = HealthRequest.extend({ name: cleanText(300, "Name the version.") });
const addRequest = HealthRequest.extend({ question: cleanText(12000, "Write a question."), expected: cleanText(12000, "Write the expected answer.") });
const opaqueId = (message: string) => cleanText(300, message).refine((id) => !/[\r\n]/.test(id), message);
const generateRequest = versionRequest.extend({ revision: opaqueId("Refresh the saved version before using generated questions.") });
const generateStartRequest = generateRequest.extend({
  reportKey: opaqueId("Refresh the report before starting question generation."),
  retryToken: z.uuid().optional(),
});
const batchId = opaqueId("Choose a batch of generated questions.");
const batchRequest = HealthRequest.extend({ batchId });
const inspectRequest = HealthRequest.extend({
  operation: z.enum(["generate", "benchmark", "analysis"], { error: "Choose an operation to inspect." }),
  versionId: opaqueId("Choose a saved version.").optional(),
  runId: opaqueId("Choose a saved run.").optional(),
});
const saveGeneratedRequest = generateRequest.extend({
  batchId,
  candidateIds: z.array(opaqueId("Choose a generated question.")).min(1, "Choose at least one generated question.").max(1000)
    .refine((ids) => new Set(ids).size === ids.length, "Choose each question only once."),
});

function targetOf(body: unknown) {
  const request = HealthRequest.parse(body);
  const { root } = rootOf(request);
  const command = healthCommand(), data = dataRoot();
  if (!command || !data) throw new Error("Context Health is missing on this machine.");
  return { root, command, mark: join(data, ".benchmark-runs", projectKey(root), "run.json") };
}
type Target = ReturnType<typeof targetOf>;

function call<T>(target: Target, ...args: string[]): Promise<T> {
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [target.command, "bench", target.root, ...args], { timeout: 120000, maxBuffer: 64 * 1024 * 1024 },
      (error, output) => {
        let reply: (T & { error?: string }) | undefined;
        try { reply = JSON.parse(output); } catch { /* the command did not send JSON */ }
        if (error?.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") reject(new Error("Context Health returned more data than the viewer can read at once."));
        else if (error || !reply || reply.error) reject(new Error(reply?.error || "The benchmark command did not answer."));
        else resolve(reply);
      });
  });
}

async function stateOf(target: Target): Promise<BenchState> {
  const state = await call<Omit<BenchState, "comparison">>(target, "--state");
  const working = state.working ?? state.current;
  const ordered = [...state.versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const index = ordered.findIndex((version) => version.id === working?.versionId);
  const parentId = ordered[index]?.parentId;
  const older = index < 0 ? null : ordered.slice(index + 1).find((version) => version.createdAt < ordered[index]!.createdAt);
  return { ...state, working, comparison: ordered.find((version) => version.id === parentId) ?? older ?? null };
}

type SavedRun = { root: string; token: string; pid: number; versionId: string; questions: number; revision?: string; reportKey?: string; stopping?: true };
type RunLine = {
  batch?: Pick<BenchGeneratedReply["batch"], "id" | "versionId" | "revision" | "reportKey">;
  question?: string; error?: string; done?: { ran?: number; failed?: number; stopped?: boolean };
  exit?: { code: number | null; signal: string | null };
};
const logOf = (mark: string, token: string) => mark + "." + token + ".log";
const readRun = (target: Target) => {
  const saved = json<SavedRun>(target.mark);
  return saved?.root === target.root && /^[0-9a-f-]{36}$/.test(saved.token) && Number.isSafeInteger(saved.pid) && saved.pid > 1 ? saved : undefined;
};
const writeRun = (mark: string, saved: SavedRun) => {
  const next = mark + "." + saved.token + ".next";
  writeFileSync(next, JSON.stringify(saved), { mode: 0o600 });
  renameSync(next, mark);
};

// The wrapper and its children run in their own process group. Check its unique token and group before sending a signal.
function groupOwner(run: SavedRun): "owned" | "gone" | "unknown" {
  try {
    const row = execFileSync("/bin/ps", ["-ww", "-o", "pgid=", "-o", "command=", "-p", String(run.pid)], { encoding: "utf8", timeout: 2000 }).trim();
    return row.startsWith(run.pid + " ") && row.endsWith(" " + run.token) ? "owned" : "gone";
  } catch {
    try { process.kill(run.pid, 0); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") return "gone";
    }
    return "unknown";
  }
}
function ownsGroup(run: SavedRun, stop = false): boolean {
  if (groupOwner(run) !== "owned") return false;
  if (stop) {
    try { process.kill(-run.pid, "SIGTERM"); } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
      throw error;
    }
  }
  return true;
}

function* runLines(target: Target, saved: SavedRun): Generator<RunLine> {
  let log = "";
  try { log = readFileSync(logOf(target.mark, saved.token), "utf8"); } catch { /* the process has no output yet */ }
  for (const line of log.split("\n")) {
    let item: RunLine;
    try { item = JSON.parse(line); } catch { continue; }
    if (item && typeof item === "object") yield item;
  }
}

function readStatus(target: Target, saved: SavedRun): BenchRun {
  const running = ownsGroup(saved);
  let completed = 0, lastError: string | undefined, done: RunLine["done"], exit: RunLine["exit"];
  for (const item of runLines(target, saved)) {
    if (item.question) completed++;
    if (typeof item.error === "string") lastError = item.error;
    if (item.done) done = item.done;
    if (item.exit) exit = item.exit;
  }
  const progress = { versionId: saved.versionId, questions: saved.questions, completed: done?.ran ?? completed };
  if (saved.stopping || done?.stopped) return { ...progress, state: "stopped" };
  if (done && !done.failed && exit?.code === 0) return { ...progress, state: "done" };
  if (exit || !running) return { ...progress, state: "error", error: lastError ?? "The benchmark run ended before it finished." };
  return { ...progress, state: "running" };
}

// Wait for the viewer to save the run identity before starting the paid command. Keep output attached to the log
// file, so a new viewer can follow the same run and see how it ended.
const runner = `
const { readFileSync } = require("node:fs");
const { spawn } = require("node:child_process");
const [mark, command, root, version, revision, reportKey, token] = process.argv.slice(1);
const started = Date.now();
const print = (value) => process.stdout.write(JSON.stringify(value) + "\\n");
let stopping = false;
let child;
let deadline;
function stop() {
  if (stopping) return;
  stopping = true;
  if (revision) {
    clearTimeout(deadline);
    setTimeout(() => process.kill(-process.pid, "SIGKILL"), 3000);
    process.kill(-process.pid, "SIGTERM");
  } else child?.kill("SIGTERM");
}
process.on("SIGTERM", stop);
function begin() {
  let saved;
  try { saved = JSON.parse(readFileSync(mark, "utf8")); } catch {}
  if (stopping) {
    print({ done: { stopped: true } });
    return;
  }
  if (saved?.pid !== process.pid || saved?.token !== token || saved?.root !== root) {
    if (Date.now() - started < 5000) return setTimeout(begin, 25);
    print({ error: "The viewer could not save the benchmark run.", exit: { code: 1, signal: null } });
    return;
  }
  const task = revision ? ["--generate", "--revision=" + revision, "--report-key=" + reportKey] : ["--run"];
  child = spawn(process.execPath, [command, "bench", root, ...task, "--version=" + version, "--yes"],
    { stdio: ["ignore", revision ? "pipe" : "inherit", "inherit"] });
  const parts = [];
  let bytes = 0;
  child.stdout?.on("data", (chunk) => {
    if (stopping) return;
    bytes += chunk.length;
    if (bytes <= 64 * 1024 * 1024) parts.push(chunk);
    else {
      print({ error: "Question generation returned too much data." });
      stop();
    }
  });
  if (revision) deadline = setTimeout(() => {
    print({ error: "Question generation took too long." });
    stop();
  }, 30 * 60 * 1000);
  child.on("error", (error) => print({ error: error.message }));
  child.on("close", (code, signal) => {
    clearTimeout(deadline);
    if (revision && !stopping) {
      try {
        const reply = JSON.parse(Buffer.concat(parts).toString("utf8"));
        if (typeof reply.error === "string") print({ error: reply.error });
        if (reply.batch) {
          const { id, versionId, revision, reportKey } = reply.batch;
          print({ batch: { id, versionId, revision, reportKey } });
        }
      } catch { /* the command did not send JSON */ }
    }
    print({ exit: { code, signal } });
  });
}
begin();
`;

const active = new Set<number>();
export const benchBusy = () => active.size > 0;
function launch(target: Target, versionId: string, questions: number, generation?: { revision: string; reportKey: string }) {
  const token = randomUUID();
  const log = openSync(logOf(target.mark, token), "wx", 0o600);
  let child: ReturnType<typeof spawn> | undefined;
  try {
    child = spawn(process.execPath, ["-e", runner, "--", target.mark, target.command, target.root, versionId,
      generation?.revision ?? "", generation?.reportKey ?? "", token],
      { detached: true, stdio: ["ignore", log, "ignore"], env: { ...process.env, GCONTEXT_BACKGROUND: "1" } });
    child.on("error", () => { /* the status route reports an early exit */ });
    const pid = child.pid;
    if (!pid) throw new Error(generation ? "Question generation could not start." : "The benchmark command could not start.");
    writeRun(target.mark, { root: target.root, token, pid, versionId, questions, ...generation });
    active.add(pid);
    child.on("close", () => { active.delete(pid); });
    child.unref();
  } catch (error) {
    // A child without a saved identity cannot start the paid command.
    child?.kill();
    throw error;
  } finally { closeSync(log); }
}
async function start(target: Target, versionId: string): Promise<BenchRun> {
  return startOnce(target.mark, async () => {
    const before = readRun(target);
    if (before && ownsGroup(before)) throw new BenchConflict("A benchmark run is in progress. Wait for it to finish or stop it.");
    const state = await stateOf(target);
    if (state.working?.versionId !== versionId) throw new BenchConflict("The working version changed. Refresh the benchmarks before starting.");
    const estimate = await call<BenchEstimate>(target, "--estimate", `--version=${versionId}`);
    if (!estimate.questions) return { state: "done", versionId, completed: 0, questions: 0 };
    launch(target, versionId, estimate.questions);
    return { state: "running", versionId, completed: 0, questions: estimate.questions };
  });
}

const generationTarget = (target: Target): Target => ({ ...target, mark: target.mark.replace(/run\.json$/, "generation.json") });
const generateEstimate = (target: Target, versionId: string) => call<BenchGenerateEstimate>(target, "--generate-estimate", "--version=" + versionId);
const generated = (target: Target, id: string) => call<BenchGeneratedReply>(target, "--generated", "--batch=" + id);

async function checkWorking(target: Target, versionId: string, revision: string) {
  const state = await stateOf(target);
  if (state.working?.versionId !== versionId || state.versions.find((version) => version.id === versionId)?.revision !== revision) {
    throw new BenchConflict("The working version changed. Refresh the benchmarks and try again.");
  }
}

function generationStatus(target: Target, saved = readRun(target)): BenchGenerateRun {
  if (!saved) return { state: "none" };
  const { versionId, revision, reportKey } = saved;
  const progress = { versionId, revision, reportKey };
  if (saved.stopping) return { ...progress, state: "stopped" };
  const owner = groupOwner(saved);
  let error: string | undefined, batchId: string | undefined, exit: RunLine["exit"];
  for (const item of runLines(target, saved)) {
    const batch = item.batch;
    if (batch?.versionId === versionId && batch.revision === revision && batch.reportKey === reportKey && typeof batch.id === "string") batchId = batch.id;
    if (typeof item.error === "string") error = item.error;
    if (item.exit) exit = item.exit;
  }
  if (exit?.code === 0 && batchId) return { ...progress, state: "done", batchId };
  if (exit || owner === "gone") return { ...progress, state: "error", error: error ?? "Question generation ended before it finished." };
  return { ...progress, state: "running" };
}

function previousAttempt(target: Target, before: SavedRun | undefined,
  { versionId, revision, reportKey }: Pick<BenchGenerateEstimate, "versionId" | "revision" | "reportKey">) {
  if (!before || before.versionId !== versionId || before.revision !== revision || before.reportKey !== reportKey) return undefined;
  const run = generationStatus(target, before);
  return { run, retryToken: run.state === "error" || run.state === "stopped" ? before.token : undefined };
}

async function startGeneration(target: Target, body: unknown): Promise<BenchGenerateRun> {
  const { versionId, revision, reportKey, retryToken } = generateStartRequest.parse(body);
  return startOnce(target.mark, async () => {
    const before = readRun(target);
    if (before && groupOwner(before) !== "gone") throw new BenchConflict("Question generation is still in progress. Wait for it to finish or stop it.");
    await checkWorking(target, versionId, revision);
    const estimate = await generateEstimate(target, versionId);
    if (estimate.versionId !== versionId || estimate.revision !== revision || estimate.reportKey !== reportKey) {
      throw new BenchConflict("The project report or saved version changed. Review the estimate again.");
    }
    const { batch } = estimate;
    if (batch && !batch.stale && batch.versionId === versionId && batch.revision === revision && batch.reportKey === reportKey) {
      return { state: "done", versionId, revision, reportKey, batchId: batch.id };
    }
    if (!estimate.available) throw new BenchConflict(estimate.reason ?? "Question generation is unavailable.");
    const previous = previousAttempt(target, before, estimate);
    if (previous?.run.state === "done") return previous.run;
    if (retryToken !== previous?.retryToken) {
      throw new BenchConflict("Review the estimate again before retrying question generation.");
    }
    launch(target, versionId, 0, { revision, reportKey });
    return { state: "running", versionId, revision, reportKey };
  });
}

async function saveGenerated(target: Target, body: unknown): Promise<BenchSaveGeneratedReply> {
  const { versionId, revision, batchId, candidateIds } = saveGeneratedRequest.parse(body);
  await checkWorking(target, versionId, revision);
  const { batch } = await generated(target, batchId);
  if (batch.id !== batchId || batch.stale || batch.versionId !== versionId || batch.revision !== revision) {
    throw new BenchConflict("These questions were generated for a different version. Refresh the benchmarks and try again.");
  }
  const allowed = new Set(batch.candidates.filter((candidate) =>
    candidate.selectable || candidate.status === "saved" || candidate.status === "duplicate").map((candidate) => candidate.id));
  if (candidateIds.some((id) => !allowed.has(id))) {
    throw new BenchConflict("A selected question is no longer available. Review the generated questions again.");
  }
  return call(target, "--save-generated", "--batch=" + batchId, "--version=" + versionId, "--revision=" + revision,
    ...candidateIds.map((id) => "--candidate=" + id));
}

function stopGeneration(target: Target): Promise<BenchGenerateRun> {
  return startOnce(target.mark, () => {
    const saved = readRun(target);
    if (!saved) return { state: "none" };
    const progress = generationStatus(target, saved);
    if (progress.state === "running") {
      if (ownsGroup(saved, true)) {
        writeRun(target.mark, { ...saved, stopping: true });
        return { ...progress, state: "stopped" };
      }
      if (groupOwner(saved) === "unknown") throw new BenchConflict("The viewer could not verify the generation process. Try Stop again.");
    }
    return generationStatus(target, saved);
  });
}

export async function dashboardBench(action: Action, body: unknown): Promise<unknown> {
  if (action === "health-bench-start" && (body as { confirmed?: unknown } | null)?.confirmed !== true) {
    throw new Error("Confirm the benchmark run before it makes model calls.");
  }
  if (action === "health-bench-generate-start" && (body as { confirmed?: unknown } | null)?.confirmed !== true) {
    throw new Error("Confirm question generation before it makes model calls.");
  }
  const target = targetOf(body);
  const generation = generationTarget(target);
  switch (action) {
    case "health-bench-state": return stateOf(target);
    case "health-bench-inspect-requests": {
      const { operation, versionId, runId } = inspectRequest.parse(body);
      return call<BenchInspectReply>(target, "--inspect-requests", "--operation=" + operation,
        ...(versionId ? ["--version=" + versionId] : []), ...(runId ? ["--run-id=" + runId] : []));
    }
    case "health-bench-generate-estimate": {
      const estimate = await generateEstimate(generation, versionRequest.parse(body).versionId);
      return { ...estimate, retryToken: previousAttempt(generation, readRun(generation), estimate)?.retryToken };
    }
    case "health-bench-generate-start": return startGeneration(generation, body);
    case "health-bench-generate-status": return generationStatus(generation);
    case "health-bench-generate-stop": return stopGeneration(generation);
    case "health-bench-generated": return generated(generation, batchRequest.parse(body).batchId);
    case "health-bench-save-generated": return saveGenerated(generation, body);
    case "health-bench-estimate": return call(target, "--estimate", `--version=${versionRequest.parse(body).versionId}`);
    case "health-bench-save": return call(target, `--save-version=${saveRequest.parse(body).name}`);
    case "health-bench-add": {
      const { question, expected } = addRequest.parse(body);
      return call(target, "--add-question", `--question=${question}`, `--expected=${expected}`);
    }
    case "health-bench-start": return start(target, versionRequest.parse(body).versionId);
    case "health-bench-status": {
      const saved = readRun(target);
      return saved ? readStatus(target, saved) : { state: "none" };
    }
    case "health-bench-stop": return startOnce(target.mark, () => {
      const saved = readRun(target);
      if (!saved) return { state: "none" };
      const progress = readStatus(target, saved);
      if (progress.state === "running" && ownsGroup(saved, true)) {
        writeRun(target.mark, { ...saved, stopping: true });
        return { ...progress, state: "stopped" };
      }
      return readStatus(target, saved);
    });
  }
}
