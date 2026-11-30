import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
import { tmpdir } from "node:os";
// The proof of the first fact index: the first build is a step
// that the person starts, a capture waits for it, a file with no fact is fine, and each group that passes is saved, so a
// retry sends only the missing calls. The viewer side is checked on its server actions: index-state, index-cost, and
// index-build. The page itself (viewer/src/fact-index.tsx) is checked by the type check.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. A capture of a handbook with content and no fact index makes a model call, or builds the index, or opens a
//     capture folder, or its message does not say to build the fact index first.
//  2. A capture path skips the block: the viewer capture, the capture queue (readable), the preview, the proposal itself.
//  3. The cost makes a model call, writes the fact index, or gives no calls, files, characters, or time estimate.
//  4. The build starts while the lock of the handbook is held, or while a capture of this server runs; or a capture
//     starts while the build runs.
//  5. One bad group answer throws away the good groups, or stops the other calls, or the error does not name the
//     failed file, or the progress file does not say which group failed and why.
//  6. A placeholder template file (no fact) fails the build, or the next build reads it again.
//  7. The retry sends the calls of files that passed, or more than one call, or gives a fact a new id.
//  8. After a first build that failed, a capture goes on; after the first build that passed, a capture is still refused.
//  9. A handbook with no content file with information needs a call, or is not ready.
// 10. The report has no result for a file, or no calls, seconds, or tokens; gcontext build does not print it.
// 11. The proof writes outside its temporary folder, or calls claude -p.
// 12. index-state does not give the facts of each file, or the last update (when, by a build or by a capture, and its
//     calls), or a read of it makes a model call.
//
// The model runner is the stub runner (src/models/stub.ts): fixed answers, no model call. The vectors come from the local
// model of embed.py (no Claude call), with the caches of tests/e2e/runs/cache.
//
//   npm run e2e:first-index   writes tests/e2e/artifacts/first-index.md. Exit 0 only when every check passes.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { delimiter, dirname, join, resolve } from "node:path";

const repo = resolve(".");
const run = makeTempRun("gcontext-first-index-");
const data = join(run, "data"), bin = join(run, "bin"), replies = join(run, "replies");
const name = "travel", folder = join(run, "handbooks", name), state = join(data, name);
const blank = "blank", blankFolder = join(run, "handbooks", blank);
const stubKeys = join(run, "model-calls.txt"), claudeCalls = join(run, "claude-calls.jsonl");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const calls = () => read(stubKeys).split("\n").filter(Boolean).map((line) => line.split("\t")[1] ?? "");

// A fake claude command: it records each call. The stub runner must never call it.
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);
Object.assign(process.env, {
  GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: stubKeys,
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed"),
});

const { load } = await import("../../src/gateway/facts/ledger.js");
const { build } = await import("../../src/gateway/facts/build.js");
const { propose } = await import("../../src/gateway/proposal/addition.js");
const { takeLock } = await import("../../src/gateway/state/lock.js");
const { workspaceAction } = await import("../../viewer/server/actions.js");
const { workspaceRoute } = await import("../../viewer/server/route.js");

// ---------- the test handbooks ----------

// Three groups, one call each: a good file, a file whose answer is bad at first, and a template with placeholders only.
const PLAN = "# Plan\n\nThe flight leaves at 9:00.\n";
const DESK = "# Desk\n\nThe desk is in room 4.\n";
const HEALTH = "# Health\n\n- Health insurance while travelling: <provider, coverage>.\n";
write(join(folder, "index.md"), "# travel\n\n- [trip/](trip/index.md): the trip.\n- [work/](work/index.md): the work.\n- [health/](health/index.md): health.\n");
write(join(folder, "trip/index.md"), "# Trip\n\nThe plan of the trip.\n");
write(join(folder, "work/index.md"), "# Work\n\nWhere the work happens.\n");
write(join(folder, "health/index.md"), "# Health\n\nThe template of the health files.\n");
write(join(folder, "trip/plan.md"), PLAN);
write(join(folder, "work/desk.md"), DESK);
write(join(folder, "health/insurance.md"), HEALTH);
const rules = read(join(repo, "templates/rules.md"));
// The Claude build ("factIndex": "claude", the off switch): its groups of calls, the failed group, and the retry. The
// default build by code makes no call; tests/e2e/code-index.ts proves it and its first-build block.
write(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "package" }, factIndex: "claude" }, null, 2) + "\n");
write(join(state, "rules.md"), rules.replaceAll("{{name}}", name));
// A handbook with guides and a file with headings only: no content file with information.
write(join(blankFolder, "index.md"), "# blank\n\n- [notes.md](notes.md): notes.\n");
write(join(blankFolder, "notes.md"), "# Notes\n\n## Later\n");
write(join(data, blank, "settings.json"), JSON.stringify({ handbook: blankFolder, reader: { name: "package" }, factIndex: "claude" }, null, 2) + "\n");
write(join(data, blank, "rules.md"), rules.replaceAll("{{name}}", blank));

