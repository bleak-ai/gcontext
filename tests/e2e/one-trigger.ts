import { createHash } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { withLock } from "../../src/gateway/state/lock.js";
import { fixture, dailyProject } from "./setup-fixture.js";
import { exitTempRun, markFailed } from "./tmp-run.mjs";

const repo = fileURLToPath(new URL("../../", import.meta.url));
const scope = fixture();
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
const writeAnswer = (name: string, result: unknown) => put(join(answers, `${name}.json`), JSON.stringify({ result }));
const waitFor = async (test: () => boolean, turns = 300) => { for (let turn = 0; turn < turns && !test(); turn += 1) await new Promise((done) => setTimeout(done, 20)); return test(); };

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
  put(aFile, sessionText(A, ["Prepare the release note.", "Name the release owner.", "Record the approval time.", "Publish the approved note."]));
  const aNext = statSync(aFile);
  put(join(checkOut, "finished", `${A}.json`), JSON.stringify({ sessionId: A, file: aFile, reason: "ended", finishedAt: new Date().toISOString(), size: aNext.size, mtime: aNext.mtimeMs }));
  const slowFake = join(scope.root, "slow-fake.mjs");
  put(slowFake, `#!${process.execPath}\nawait new Promise(done => setTimeout(done, 400)); await import(${JSON.stringify(pathToFileURL(join(repo, "health", "test", "fake-claude.mjs")).href)});\n`);
  chmodSync(slowFake, 0o755);
  const slowEnv = { ...scope.env, CONTEXT_HEALTH_CLAUDE_BIN: slowFake };
  const running = spawn(process.execPath, [join(repo, "health", "bin", "context-health.mjs"), "check", checkRoot, "--yes", "--auto"], { env: slowEnv, stdio: ["ignore", "pipe", "pipe"] });
  const runMark = join(checkOut, "map-versions", "check-run.json");
  await waitFor(() => existsSync(runMark));
  const cStat = statSync(cFile);
  put(join(checkOut, "finished", `${C}.json`), JSON.stringify({ sessionId: C, file: cFile, reason: "ended", finishedAt: new Date().toISOString(), size: cStat.size, mtime: cStat.mtimeMs }));
  const liveCode = await new Promise<number | null>((done) => running.once("exit", done));
  const afterLive = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  check("F9: a finish note that arrives during a run is checked by the same process", liveCode === 0 && afterLive.sessions[A]?.state === "checked" && afterLive.sessions[C]?.state === "checked" && afterLive.runs.slice(-2).every((run: { ok?: boolean }) => run.ok));

  const D = "dddddddd-0000-4000-8000-000000000004", dFile = join(sessionDir, `${D}.jsonl`);
  put(dFile, sessionText(D, ["Try the failing check.", "Keep its failure visible."]));
  const dStat = statSync(dFile);
  put(join(checkOut, "finished", `${D}.json`), JSON.stringify({ sessionId: D, file: dFile, reason: "ended", finishedAt: new Date().toISOString(), size: dStat.size, mtime: dStat.mtimeMs }));
  put(join(answers, "intents.json"), JSON.stringify({ exit: 2, stderr: "fixture analysis failed" }));
  const beforeFailure = healthCalls().length, failedRun = runHealth("check", checkRoot, "--yes", "--auto");
  const failedLedger = JSON.parse(readFileSync(join(checkOut, "check-queue.json"), "utf8"));
  const afterFailure = healthCalls().length;
  const stoppedRun = runHealth("check", checkRoot, "--yes", "--auto");
  check("F14: a failed session stops after three automatic tries", failedRun.status === 0 && failedLedger.sessions[D]?.state === "failed" && failedLedger.sessions[D]?.tries === 3 && afterFailure > beforeFailure && stoppedRun.status === 0 && healthCalls().length === afterFailure);
  writeAnswer("intents", { intents: [{ start: 1, goal: "Prepare a release", corrections: [] }] });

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
