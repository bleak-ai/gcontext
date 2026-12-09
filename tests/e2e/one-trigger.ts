import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath, pathToFileURL } from "node:url";
import { withLock } from "../../src/gateway/state/lock.js";
import { fixture, dailyProject } from "./setup-fixture.js";
import { exitTempRun, markFailed } from "./tmp-run.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const scope = fixture();
scope.env.GCONTEXT_PROOF_CLI = join(repo, "bin", "gcontext.js");
const health = join(scope.root, "CONTEXT_HEALTH_HOME"), answers = join(scope.root, "health-answers"), healthLog = join(scope.root, "health-calls.txt");
scope.env.CONTEXT_HEALTH_HOME = health;
scope.env.GCONTEXT_HEALTH_TOOL = join(repo, "health");
scope.env.CONTEXT_HEALTH_CLAUDE_BIN = join(repo, "health", "test", "fake-claude.mjs");
scope.env.CONTEXT_HEALTH_FAKE_ANSWERS = answers;
scope.env.CONTEXT_HEALTH_FAKE_LOG = healthLog;
scope.env.CLAUDE_CONFIG_DIR = join(scope.env.HOME!, ".claude");
for (const folder of [health, answers, scope.env.CLAUDE_CONFIG_DIR]) mkdirSync(folder, { recursive: true });

const rows = [
  "# One finished-session trigger proof",
  "",
  "All model work uses the setup fixture's fake runner. Every home and data folder is inside the temporary fixture.",
  "",
];
let failed = 0;
const check = (failure: string, value: boolean, detail = "") => {
  if (!value) failed += 1;
  rows.push(`- ${value ? "pass" : "FAIL"}: ${failure}${detail ? ` (${detail})` : ""}`);
  console.log(`${value ? "ok    " : "FAILED"} ${failure}${detail ? ` (${detail})` : ""}`);
};
const put = (file: string, body: string) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, body); };
const keyOf = (root: string) => `${root.split("/").at(-1)}-${createHash("sha256").update(root).digest("hex").slice(0, 6)}`;
const event = (type: "SessionStart" | "SessionEnd", session: string, file: string) => scope.run(["local-event", "claude", type], {
  input: JSON.stringify({ cwd: scope.project, session_id: session, transcript_path: file, hook_event_name: type }),
});
const message = (session: string, text: string, seconds: number) => JSON.stringify({
  type: "user", uuid: `${session}-${seconds}`, cwd: scope.project, sessionId: session,
  timestamp: new Date(Date.now() + seconds * 1000).toISOString(), message: { role: "user", content: text },
});
const healthMessage = (root: string, session: string, text: string, seconds: number) => JSON.stringify({
  type: "user", uuid: `${session}-${seconds}`, cwd: root, sessionId: session,
  timestamp: new Date(Date.now() + seconds * 1000).toISOString(), message: { role: "user", content: text },
});
const healthCalls = () => existsSync(healthLog) ? readFileSync(healthLog, "utf8").trim().split("\n").filter(Boolean) : [];
const runHealth = (...args: string[]) => spawnSync(process.execPath, [join(repo, "health", "bin", "context-health.mjs"), ...args], { env: scope.env, encoding: "utf8", timeout: 60000 });
const runSource = (source: string) => spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", source], { cwd: repo, env: scope.env, encoding: "utf8", timeout: 60000 });
const writeAnswer = (name: string, result: unknown) => put(join(answers, `${name}.json`), JSON.stringify({ result }));
const waitFor = async (test: () => boolean, turns = 300) => { for (let turn = 0; turn < turns && !test(); turn += 1) await new Promise((done) => setTimeout(done, 20)); return test(); };
const waitChild = (child: ReturnType<typeof spawn>) => new Promise<number | null>((done) => child.once("exit", done));