const fact = (file: string, span: string) => ({ file, section: "", span, fact: span, words: ["trip"] });
// The first answer: a span that is not in work/desk.md makes the work group fail. No entry for the template.
const BAD = { entries: [fact("trip/plan.md", "The flight leaves at 9:00."), fact("work/desk.md", "The desk is in room 7.")] };
const GOOD = { entries: [fact("trip/plan.md", "The flight leaves at 9:00."), fact("work/desk.md", "The desk is in room 4.")] };
write(join(replies, "build.txt"), JSON.stringify(BAD));
write(join(replies, "request.txt"), JSON.stringify({ operations: [], summary: "Nothing to change." }));

// ---------- the checks ----------

const lines: string[] = [];
const shown: string[] = [];
const covered = new Set<number>();
let failed = 0;
const check = (ways: number[], title: string, ok: boolean, detail = "") => {
  if (!ok) failed++; else ways.forEach((way) => covered.add(way));
  lines.push(`- ${ok ? "PASS" : "FAIL"}${ways.length ? ` [${ways.join(", ")}]` : ""}: ${title}${detail ? ` (${detail})` : ""}`);
  console.log(`${ok ? "pass" : "FAIL"}  ${title}${detail ? ` (${detail})` : ""}`);
};
const show = (title: string, value: unknown) => shown.push(`### ${title}`, "", "```json", JSON.stringify(value, null, 2).replaceAll(run, "<run>"), "```", "");
const act = async (action: string, body: object): Promise<any> => {
  try { return await workspaceAction(action, body); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
};
const message = (error: unknown) => error instanceof Error ? error.message : String(error);

// The route of the viewer, with the actions in this process (the run option of a proof), so the stub runner answers.
// A gate holds an index-build before it starts, so the proof can try a capture while the build job runs.
let gate: Promise<void> | undefined;
const route = workspaceRoute(repo, { run: async (action, body, onOutput, control) => {
  if (action === "index-build" && gate) await gate;
  return workspaceAction(action, body, onOutput, control);
} });
const server = createServer((req, res) => { void route(req, res); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/workspace/`;
const post = async (action: string, body: object): Promise<{ status: number; body: any }> => {
  const response = await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const finished = async (job: { id: string; state: string }) => {
  let current: any = job;
  for (let n = 0; n < 1200 && current.state === "running"; n++) {
    await new Promise((done) => setTimeout(done, 50));
    current = await (await fetch(`${base}jobs/${job.id}`)).json();
  }
  return current;
};

try {
  // 1. No fact index: the state, and every capture path stops before any model call.
  const first = await act("index-state", { instance: name });
  check([], "index-state: no fact index, content with information, not ready", first.ready === false && first.firstBuild === "none" && first.information === true && first.contentFiles === 3,
    `ready ${first.ready}, first build ${first.firstBuild}, ${first.contentFiles} content files`);
  const asked = await act("request-create", { instance: name, text: "The flight now leaves at 10:00." });
  const preview = await act("preview", { instance: name, input: asked.input, path: asked.path });
  check([2], "The preview of a session says that the capture waits for the first build", typeof preview.firstIndex === "string" && preview.firstIndex.includes("no fact index yet"), preview.firstIndex ?? preview.error);
  const blocked = await act("capture", { instance: name, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  const expected = `This handbook has no fact index yet. Build the fact index first: gcontext build ${name}. Then capture again.`;
  check([1], "A capture with content files and no fact index is refused with the message", blocked.error === expected, blocked.error ?? JSON.stringify(blocked));
  check([1], "The refused capture made no model call, no fact index, and no capture folder", calls().length === 0 && !existsSync(join(state, "fact-index", "facts.json")) && !existsSync(join(state, "traces")));
  const queued = await act("readable", { instance: name, input: asked.input, path: asked.path, capture: true });
  check([2], "A capture queue is refused whole before its job starts", queued.error === expected, queued.error ?? JSON.stringify(queued));
  let proposed = "";
  try { await propose(name, [{ label: "p1", text: "The flight now leaves at 10:00." }], join(run, "direct-proposal")); } catch (error) { proposed = message(error); }
  check([2], "A proposal of any other capture path stops in the index step, before any call", proposed === expected && calls().length === 0, proposed);

  // 2. The cost, with no model call.
  const cost = await act("index-cost", { instance: name });
  show("index-cost before the first build", cost);
  check([3], "The cost gives the content files, the files to read, the calls, the prompt characters, and a time estimate", cost.contentFiles === 3 && cost.files === 3 && cost.calls === 3 && cost.promptCharacters > 0 && cost.estimateSeconds > 0 && cost.atOnce === 5,
    `${cost.files} files, ${cost.calls} calls, ${cost.promptCharacters} characters, about ${cost.estimateSeconds} s`);
  check([3], "The cost made no model call and wrote no fact index", calls().length === 0 && !existsSync(join(state, "fact-index", "facts.json")));

  // 3. The lock of the handbook keeps the build out.
  const lock = await takeLock(join(state, "lock"), 0);
  let locked: any;
  try { locked = await finished((await post("index-build", { instance: name, confirmed: true })).body); } finally { await lock.release(); }
  check([4], "A build while the lock of the handbook is held fails with no call", locked.state === "failed" && /busy/.test(locked.result?.error ?? "") && calls().length === 0, locked.result?.error);
  const unconfirmed = await post("index-build", { instance: name });
  check([4], "A build needs the confirmation of the click", unconfirmed.status === 400 && calls().length === 0, unconfirmed.body.error);

  // 4. The first build, with one bad group answer. A capture of this server waits while the build job runs.
  let open!: () => void;
  gate = new Promise<void>((done) => { open = done; });
  const started = await post("index-build", { instance: name, confirmed: true });
  const during = await post("capture", { instance: name, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  check([4], "A capture is refused while the build job runs", started.status === 202 && during.status === 409, `${during.status}: ${during.body.error}`);
  open(); gate = undefined;
  const firstJob = await finished(started.body);
  const firstError: string = firstJob.result?.error ?? "";
  check([5], "The build ends with one error that names the failed file and its reason", firstJob.state === "failed"
    && firstError.startsWith("The fact index build failed for 1 of 3 files: work/desk.md (a fact of work/desk.md does not match the source text).") && firstError.includes("A retry sends only the calls of the files that failed."), firstError);
  check([5], "The other calls went on: three calls, one for each group", calls().length === 3 && calls().every((label) => label.startsWith("build ")), calls().join(", "));
  const partial = load(join(state, "fact-index", "facts.json"));
  check([5, 6], "The good groups are saved: the plan has its fact, the template has its record and no fact, the failed file has neither",
    !!partial && partial.entries.length === 1 && partial.entries[0]!.file === "trip/plan.md" && !!partial.files["health/insurance.md"] && !partial.files["work/desk.md"],
    partial ? `${partial.entries.length} facts, files ${Object.keys(partial.files).join(", ")}` : "no fact index");
  check([8], "The saved fact index says that the first build did not finish", partial?.firstBuild === "open");
  const failedState = await act("index-state", { instance: name });
  show("index-state after the build with one bad answer (status.json and the report)", failedState);
  const groupsOf = failedState.build?.status?.groups ?? [];
  check([5], "The progress file: 3 calls, 2 done, 1 failed, and the failed group names its file and its reason",
    failedState.build?.status?.state === "failed" && failedState.build.status.total === 3 && failedState.build.status.done === 2 && failedState.build.status.failed === 1
    && groupsOf.some((group: any) => group.state === "failed" && group.files.join() === "work/desk.md" && /does not match/.test(group.reason)),
    JSON.stringify(groupsOf.map((group: any) => `${group.files.join("+")}: ${group.state}`)));
  const results = failedState.build?.report?.results ?? {};
  check([6, 10], "The report: the plan has 1 fact, the template has no facts, the desk failed with its reason",
    results["trip/plan.md"]?.facts === 1 && results["health/insurance.md"]?.result === "no facts" && results["work/desk.md"]?.result === "failed" && /does not match/.test(results["work/desk.md"]?.reason ?? ""));
  const report = failedState.build?.report ?? {};
  check([10], "The report has the calls, the seconds, and the input and output tokens", report.calls === 3 && typeof report.seconds === "number" && typeof report.input_tokens === "number" && typeof report.output_tokens === "number");
  const stillBlocked = await act("capture", { instance: name, input: asked.input, path: asked.path, revision: asked.revision, confirmed: true });
  check([8], "After a first build that failed, a capture is still refused, and says that the first build did not finish",
    typeof stillBlocked.error === "string" && stillBlocked.error.startsWith("The first build of the fact index of this handbook did not finish.") && calls().length === 3, stillBlocked.error);
  check([8], "index-state is not ready after the failed first build", failedState.ready === false && failedState.firstBuild === "open");
  const perFile = Object.fromEntries((failedState.byFile ?? []).map((item: any) => [item.file, item.facts]));
  check([12], "index-state gives the facts of each file of the fact index: the plan 1, the template 0, no row for the failed file",
    perFile["trip/plan.md"] === 1 && perFile["health/insurance.md"] === 0 && !("work/desk.md" in perFile), JSON.stringify(failedState.byFile));
  check([12], "index-state gives the last update: by a build, with its 3 calls, at the end of the build", failedState.updated?.by === "build" && failedState.updated.calls === 3
    && failedState.updated.time === failedState.build?.status?.ended, JSON.stringify(failedState.updated));

  // 5. The retry: only the call of the failed file.
  const planId = partial?.entries[0]?.id;
  write(join(replies, "build.txt"), JSON.stringify(GOOD));
  const retry = await finished((await post("index-build", { instance: name, confirmed: true })).body);
  const retryCalls = calls().slice(3);
  check([7], "The retry sends one call, the call of the failed file", retry.state === "done" && retryCalls.length === 1 && retryCalls[0] === "build work/desk.md", `${retry.state}: ${retryCalls.join(", ")}`);
  const full = load(join(state, "fact-index", "facts.json"))!;
  const ids = full.entries.map((entry) => entry.id);
  check([7], "The fact of the plan keeps its id, and the ids are unique", full.entries.find((entry) => entry.file === "trip/plan.md")?.id === planId && new Set(ids).size === ids.length, ids.join(", "));
  const doneState = await act("index-state", { instance: name });
  check([8], "The first build is done: the fact index says so, and index-state is ready", full.firstBuild === "done" && doneState.ready === true);
  check([12], "After the retry, the last update is the retry build with its 1 call, and every file has its count", doneState.updated?.by === "build" && doneState.updated.calls === 1
    && doneState.byFile?.map((item: any) => `${item.file}:${item.facts}`).join() === "health/insurance.md:0,trip/plan.md:1,work/desk.md:1", `${JSON.stringify(doneState.updated)} ${JSON.stringify(doneState.byFile)}`);
  check([6], "The template has its record and no fact after the first build", !!full.files["health/insurance.md"] && !full.entries.some((entry) => entry.file === "health/insurance.md"));

  // 6. The next build reads nothing again: the template is not read again.
  const before = calls().length;
  await build(name);
  check([6], "The next build makes no call: the template with no fact is not read again", calls().length === before);

  // 7. gcontext build prints the report. A changed file: one call.
  write(join(folder, "trip/plan.md"), PLAN + "The hotel is near the station.\n");
  write(join(replies, "build.txt"), JSON.stringify({ entries: [fact("trip/plan.md", "The hotel is near the station.")] }));
  const cli = spawnSync(process.execPath, [join(repo, "bin", "gcontext.js"), "build", name], { cwd: run, env: process.env, encoding: "utf8", timeout: 120_000 });
  const printed = cli.stdout + cli.stderr;
  check([10], "gcontext build prints the result of each file read, the calls, the seconds, and the tokens", cli.status === 0
    && printed.includes("Result of each file read: 1 with facts, 0 with no facts, 0 failed.") && printed.includes("  trip/plan.md: 2 facts") && /1 calls, [\d.]+ s, \d+ input tokens, \d+ output tokens\./.test(printed),
    `exit ${cli.status}`);
  shown.push("### gcontext build, after one changed file", "", "```", printed.replaceAll(run, "<run>").trim(), "```", "");
  check([7], "The build of one changed file sends one call", calls().length === before + 1 && calls().at(-1) === "build lines of trip/plan.md", calls().at(-1));

  // 8. After the first build, a capture passes the block, and updates the index of the changed files by itself.
  write(join(folder, "work/desk.md"), DESK + "The printer is next to the desk.\n");
  write(join(replies, "build.txt"), JSON.stringify({ entries: [fact("work/desk.md", "The printer is next to the desk.")] }));
  const fresh = await act("preview", { instance: name, input: asked.input, path: asked.path });
  const passed = await act("capture", { instance: name, input: asked.input, path: asked.path, revision: fresh.revision, confirmed: true });
  const captureCalls = calls().slice(before + 1);
  check([8], "After the first build, the capture passes the block and updates the changed file by itself", !fresh.firstIndex && !!passed.dir && !passed.error
    && captureCalls[0] === "build lines of work/desk.md" && load(join(state, "fact-index", "facts.json"))!.entries.some((entry) => entry.span === "The printer is next to the desk."),
    passed.error ?? captureCalls.join(", "));
  const callsBeforeRead = calls().length;
  const afterCapture = await act("index-state", { instance: name });
  show("index-state after the capture that updated the fact index", { ...afterCapture, build: afterCapture.build && { dir: afterCapture.build.dir, state: afterCapture.build.status.state } });
  check([12], "After the capture, the last update is by a capture with its 1 call; the desk has 2 facts", afterCapture.updated?.by === "capture" && afterCapture.updated.calls === 1
    && afterCapture.byFile?.find((item: any) => item.file === "work/desk.md")?.facts === 2, JSON.stringify(afterCapture.updated));
  check([12], "A read of index-state makes no model call", calls().length === callsBeforeRead && !existsSync(claudeCalls));

  // 9. A handbook with no content file with information: ready, and its capture makes the empty index with no call.
  const blankState = await act("index-state", { instance: blank });
  check([9], "A handbook with no content file with information is ready before any build", blankState.ready === true && blankState.information === false && blankState.firstBuild === "none");
  const blankCost = await act("index-cost", { instance: blank });
  const blankBefore = calls().length;
  let blankError = "";
  try { await propose(blank, [], join(run, "blank-proposal")); } catch (error) { blankError = message(error); }
  const blankLedger = load(join(data, blank, "fact-index", "facts.json"));
  check([9], "Its capture makes the empty fact index at once, with zero calls, and the first build is done", !blankError && calls().length === blankBefore && blankCost.calls === 0
    && !!blankLedger && blankLedger.entries.length === 0 && blankLedger.firstBuild === "done" && !!blankLedger.files["notes.md"], blankError);

  // 10. The proof stays in its folder and never calls claude -p.
  check([11], "No claude -p call", !existsSync(claudeCalls));
  check([11], "The data folder of the proof is its temporary folder", process.env.GCONTEXT_DATA_DIR === data && readdirSync(data).sort().join() === [blank, name].sort().join());
} catch (error) {
  check([], "The proof ran to its end", false, message(error));
} finally {
  server.close();
}

const ways = 12;
const missing = Array.from({ length: ways }, (_, index) => index + 1).filter((way) => !covered.has(way));
const artifact = [
  "# First fact index proof",
  "",
  "Run: `npm run e2e:first-index`. The stub runner gives fixed answers: no model call, no claude -p. The vectors come from the local model of embed.py.",
  `Run folder: a temporary folder (\`${run.replace(tmpdir(), "$TMPDIR")}\`).`,
  "",
  `Result: ${failed ? `${failed} checks failed` : "every check passed"}. Ways of failure covered: ${ways - missing.length} of ${ways}${missing.length ? ` (not covered: ${missing.join(", ")})` : ""}.`,
  "",
  "## Checks",
  "",
  ...lines.map((line) => line.replaceAll(run, "<run>")),
  "",
  "## The model calls of the run, in order",
  "",
  ...calls().map((label, index) => `${index + 1}. ${label}`),
  "",
  "## Outputs",
  "",
  ...shown,
].join("\n");
writeFileSync(join(repo, "tests/e2e/artifacts/first-index.md"), artifact);
console.log(`\n${failed ? `${failed} checks failed` : "Every check passed"}. Artifact: tests/e2e/artifacts/first-index.md`);
await exitTempRun(failed || missing.length ? 1 : 0);