try {
  const project = dailyProject(scope), key = keyOf(scope.project), folder = join(health, key);
  put(join(folder, "settings.json"), JSON.stringify({ root: scope.project }));
  put(join(health, ".auto.json"), JSON.stringify({ [key]: { on: false } }));
  const session = "one-trigger", transcript = join(scope.env.CLAUDE_CONFIG_DIR!, "projects", scope.project.replace(/[^A-Za-z0-9]/g, "-"), session + ".jsonl");
  const first = "The release note names the owner who approved it.";
  const firstLine = message(session, first, 0);
  put(transcript, firstLine + "\n");
  put(join(scope.env.HOME!, "sentence"), first);
  event("SessionStart", session, transcript);
  event("SessionEnd", session, transcript);
  event("SessionEnd", session, transcript);

  const queue = join(project.dir, "queue"), notes = join(folder, "finished");
  check("F7: two hook ends make one capture job and one finish note", readdirSync(queue).length === 1 && readdirSync(notes).length === 1);
  const note = JSON.parse(readFileSync(join(notes, session + ".json"), "utf8"));
  const firstJob = JSON.parse(readFileSync(join(queue, readdirSync(queue)[0]!), "utf8"));
  check("F7: the finish note carries the capture join key", note.captureId === firstJob.id && note.sessionId === session);

  scope.run("local-worker --once");
  const tail = [
    "The second campaign checks the translated release note.",
    "The second campaign records its approval time.",
    "The second campaign keeps the signed receipt.",
  ];
  put(transcript, [firstLine, ...tail.map((text, index) => message(session, text, 20 + index))].join("\n") + "\n");
  const grownAt = new Date(Date.now() + 12000);
  utimesSync(transcript, grownAt, grownAt);
  put(join(scope.env.HOME!, "sentence"), tail[0]!);
  event("SessionEnd", session, transcript);
  scope.run("local-worker --once");

  const jobs = readdirSync(queue).map((name) => JSON.parse(readFileSync(join(queue, name), "utf8")));
  const inputs = readdirSync(join(project.dir, "inputs")).map((name) => JSON.parse(readFileSync(join(project.dir, "inputs", name), "utf8")));
  const tailInput = inputs.find((input) => input.parts?.some((part: { text?: string }) => part.text === tail[0]));
  check("F10: a grown ended session reopens without another SessionStart", jobs.length === 2 && jobs.every((job) => job.done === true));
  check("F11: the second capture reads only the three new messages", tailInput?.parts?.length === 3 && tailInput.parts.every((part: { text?: string }) => tail.includes(part.text ?? "")));
  const legacyFile = join(project.dir, "starts", createHash("sha256").update("claude\0" + session).digest("hex") + ".json");
  const legacy = JSON.parse(readFileSync(legacyFile, "utf8"));
  delete legacy.fileSize;
  put(legacyFile, JSON.stringify(legacy));
  put(transcript, readFileSync(transcript, "utf8") + message(session, "Keep the new delivery date.", 60) + "\n");
  utimesSync(transcript, grownAt, new Date(Date.parse(legacy.endedAt) + 15000));
  event("SessionEnd", session, transcript);
  check("Review 7: an upgraded start with no saved size captures its resumed tail", readdirSync(queue).length === 3
    && JSON.parse(readFileSync(legacyFile, "utf8")).fileSize === statSync(transcript).size);

  const busySession = "busy-trigger", busyTranscript = join(dirname(transcript), busySession + ".jsonl");
  put(busyTranscript, message(busySession, "A busy lock must not hold the hook.", 30) + "\n");
  event("SessionStart", busySession, busyTranscript);
  put(join(health, ".auto.json"), JSON.stringify({ [key]: { on: true } }));
  const mark = join(health, ".runs", key + ".json"), lock = mark.replace(/\.json$/, ".lock");
  mkdirSync(dirname(mark), { recursive: true });
  let release!: () => void, held!: () => void;
  const holding = new Promise<void>((done) => { release = done; });
  const ready = new Promise<void>((done) => { held = done; });
  const holder = withLock(lock, async () => { held(); await holding; });
  await ready;
  const began = Date.now();
  event("SessionEnd", busySession, busyTranscript);
  const elapsed = Date.now() - began;
  release();
  await holder;
  check("F21: a busy check lock does not hold the hook for 2.5 seconds", elapsed < 2500 && healthCalls().length === 0);

  const checkRoot = join(scope.root, "check-project");
  put(join(checkRoot, "README.md"), "# Check project\n");
  spawnSync("git", ["init", "-q"], { cwd: checkRoot, env: scope.env });
  const checkKey = keyOf(checkRoot), checkOut = join(health, checkKey);
  put(join(checkOut, "settings.json"), JSON.stringify({ root: checkRoot, sessions: "20", intentsModel: "sonnet" }));
  const sessionDir = join(scope.env.HOME!, ".claude", "projects", checkRoot.replace(/[^A-Za-z0-9]/g, "-"));
  const A = "aaaaaaaa-0000-4000-8000-000000000001", B = "bbbbbbbb-0000-4000-8000-000000000002";
  const sessionText = (id: string, words: string[]) => words.map((text, index) => healthMessage(checkRoot, id, text, 100 + index)).join("\n") + "\n";
  put(join(sessionDir, `${A}.jsonl`), sessionText(A, ["Prepare the release note.", "Name the release owner."]));
  put(join(sessionDir, `${B}.jsonl`), sessionText(B, ["Check the open draft.", "Keep this session open."]));
  writeAnswer("intents", { intents: [{ start: 1, goal: "Prepare a release", corrections: [] }] });
  writeAnswer("intent-groups", { groups: [{ label: "Prepare a release", members: [1, 2] }] });
  writeAnswer("duplicates", { facts: [] });
  writeAnswer("told-tells", { messages: [{ id: "u2", tells: "no" }] });
  const baseline = runHealth("check", checkRoot, "--yes");
  check("F13 setup: the fake model builds the first saved answers", baseline.status === 0, `${baseline.status}: ${baseline.stderr.trim().split("\n").at(-1) ?? ""}`);
  const baselineCalls = healthCalls().length;
  const aFile = join(sessionDir, `${A}.jsonl`), bFile = join(sessionDir, `${B}.jsonl`);
  put(aFile, sessionText(A, ["Prepare the release note.", "Name the release owner.", "Record the approval time."]));
  put(bFile, sessionText(B, ["Check the open draft.", "Keep this session open.", "The draft is still changing."]));
  const aStat = statSync(aFile);
  put(join(checkOut, "finished", `${A}.json`), JSON.stringify({ sessionId: A, file: aFile, reason: "ended", finishedAt: new Date().toISOString(), size: aStat.size, mtime: aStat.mtimeMs }));
  const automatic = runHealth("check", checkRoot, "--yes", "--auto");
  const scopedCalls = healthCalls().slice(baselineCalls).map(line => JSON.parse(line).stdin as string);
  const ledger = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  check("F13: an automatic check reads the finished session and holds the open session", automatic.status === 0 && scopedCalls.some(input => input.includes(A)) && !scopedCalls.some(input => input.includes(B)) && ledger.sessions[A]?.state === "checked");
  check("F15: a second trigger with no waiting session makes no model call", (() => { const before = healthCalls().length; const again = runHealth("check", checkRoot, "--yes", "--auto"); return again.status === 0 && healthCalls().length === before; })());
  const lastRun = ledger.runs.at(-1);
  check("F17: the run ledger records the fake call count and model", lastRun?.calls?.total === scopedCalls.length && lastRun?.calls?.model === "sonnet", `${lastRun?.calls?.total} ledger calls, ${scopedCalls.length} fake calls`);
  check("F22: the screen summary is newer than the completed run", statSync(join(checkOut, "screen-summary.json")).mtimeMs >= Date.parse(lastRun.endedAt));

  const C = "cccccccc-0000-4000-8000-000000000003", cFile = join(sessionDir, `${C}.jsonl`);
  put(cFile, sessionText(C, ["Finish the release checklist.", "Record the release result."]));
  const taskNotice = JSON.stringify({ type: "user", uuid: `${A}-notice`, cwd: checkRoot, sessionId: A,
    timestamp: new Date(Date.now() + 99000).toISOString(), origin: { kind: "task-notification" },
    message: { role: "user", content: "<task-notification>\n<task-id>b374shato</task-id>\n</task-notification>" } });
  put(aFile, taskNotice + "\n" + sessionText(A, ["Prepare the release note.", "Name the release owner.", "Record the approval time.", "Publish the approved note."]));
  const aNext = statSync(aFile);
  put(join(checkOut, "finished", `${A}.json`), JSON.stringify({ sessionId: A, file: aFile, reason: "ended", finishedAt: new Date().toISOString(), size: aNext.size, mtime: aNext.mtimeMs }));
  const slowFake = join(scope.root, "slow-fake.mjs");
  put(slowFake, `#!${process.execPath}\nawait new Promise(done => setTimeout(done, 400)); await import(${JSON.stringify(pathToFileURL(join(repo, "health", "test", "fake-claude.mjs")).href)});\n`);
  chmodSync(slowFake, 0o755);
  const slowEnv = { ...scope.env, CONTEXT_HEALTH_CLAUDE_BIN: slowFake };
  const running = spawn(process.execPath, [join(repo, "health", "bin", "context-health.mjs"), "check", checkRoot, "--yes", "--auto"], { env: slowEnv, stdio: ["ignore", "pipe", "pipe"] });
  const runMark = join(checkOut, "map-versions", "check-run.json");
  await waitFor(() => existsSync(runMark));
  const runningScreen = runHealth("screen", checkRoot);
  const cStat = statSync(cFile);
  put(join(checkOut, "finished", `${C}.json`), JSON.stringify({ sessionId: C, file: cFile, reason: "ended", finishedAt: new Date().toISOString(), size: cStat.size, mtime: cStat.mtimeMs }));
  const liveCode = await new Promise<number | null>((done) => running.once("exit", done));
  const finishedScreen = runHealth("screen", checkRoot);
  const afterLive = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  check("F9: a finish note that arrives during a run is checked by the same process", liveCode === 0 && afterLive.sessions[A]?.state === "checked" && afterLive.sessions[C]?.state === "checked" && afterLive.runs.slice(-2).every((run: { ok?: boolean }) => run.ok));
  check("F16 F18: the screen changes from Running to the last completed check without a click", runningScreen.status === 0 && runningScreen.stdout.includes('"running"')
    && finishedScreen.status === 0 && finishedScreen.stdout.includes('"last"') && !finishedScreen.stdout.includes('"running":{"'), `${runningScreen.status} then ${finishedScreen.status}`);
  const runningData = JSON.parse(runningScreen.stdout);
  check("The running check skips a task notification and names the session from the first real user message",
    runningData.check.running.sessions[0] === "Prepare the release note", runningData.check.running.sessions[0]);

  const D = "dddddddd-0000-4000-8000-000000000004", dFile = join(sessionDir, `${D}.jsonl`);
  put(dFile, sessionText(D, ["Try the failing check.", "Keep its failure visible."]));
  const dStat = statSync(dFile);
  put(join(checkOut, "finished", `${D}.json`), JSON.stringify({ sessionId: D, file: dFile, reason: "ended", finishedAt: new Date().toISOString(), size: dStat.size, mtime: dStat.mtimeMs }));
  put(join(answers, "intents.json"), JSON.stringify({ exit: 2, stderr: "fixture analysis failed" }));
  const beforeFailure = healthCalls().length, failedRun = runHealth("check", checkRoot, "--yes", "--auto");
  const failedLedger = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  const afterFailure = healthCalls().length;
  const stoppedRun = runHealth("check", checkRoot, "--yes", "--auto");
  const failedScreen = runHealth("screen", checkRoot);
  check("F14: a failed session stops after three automatic tries", failedRun.status === 0 && failedLedger.sessions[D]?.state === "failed" && failedLedger.sessions[D]?.tries === 3 && afterFailure > beforeFailure && stoppedRun.status === 0 && healthCalls().length === afterFailure);
  writeAnswer("intents", { intents: [{ start: 1, goal: "Prepare a release", corrections: [] }] });
  const screenModule = pathToFileURL(join(repo, "viewer", "server", "screen.ts")).href;
  const retryRun = runSource(`const screen = await import(${JSON.stringify(screenModule)});
const request = {project:${JSON.stringify(checkKey)}, confirmed:true, retry:true, expect:1};
await screen.screenCheck(request);
while (screen.screenJob(request)?.state === "running") await new Promise(resolve => setTimeout(resolve, 25));`);
  const retryScreen = runHealth("screen", checkRoot);
  const retryLedger = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  check("Review 4: Retry through the viewer reads only the failed session", JSON.stringify(retryLedger.runs.at(-1)?.sessions) === JSON.stringify([D])
    && retryLedger.sessions[D]?.state === "checked" && !healthCalls().slice(afterFailure).some(line => JSON.parse(line).stdin.includes(B)));
  check("F14 F16: a failed screen stays visible with Retry, then Retry completes that session", failedScreen.status === 0 && failedScreen.stdout.includes('"failed"')
    && retryRun.status === 0 && retryLedger.sessions[D]?.state === "checked" && retryScreen.stdout.includes('"last"') && !retryScreen.stdout.includes('"failed":{"'), `${failedScreen.status}, ${retryRun.status}, ${retryLedger.sessions[D]?.state}`);

  const E = "eeeeeeee-0000-4000-8000-000000000005", eFile = join(sessionDir, `${E}.jsonl`);
  put(eFile, sessionText(E, ["Recover the interrupted check.", "Finish it on the next trigger."]));
  const eStat = statSync(eFile);
  put(join(checkOut, "finished", `${E}.json`), JSON.stringify({ sessionId: E, file: eFile, reason: "ended", finishedAt: new Date().toISOString(), size: eStat.size, mtime: eStat.mtimeMs }));
  const interrupted = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  interrupted.sessions[E] = { state: "checking", size: eStat.size, tries: 1, checkedAt: null, error: null, file: eFile };
  put(join(checkOut, "check-queue.json"), JSON.stringify(interrupted));
  put(join(health, ".auto.json"), JSON.stringify({ [checkKey]: { on: true } }));
  put(join(health, ".runs", `${checkKey}.json`), JSON.stringify({ pid: 2147480000, calls: true, auto: true }));
  const trigger = `const tools = await import(${JSON.stringify(pathToFileURL(join(repo, "src", "local", "health-tool.ts")).href)}); await tools.requestCheck(${JSON.stringify(checkRoot)});`;
  const recovered = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", trigger], { cwd: repo, env: scope.env, encoding: "utf8", timeout: 10000 });
  const didRecover = await waitFor(() => {
    try { return JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8")).sessions[E]?.state === "checked"; } catch { return false; }
  }, 10000);
  const recoveredLedger = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  check("F19: a dead run file does not block the next trigger", recovered.status === 0 && didRecover && recoveredLedger.sessions[E]?.tries === 2);

  scope.env.GCONTEXT_SWEEP_MS = "0";
  put(join(health, ".auto.json"), JSON.stringify({ [key]: { on: true }, [checkKey]: { on: true } }));
  const mainLedgerFile = join(folder, "check-queue.json"), mainLedger = JSON.parse(readFileSync(mainLedgerFile, "utf8"));
  mainLedger.sessions ??= {};
  mainLedger.baseline = new Date(Date.now() - 2 * 60 * 60_000).toISOString();
  for (const name of readdirSync(notes)) {
    const saved = JSON.parse(readFileSync(join(notes, name), "utf8"));
    mainLedger.sessions[saved.sessionId] = { state: "checked", size: saved.size, checkedAt: new Date().toISOString(), tries: 1, error: null };
  }
  put(mainLedgerFile, JSON.stringify(mainLedger));
  const sweep = () => scope.run("local-sweep");
  const oldTime = (minutes: number) => new Date(Date.now() - minutes * 60_000);

  const recent = "recent-quiet", recentFile = join(dirname(transcript), `${recent}.jsonl`);
  put(recentFile, [message(recent, "Keep the recent session open.", 40), message(recent, "Do not finish it after five minutes.", 41)].join("\n") + "\n");
  event("SessionStart", recent, recentFile);
  utimesSync(recentFile, oldTime(5), oldTime(5));
  const recentQueue = readdirSync(queue).length;
  sweep();
  check("F1: a session quiet for five minutes stays open", readdirSync(queue).length === recentQueue && !existsSync(join(notes, `${recent}.json`)));

  const quiet = "quiet-finish", quietFile = join(dirname(transcript), `${quiet}.jsonl`);
  put(quietFile, [message(quiet, "Capture the quiet session.", 50), message(quiet, "Check its problems too.", 51)].join("\n") + "\n");
  event("SessionStart", quiet, quietFile);
  utimesSync(quietFile, oldTime(31), oldTime(31));
  put(join(scope.env.HOME!, "sentence"), "Capture the quiet session.");
  const quietQueue = readdirSync(queue).length, quietRuns = (JSON.parse(readFileSync(mainLedgerFile, "utf8")).runs ?? []).length;
  sweep();
  const quietChecked = await waitFor(() => {
    try { return JSON.parse(readFileSync(mainLedgerFile, "utf8")).sessions?.[quiet]?.state === "checked"; } catch { return false; }
  }, 1000);
  scope.run("local-worker --once");
  const afterQuiet = JSON.parse(readFileSync(mainLedgerFile, "utf8"));
  check("F1 F20: 31 quiet minutes trigger one capture, one note, and one check without a viewer", quietChecked && readdirSync(queue).length === quietQueue + 1 && existsSync(join(notes, `${quiet}.json`)) && afterQuiet.runs.length === quietRuns + 1);

  const busy = "busy-quiet", busyFile = join(dirname(transcript), `${busy}.jsonl`);
  put(busyFile, [message(busy, "Wait while this process is busy.", 60), message(busy, "Finish after it becomes idle.", 61)].join("\n") + "\n");
  event("SessionStart", busy, busyFile);
  utimesSync(busyFile, oldTime(31), oldTime(31));
  const processFile = join(scope.env.CLAUDE_CONFIG_DIR!, "sessions", "one-trigger.json");
  put(processFile, JSON.stringify({ sessionId: busy, pid: process.pid, status: "busy" }));
  sweep();
  const heldBusy = !existsSync(join(notes, `${busy}.json`));
  put(processFile, JSON.stringify({ sessionId: busy, pid: process.pid, status: "idle" }));
  put(join(scope.env.HOME!, "sentence"), "Wait while this process is busy.");
  sweep();
  const idleFinished = await waitFor(() => existsSync(join(notes, `${busy}.json`)));
  scope.run("local-worker --once");
  check("F1: a live busy process delays quiet finish, and idle allows it", heldBusy && idleFinished);

  const touchedBefore = readdirSync(queue).length, touchedNote = JSON.parse(readFileSync(join(notes, `${quiet}.json`), "utf8"));
  const touchedAt = oldTime(30.5);
  utimesSync(quietFile, touchedAt, touchedAt);
  sweep();
  const touchedAfter = JSON.parse(readFileSync(join(notes, `${quiet}.json`), "utf8"));
  check("F3 F4: a new file time with the same size starts no second finish", readdirSync(queue).length === touchedBefore && touchedAfter.size === touchedNote.size && touchedAfter.mtime === touchedNote.mtime);

  const both = "hook-sweep", bothFile = join(dirname(transcript), `${both}.jsonl`);
  put(bothFile, [message(both, "End through the hook and sweep.", 70), message(both, "Keep one result.", 71)].join("\n") + "\n");
  event("SessionStart", both, bothFile);
  utimesSync(bothFile, oldTime(31), oldTime(31));
  const bothQueue = readdirSync(queue).length;
  event("SessionEnd", both, bothFile);
  sweep();
  check("F7: hook end and quiet sweep make one capture and one note", readdirSync(queue).length === bothQueue + 1 && readdirSync(notes).filter(name => name === `${both}.json`).length === 1);

  const parallel = "parallel-sweep", parallelFile = join(dirname(transcript), `${parallel}.jsonl`);
  put(parallelFile, [message(parallel, "Let two sweep callers race.", 80), message(parallel, "Keep one finish.", 81)].join("\n") + "\n");
  event("SessionStart", parallel, parallelFile);
  utimesSync(parallelFile, oldTime(31), oldTime(31));
  scope.env.GCONTEXT_SWEEP_MS = "60000";
  put(join(scope.env.GCONTEXT_DATA_DIR!, ".local", "sweep.json"), JSON.stringify({ at: new Date(0).toISOString() }));
  const beforeParallel = readdirSync(queue).length;
  const firstSweep = spawn(process.execPath, [scope.env.GCONTEXT_PROOF_CLI!, "local-sweep"], { cwd: repo, env: scope.env, stdio: "ignore" });
  const secondSweep = spawn(process.execPath, [scope.env.GCONTEXT_PROOF_CLI!, "local-sweep"], { cwd: repo, env: scope.env, stdio: "ignore" });
  await Promise.all([waitChild(firstSweep), waitChild(secondSweep)]);
  check("F8: two sweep callers make one finish", readdirSync(queue).length === beforeParallel + 1 && readdirSync(notes).filter(name => name === `${parallel}.json`).length === 1);
  scope.env.GCONTEXT_SWEEP_MS = "0";

  const noStart = "no-hook-start", noStartFile = join(dirname(transcript), `${noStart}.jsonl`);
  put(noStartFile, [message(noStart, "Check a session with no start hook.", 90), message(noStart, "Do not capture it.", 91)].join("\n") + "\n");
  utimesSync(noStartFile, oldTime(31), oldTime(31));
  const headless = "headless-run", headlessFile = join(dirname(transcript), `${headless}.jsonl`);
  put(headlessFile, [JSON.stringify({ entrypoint: "sdk-cli", timestamp: new Date().toISOString() }), message(headless, "Ignore the model run.", 92), message(headless, "It must not call itself.", 93)].join("\n") + "\n");
  utimesSync(headlessFile, oldTime(31), oldTime(31));
  const beforeNoStart = readdirSync(queue).length;
  sweep();
  await waitFor(() => existsSync(join(notes, `${noStart}.json`)));
  check("F6: a session without a start can be checked but is not captured, and a headless run is ignored", readdirSync(queue).length === beforeNoStart && existsSync(join(notes, `${noStart}.json`)) && !existsSync(join(notes, `${headless}.json`)));
  await waitFor(() => {
    try { return JSON.parse(readFileSync(mainLedgerFile, "utf8")).sessions?.[noStart]?.state === "checked"; } catch { return false; }
  }, 1000);
  await waitFor(() => !existsSync(join(health, ".runs", `${key}.json`)), 1000);

  const empty = "empty-start", missingFile = join(dirname(transcript), `${empty}.jsonl`);
  event("SessionStart", empty, missingFile);
  const emptyStartFile = join(project.dir, "starts", createHash("sha256").update(`claude\0${empty}`).digest("hex") + ".json");
  const emptyStart = JSON.parse(readFileSync(emptyStartFile, "utf8"));
  put(emptyStartFile, JSON.stringify({ ...emptyStart, start: new Date(Date.now() - 25 * 60 * 60_000).toISOString() }));
  const beforeEmptyCalls = healthCalls().length;
  sweep();
  const closedEmpty = JSON.parse(readFileSync(emptyStartFile, "utf8"));
  check("F5: a 25 hour start with no file closes empty and makes no call", closedEmpty.ended === true && closedEmpty.empty === true && healthCalls().length === beforeEmptyCalls);

  const oldRoot = join(scope.root, "older-project"), oldKey = keyOf(oldRoot), oldOut = join(health, oldKey);
  put(join(oldRoot, "README.md"), "# Older project\n");
  spawnSync("git", ["init", "-q"], { cwd: oldRoot, env: scope.env });
  put(join(oldOut, "settings.json"), JSON.stringify({ root: oldRoot }));
  const oldSession = "older-before-build", oldFile = join(scope.env.CLAUDE_CONFIG_DIR!, "projects", oldRoot.replace(/[^A-Za-z0-9]/g, "-"), `${oldSession}.jsonl`);
  put(oldFile, [healthMessage(oldRoot, oldSession, "This session predates the build.", 100), healthMessage(oldRoot, oldSession, "Wait for Read them.", 101)].join("\n") + "\n");
  utimesSync(oldFile, oldTime(90), oldTime(90));
  const beforeOlderCalls = healthCalls().length;
  sweep();
  const oldLedger = JSON.parse(readFileSync(join(oldOut, "check-queue.json"), "utf8"));
  check("F12: the first sweep counts older sessions and makes no call", Object.keys(oldLedger.older ?? {}).length === 1 && oldLedger.older[oldSession]?.size === statSync(oldFile).size && healthCalls().length === beforeOlderCalls);
  const oldActions = runSource(`const screen = await import(${JSON.stringify(screenModule)});
const off = await screen.screenAuto({ project: ${JSON.stringify(oldKey)}, on: false });
const on = await screen.screenAuto({ project: ${JSON.stringify(oldKey)}, on: true });
const choice = JSON.parse((await import("node:fs")).readFileSync(${JSON.stringify(join(health, ".auto.json"))}, "utf8"))[${JSON.stringify(oldKey)}];
const older = await screen.screenReadOlder({ project: ${JSON.stringify(oldKey)}, confirmed: true, expect: 1 });
console.log(JSON.stringify({ off, on, older, choice }));`);
  const oldRead = await waitFor(() => {
    try { const saved = JSON.parse(readFileSync(join(oldOut, "check-queue.json"), "utf8")); return !saved.older?.[oldSession] && saved.sessions?.[oldSession]?.state === "checked"; } catch { return false; }
  }, 10000);
  const oldActionLine = oldActions.stdout.trim().split("\n").at(-1) ?? "";
  check("Review 8: Turn on saves the switch without starting a run", oldActions.status === 0 && !JSON.parse(oldActionLine).choice.last);
  check("F12 F24: the project switch turns off and on, then Read them reads the named older session once", oldActions.status === 0 && oldActionLine.includes('"on":false')
    && oldActionLine.includes('"on":true') && oldActionLine.includes('"sessions":1') && oldRead, `${oldActions.status}: ${oldActions.stderr.trim().split("\n").at(-1) ?? oldActionLine}`);

  const projectFile = join(project.dir, "project.json"), activeProject = JSON.parse(readFileSync(projectFile, "utf8"));
  put(projectFile, JSON.stringify({ ...activeProject, phase: "off" }));
  const inactive = "inactive-project", inactiveFile = join(dirname(transcript), `${inactive}.jsonl`);
  put(inactiveFile, [message(inactive, "Do not scan an inactive project.", 110), message(inactive, "Leave it alone.", 111)].join("\n") + "\n");
  utimesSync(inactiveFile, oldTime(31), oldTime(31));
  const beforeInactive = readdirSync(queue).length;
  sweep();
  check("F23: an inactive registered project is skipped", readdirSync(queue).length === beforeInactive && !existsSync(join(notes, `${inactive}.json`)));
  put(projectFile, JSON.stringify(activeProject));

  scope.env.GCONTEXT_SWEEP_MS = "60000";
  const codexId = "codex-review", rollout = join(scope.env.CODEX_HOME!, "sessions/2026/rollout-review.jsonl");
  put(rollout, JSON.stringify({ type: "session_meta", payload: { id: codexId, cwd: scope.project, source: "cli" } }) + "\n");
  const beforeCodex = readdirSync(queue).length;
  scope.run(["local-event", "codex", "SessionEnd"], { input: JSON.stringify({ cwd: scope.project, session_id: codexId, transcript_path: rollout, hook_event_name: "SessionEnd" }) });
  check("Review 5: a Codex end queues capture only", readdirSync(queue).length === beforeCodex + 1 && !existsSync(join(notes, codexId + ".json")));

  const toggle = (on: boolean) => runSource(`const screen = await import(${JSON.stringify(screenModule)});
await screen.screenAuto({ project: ${JSON.stringify(checkKey)}, on: ${on} });`);
  const off = toggle(false), beforeOff = healthCalls().length;
  const pendingIds = Array.from({ length: 5 }, (_, i) => `1234000${i}-0000-4000-8000-000000000001`);
  for (const id of pendingIds) {
    const file = join(sessionDir, id + ".jsonl");
    put(file, sessionText(id, ["Read the project.", "Record the decision."]));
    put(join(checkOut, "finished", id + ".json"), JSON.stringify({ sessionId: id, file, reason: "ended", size: statSync(file).size }));
  }
  const paused = runHealth("check", checkRoot, "--auto", "--yes");
  const pending = JSON.parse(runHealth("screen", checkRoot).stdout).check.pending;
  const enabled = toggle(true);
  check("Review 3 and 8: five finished sessions wait with the switch off and turning it on starts no run",
    off.status === 0 && paused.status === 0 && pending === 5 && enabled.status === 0 && healthCalls().length === beforeOff
    && !existsSync(join(health, ".runs", checkKey + ".json")),
    `waiting: ${pending}, calls: ${healthCalls().length - beforeOff}, exit codes: ${[off.status, paused.status, enabled.status].join(", ")}`);
  const getQueue = () => JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  const short = runHealth("check", checkRoot, "--yes", "--auto", "--sessions", "1");
  check("Review 2 and 3: all five notes get rule and told results with a one-session limit", short.status === 0 && pendingIds.every(id => getQueue().sessions[id]?.state === "checked"
    && ["rule-check", "told-check"].every(kind => {
      const answer = join(checkOut, kind, id + ".json");
      return existsSync(answer) && JSON.parse(readFileSync(answer, "utf8")).ok;
    })));

  const skippedId = "one-message-review", skippedFile = join(sessionDir, skippedId + ".jsonl");
  put(skippedFile, sessionText(skippedId, ["Only the opening message."]));
  put(join(checkOut, "finished", skippedId + ".json"), JSON.stringify({ sessionId: skippedId, file: skippedFile, reason: "ended", size: statSync(skippedFile).size }));
  const noteId = "abcd1234-0000-4000-8000-000000000009", waitingFile = join(sessionDir, noteId + ".jsonl");
  put(waitingFile, sessionText(noteId, ["Check this waiting session.", "Use the saved note."]));
  put(join(checkOut, "finished", noteId + ".json"), JSON.stringify({ sessionId: noteId, file: waitingFile, reason: "ended", size: statSync(waitingFile).size }));
  const brokenRoot = join(scope.root, "aaa-broken"), brokenOut = join(health, keyOf(brokenRoot));
  put(join(brokenRoot, "README.md"), "# Broken fixture\n");
  put(join(brokenOut, "settings.json"), JSON.stringify({ root: brokenRoot }));
  put(join(brokenOut, "check-queue.json"), "{");
  scope.env.GCONTEXT_SWEEP_MS = "0";
  const sweepLog = sweep();
  check("Review 10: a bad project is named in the sweep log", sweepLog.includes(brokenRoot));
  check("Review 3 and 10: the sweep recovers waiting notes after a bad project", await waitFor(() => getQueue().sessions[noteId]?.state === "checked"));
  const lastChecked = JSON.parse(runHealth("screen", checkRoot).stdout).check.last.sessions;
  check("Review 2: a session that neither check read is skipped", getQueue().sessions[skippedId]?.state === "skipped"
    && lastChecked.includes(noteId) && !lastChecked.includes(skippedId));

  const detachedMark = join(scope.root, "detached-proof"), entry = join(scope.root, "hook.ts");
  put(entry, `import fs from 'node:fs'; import {event} from ${JSON.stringify(join(repo, "src/local/events.js"))};
if (process.argv[2] === 'local-sweep') fs.writeFileSync(${JSON.stringify(detachedMark)}, 'swept');
else void event('claude', 'SessionStart');`);
  const hooked = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), entry], { env: scope.env, encoding: "utf8",
    input: JSON.stringify({ cwd: checkRoot, session_id: noteId, hook_event_name: "SessionStart" }) });
  check("Review 10: the detached sweep inherits the hook's TypeScript loader", hooked.status === 0 && await waitFor(() => existsSync(detachedMark), 100));

  // A worker can own the run mark before it has claimed its first session.
  const owner = spawn(process.execPath, ["-e", "setTimeout(() => {}, 8000)", "context-health.mjs", oldRoot, "--yes"], { env: scope.env, stdio: "ignore" });
  const ownerExit = waitChild(owner);
  let live;
  try {
    put(join(health, ".runs", oldKey + ".json"), JSON.stringify({ pid: owner.pid, auto: true, calls: true }));
    const response = runSource(`const screen = await import(${JSON.stringify(screenModule)});
console.log(JSON.stringify((await screen.screenView({ project: ${JSON.stringify(oldKey)} })).check.running));`);
    live = JSON.parse(response.stdout.trim().split("\n").at(-1) || "null");
  } finally { owner.kill(); await ownerExit; }
  check("Review 1: the server returns full progress while the worker starts", live?.sessions?.length === 0 && live.done === 0 && live.total === 0 && live.traceRunId === null);

  // Both writers must wait behind the same process lock and preserve the other writer's fields.
  const oldQueue = () => JSON.parse(readFileSync(join(oldOut, "check-queue.json"), "utf8"));
  const db = new DatabaseSync(join(oldOut, "check-queue.lock"));
  db.exec("BEGIN IMMEDIATE");
  const preLock = oldQueue();
  delete preLock.baseline;
  put(join(oldOut, "check-queue.json"), JSON.stringify(preLock));
  const hookChild = spawn(process.execPath, [scope.env.GCONTEXT_PROOF_CLI!, "local-sweep"], { env: scope.env, stdio: "ignore" });
  const checkChild = spawn(process.execPath, [join(repo, "health/bin/context-health.mjs"), "check", oldRoot, "--yes"], { env: scope.env, stdio: "ignore" });
  const completed = Promise.all([waitChild(hookChild), waitChild(checkChild)]);
  await new Promise(resolve => setTimeout(resolve, 900));
  const protectedBoth = JSON.stringify(oldQueue()) === JSON.stringify(preLock);
  db.close();
  const codes = await completed;
  check("Review 6: the sweep and check share a lock and both updates survive", protectedBoth && codes.every(code => code === 0)
    && !!oldQueue().baseline && oldQueue().runs.at(-1)?.trigger === "manual" && oldQueue().runs.at(-1)?.ok,
    `held: ${protectedBoth}, child exits: ${codes.join(", ")}`);

  const fakeCalls = existsSync(join(scope.env.HOME!, "calls")) ? readFileSync(join(scope.env.HOME!, "calls"), "utf8").trim().split("\n").filter(Boolean).length : 0;
  rows.push("", `Capture fake model calls: ${fakeCalls}.`, `Check fake model calls: ${healthCalls().length}.`);
} catch (error) {
  failed += 1;
  rows.push(`- FAIL: ${error instanceof Error ? error.message : String(error)}`);
  console.error(error);
}

rows.push("", failed ? `${failed} checks failed.` : "All checks pass.");
writeFileSync(join(repo, "tests/e2e/artifacts/one-trigger.md"), rows.join("\n") + "\n");
if (failed) markFailed();
console.log(`\n${failed ? `${failed} checks failed` : "All checks pass"}. Artifact: tests/e2e/artifacts/one-trigger.md`);
await exitTempRun(failed ? 1 : 0);
