// The quickstart proof: the quickstart of the README from zero to an accepted proposal, on a fictional project (Tides, a
// tide-times web app) with one synthetic Claude Code session, through the real gcontext command (node bin/gcontext.js).
//
//   npm run e2e               replay: the recorded answers of tests/e2e/answers/. No model call. Writes the artifact
//                             tests/e2e/artifacts/quickstart.md. Exit 0 only when every check passes.
//   npm run e2e -- --record   one live run with claude -p that saves each answer in tests/e2e/answers/ (model calls), then
//                             one replay run in a new run folder that writes the artifact.
//   npm run e2e -- --stub     two runs with the stub runner (src/models/stub.ts) in two run folders: no model call. It
//                             compares the keys of the calls of the two runs, to show that a key does not depend on the
//                             run folder or the time.
//
// Each run has its own folder under tests/e2e/runs/ (ignored by git), with its own home folder and data folder. The
// caches of uv and of the embedding model are shared in tests/e2e/runs/cache/, so a second run does not download them
// again. Nothing is written outside tests/e2e/runs/, except the artifact and, with --record, the answers.
// Only build, the two preanalyse runs that call the model, and the first capture get the answers of the mode. Every other
// command gets an empty answers folder, so a model call there fails with the missing-answer error. The preanalyse steps
// run in replay only when tests/e2e/answers/ holds a recorded answer of a preanalyse call.
import "./on-path.js";
import { markFailed } from "./tmp-run.mjs";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(join(HERE, "..", ".."));
const FIXTURE = join(HERE, "fixture");
const ANSWERS = join(HERE, "answers");
const ARTIFACT = join(HERE, "artifacts", "quickstart.md");
const RUNS = join(HERE, "runs");
const CACHE = join(RUNS, "cache");

const NAME = "tides";
const TRANSCRIPT = "7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35";
// The session ID of the claude-code reader: the transcript ID and the time of its first line.
const SESSION = TRANSCRIPT;
const SINCE = "2026-10-20";
// The start of the setup line of the load block, as the seed skill quotes it.
const SETUP_START = "This handbook is new. Before the first task, offer the user to set it up";

// What the session says that the rules must drop, and what it adds. The checks look for these in the handbook.
const SECRET = "hl_live_7Qm2xR9vT4kP8sW1";
const CODE_PATH = "noaa-client";
const RUN_NUMBER = /\b3\.2\b|\b40 harbors\b|\b2 of (?:the )?40\b/;
const CONNECTION = ["Harborline", "HARBORLINE_API_KEY"];
// The lines of the seeded handbook that the session makes false: the artifact shows whether they are still there.
const OLD_LINES = [
  { file: "product/overview.md", line: "Tides covers the harbors of the United States only, because its tide data comes from NOAA stations." },
  { file: "connections/noaa.md", line: "What it does: Tides gets its tide predictions from the NOAA Tides and Currents API, for the tide stations of the United States." },
  { file: "architecture/system.md", line: "The server fetches the tide predictions of a harbor from NOAA once a day and keeps them in memory." },
];

type Mode = "replay" | "record" | "stub";
type Paths = ReturnType<typeof layout>;
type Step = { title: string; command?: string; note?: string; code?: number | null; expected?: number; stdout?: string; stderr?: string };
type Check = { name: string; ok: boolean; detail?: string };
type Run = { paths: Paths; steps: Step[]; checks: Check[]; stopped?: string; capture?: string; preanalysis?: string; diff?: string; observations: string[] };

function layout(run: string) {
  const home = join(run, "home");
  return {
    run, home, data: join(home, ".gcontext"), project: join(home, "code", NAME), handbook: join(home, "code", NAME, "handbook"),
    tmp: join(run, "tmp"), noAnswers: join(run, "no-answers"), before: join(run, "handbook-before-capture"), diff: join(run, "diff"),
    keys: join(run, "keys.txt"),
  };
}

// --- Files -------------------------------------------------------------------------------------------------------------

// Every file under a folder, as sorted paths relative to it.
const filesOf = (folder: string, base = folder): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? filesOf(join(folder, entry.name), base) : [relative(base, join(folder, entry.name))])).sort();
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const handbookText = (folder: string) => filesOf(folder).map((path) => read(join(folder, path))).join("\n");
const answerFiles = () => filesOf(ANSWERS).filter((path) => path.endsWith(".json"));

// A new run folder under tests/e2e/runs/. The name has the time, so each run has its own folder.
function newRun(mode: Mode): Paths {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  let name = `${stamp}-${mode}`;
  for (let n = 2; existsSync(join(RUNS, name)); n++) name = `${stamp}-${mode}-${n}`;
  const paths = layout(join(RUNS, name));
  for (const folder of [paths.home, paths.project, paths.tmp, paths.noAnswers, CACHE]) mkdirSync(folder, { recursive: true });
  return paths;
}

// The fictional project, and the synthetic session in the Claude Code folder of the project under the home of the run,
// with its working folder set to the project of the run.
function writeFixture(paths: Paths) {
  cpSync(join(FIXTURE, "project"), paths.project, { recursive: true });
  const project = realpathSync(paths.project);
  const folder = join(paths.home, ".claude", "projects", project.replace(/[^a-zA-Z0-9]/g, "-"));
  mkdirSync(folder, { recursive: true });
  const jsonPath = JSON.stringify(project).slice(1, -1);
  writeFileSync(join(folder, `${TRANSCRIPT}.jsonl`), read(join(FIXTURE, "session.jsonl")).replaceAll("{{project}}", jsonPath));
}

// --- Commands ----------------------------------------------------------------------------------------------------------

// The environment of every command: the home folder, the data folder, and the temporary folder of the run, UTC, and the
// shared tool caches. The environment of the caller loses every variable that could reach a real state: gcontext,
// Claude, uv, and the caches. model: true gives the runner of the mode; false gives replay with an empty answers folder.
function environment(paths: Paths, mode: Mode, model: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|UV_|XDG_|FASTEMBED_|HF_|VIRTUAL_ENV$|HOME$|TMPDIR$|TZ$)/.test(key)) env[key] = value;
  }
  Object.assign(env, {
    HOME: paths.home, GCONTEXT_DATA_DIR: paths.data, TMPDIR: paths.tmp, TZ: "UTC", NO_COLOR: "1",
    UV_CACHE_DIR: join(CACHE, "uv"), UV_PYTHON_INSTALL_DIR: join(CACHE, "python"), FASTEMBED_CACHE_PATH: join(CACHE, "fastembed"),
    HF_HUB_DISABLE_TELEMETRY: "1",
    // The run has its own home folder, where claude has no login. GCONTEXT_CLAUDE_HOME points claude (doctor and the
    // model runner) at the home folder of the developer, with the login. Replay and stub never run claude -p.
    GCONTEXT_CLAUDE_HOME: homedir(),
  });
  if (!model) return { ...env, GCONTEXT_MODEL_PROVIDER: "replay", GCONTEXT_ANSWERS: paths.noAnswers };
  if (mode === "replay") return { ...env, GCONTEXT_MODEL_PROVIDER: "replay", GCONTEXT_ANSWERS: ANSWERS };
  if (mode === "stub") return { ...env, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: existsSync(join(paths.run, "index-stub")) ? join(paths.run, "index-stub") : join(HERE, "stub"), GCONTEXT_STUB_KEYS: paths.keys };
  return { ...env, GCONTEXT_MODEL_PROVIDER: "claude", GCONTEXT_RECORD: ANSWERS };
}

const quote = (word: string) => (/^[\w./:@=,+-]+$/.test(word) ? word : `'${word.replaceAll("'", "'\\''")}'`);

function gcontext(state: Run, mode: Mode, title: string, words: string[], options: { model?: boolean; expected?: number } = {}): Step {
  const started = Date.now();
  const env = environment(state.paths, mode, options.model ?? false);
  const run = spawnSync(process.execPath, [join(REPO, "bin", "gcontext.js"), ...words], {
    cwd: state.paths.project, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 30 * 60_000,
  });
  const step: Step = {
    title, command: `gcontext ${words.map(quote).join(" ")}`, code: run.status, expected: options.expected ?? 0,
    stdout: run.stdout ?? "", stderr: `${run.stderr ?? ""}${run.error ? `\n${run.error.message}` : ""}`,
  };
  state.steps.push(step);
  process.stdout.write(`  ${state.steps.length}. ${title}: exit ${run.status} (${((Date.now() - started) / 1000).toFixed(1)} s)\n`);
  if (mode !== "stub" && step.code !== step.expected && !state.stopped) {
    state.stopped = `step ${state.steps.length} (${title}): exit code ${step.code}, not ${step.expected}`;
  }
  return step;
}

const check = (state: Run, name: string, ok: boolean, detail?: string) => { state.checks.push({ name, ok, ...(detail && { detail }) }); return ok; };

// One action of the viewer in its worker process (viewer/server/command.ts), as the viewer server runs it, with the
// environment of a command with no model answers. It prints the answer of the action as JSON.
function viewerAction(state: Run, mode: Mode, title: string, action: string, body: unknown, summary: (answer: unknown) => string): unknown {
  const input = JSON.stringify(body);
  const run = spawnSync(process.execPath, ["--import", "tsx", join(REPO, "viewer", "server", "command.ts"), action], {
    cwd: REPO, env: environment(state.paths, mode, false), input, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 5 * 60_000,
  });
  let answer: unknown;
  try { answer = JSON.parse(run.stdout ?? ""); } catch { answer = { error: `no JSON answer: ${(run.stdout ?? "").slice(0, 300)}` }; }
  state.steps.push({
    title, command: `echo ${quote(input)} | node --import tsx viewer/server/command.ts ${action}`, code: run.status, expected: 0,
    note: "The worker of the viewer server runs this action. The output below is a summary of its JSON answer.",
    stdout: summary(answer), stderr: `${run.stderr ?? ""}${run.error ? `\n${run.error.message}` : ""}`,
  });
  process.stdout.write(`  ${state.steps.length}. ${title}: exit ${run.status}\n`);
  return answer;
}

// --- The flow ----------------------------------------------------------------------------------------------------------

// The row of the session in the output of gcontext inbox: its first word is its state.
const inboxState = (output: string) => output.split("\n").find((line) => line.includes(SESSION))?.trim().split(/\s+/)[0];

// The capture folders of the session in the state folder.
const captures = (paths: Paths) => filesOf(join(paths.data, NAME, "traces", SESSION)).filter((path) => /^capture-[^/]+\/trace\.json$/.test(path));

// The saved preanalyses under maps/ of the state folder, as paths under it, the oldest first in each record folder.
type SavedPreanalysis = { version?: string; state?: string; session?: string; calls?: number; refused?: boolean; error?: string; model?: string; notes?: string[];
  size?: { characters: number; limit: number }; answer?: { whatHappened?: string; topic?: string; changes?: { text: string; kind: string; status: string }[]; research?: { text: string }[] } };
const preanalyses = (paths: Paths) => filesOf(join(paths.data, NAME, "maps")).filter((path) => path.endsWith(".json"));
const savedPreanalysis = (file: string): SavedPreanalysis => (existsSync(file) ? JSON.parse(read(file)) as SavedPreanalysis : {});
const PREANALYSE_ANSWER = () => answerFiles().some((path) => path.startsWith("preanalyse-"));

function flow(mode: Mode, emptyReview = false): Run {
  const paths = newRun(mode);
  const state: Run = { paths, steps: [], checks: [], observations: [] };
  process.stdout.write(`Run folder: ${relative(REPO, paths.run)} (${mode})\n`);
  writeFixture(paths);
  const stop = () => !!state.stopped;

  // 1. doctor, with no handbook.
  const first = gcontext(state, mode, "doctor, with no handbook", ["doctor"]);
  check(state, "doctor passes with no handbook", first.code === 0 && first.stdout!.includes("No handbook in"));
  if (stop()) return state;

  // 2. init in the project folder, with only --since before the session. The name is the name of the folder, and the
  // handbook is <project>/handbook/. The recorded answers use the keep lines of templates/rules.md.
  const init = gcontext(state, mode, "init", ["init", "--since", SINCE, "--rules", join(REPO, "templates", "rules.md")]);
  check(state, "init ends with exit code 0", init.code === 0);
  check(state, "init prints the short output, with the setup of the handbook as the next step", init.stdout!.startsWith(`Handbook ${NAME} is set up. No model call.`)
    && init.stdout!.includes("  handbook   ./handbook (5 starter files)") && init.stdout!.includes("  rules      ./handbook/rules.md (a copy of ")
    && /\nNext: open Claude Code in this folder\. It sets up the handbook with you\.\nThen: work as usual\. Each session is captured when it ends, .*gcontext undo\n$/.test(init.stdout!));
  const starter = ["index.md", "product/index.md", "architecture/index.md", "connections/index.md", "plans/index.md"];
  const missing = starter.filter((path) => !existsSync(join(paths.handbook, path)));
  const unnamed = starter.filter((path) => read(join(paths.handbook, path)).includes("{{name}}"));
  check(state, "the starter handbook is there, with {{name}} replaced", !missing.length && !unnamed.length && read(join(paths.handbook, "index.md")).startsWith(`# ${NAME} handbook`),
    [...missing.map((path) => `missing ${path}`), ...unnamed.map((path) => `{{name}} in ${path}`)].join("; "));
  const settingsFile = join(paths.data, NAME, "settings.json");
  const settings = existsSync(settingsFile) ? JSON.parse(read(settingsFile)) as { handbook?: string; since?: string; rules?: string; reader?: { project?: string } } : {};
  check(state, "rules.md and settings.json exist, with the folders and --since", existsSync(join(paths.handbook, "rules.md")) && settings.rules === join(paths.handbook, "rules.md") && settings.handbook === paths.handbook
    && settings.reader?.project === realpathSync(paths.project) && settings.since === new Date(SINCE).toISOString());
  const localSettings = read(join(paths.project, ".claude", "settings.local.json"));
  check(state, "init installs the Claude Code hooks with the guard, and writes no CLAUDE.md", init.stdout!.includes("  load       Claude Code hooks (installed)")
    && localSettings.includes(`gcontext hook SessionStart ${NAME}`) && localSettings.includes(`gcontext hook PreToolUse ${NAME}`) && !existsSync(join(paths.project, "CLAUDE.md")));
  const agentsFile = read(join(paths.project, "AGENTS.md"));
  check(state, "the AGENTS.md block was added after the old line", agentsFile.startsWith("Run npm test before each commit.\n\n<!-- gcontext:begin -->")
    && agentsFile.includes("This project has a handbook: handbook/index.md") && agentsFile.trimEnd().endsWith("<!-- gcontext:end -->"));
  check(state, "the setup line is in the AGENTS.md block, because the handbook is new", agentsFile.includes(`\n${SETUP_START}`));
  if (stop()) return state;

  // 3. The seed step of the agent: the seeded handbook over the starter handbook, and the setup line out of the blocks,
  // as the seed skill does.
  cpSync(join(FIXTURE, "handbook-seeded"), paths.handbook, { recursive: true, force: true });
  for (const file of ["CLAUDE.md", "AGENTS.md"].map((name) => join(paths.project, name)).filter(existsSync)) {
    writeFileSync(file, read(file).split("\n").filter((line) => !line.startsWith(SETUP_START)).join("\n"));
  }
  state.steps.push({ title: "the seed step, by a copy", note: `The test copies tests/e2e/fixture/handbook-seeded/ over the starter handbook, and it removes the setup line from the block of AGENTS.md. It stands for the seed step of the agent, which is not part of the test. The handbook now holds:\n\n${filesOf(paths.handbook).map((path) => `- ${path}`).join("\n")}` });
  process.stdout.write(`  ${state.steps.length}. the seed step, by a copy\n`);
  check(state, "after the seed step, the AGENTS.md block has no setup line, and both markers stay", [read(join(paths.project, "AGENTS.md"))]
    .every((text) => !text.includes(SETUP_START) && text.includes("<!-- gcontext:begin -->") && text.trimEnd().endsWith("<!-- gcontext:end -->")));

  // The first fact index is a step that the person starts.
  const ledger = join(paths.data, NAME, "fact-index", "facts.json");
  // gcontext init makes the first fact index. A handbook of an earlier init has none: its folder goes aside.
  check(state, "init made the first fact index, with no facts", existsSync(ledger) && !JSON.parse(read(ledger)).entries.length);
  renameSync(dirname(ledger), `${dirname(ledger)}-of-init`);
  // This proof accepts by hand.
  writeFileSync(settingsFile, `${JSON.stringify({ ...JSON.parse(read(settingsFile)), review: true }, null, 2)}\n`);
  if (stop()) return state;

  // 5. inbox: the session is new.
  const inbox = gcontext(state, mode, "inbox", ["inbox", NAME]);
  check(state, "inbox shows the session as new", inbox.code === 0 && inboxState(inbox.stdout!) === "new", `state ${inboxState(inbox.stdout!) ?? "none"}`);
  if (stop()) return state;

  // 6. preanalyse: the Preanalyse of the session, the same call as the button of the viewer. In replay it runs only when
  // tests/e2e/answers/ holds a recorded answer of a preanalyse call.
  if (mode !== "replay" || PREANALYSE_ANSWER()) {
    const first = gcontext(state, mode, "preanalyse", ["preanalyse", NAME], { model: true });
    const files = preanalyses(paths);
    const file = files.length ? join(paths.data, NAME, "maps", files[0]!) : "";
    const saved = savedPreanalysis(file);
    if (file) state.preanalysis = file;
    check(state, "preanalyse saves one done preanalysis of the session under maps/, with one model call",
      first.code === 0 && files.length === 1 && saved.version === "map/2" && saved.state === "done" && saved.session === SESSION && saved.calls === 1
      && /^\S.*\(2026-10-20 08:00\): done$/m.test(first.stdout!) && first.stdout!.includes(`Preanalyse of ${NAME}: 1 done, 0 refused, 0 failed.`),
      `${files.length} saved, state ${saved.state ?? "none"}`);
    const maps = viewerAction(state, mode, "the list of the viewer, after the preanalyse", "maps", { instance: NAME }, (answer) => Array.isArray(answer)
      ? (answer as { session: string; current: string; state: string; calls: number }[]).map((item) => `${item.session}: ${item.current} (${item.state}, ${item.calls} ${item.calls === 1 ? "call" : "calls"})`).join("\n") || "No preanalysis."
      : JSON.stringify(answer));
    const listed = Array.isArray(maps) ? maps as { session?: string; current?: string }[] : [];
    check(state, "the viewer lists the preanalysis of the session as ready", listed.length === 1 && listed[0]!.session === SESSION && listed[0]!.current === "ready",
      listed.map((item) => `${item.current}`).join(", ") || JSON.stringify(maps).slice(0, 200));
    const again = gcontext(state, mode, "preanalyse again, nothing to do", ["preanalyse", NAME]);
    check(state, "a second preanalyse has nothing to do and makes no model call", again.code === 0
      && again.stdout!.startsWith(`Nothing to preanalyse in ${NAME}: 1 session with a current preanalysis.`) && preanalyses(paths).length === 1);
    const forced = gcontext(state, mode, "preanalyse of the session, again", ["preanalyse", NAME, SESSION], { model: true });
    const after = preanalyses(paths);
    check(state, "preanalyse <session> runs it again and saves a second preanalysis", forced.code === 0 && after.length === 2
      && savedPreanalysis(join(paths.data, NAME, "maps", after[1]!)).state === "done", `${after.length} saved`);
    if (stop()) return state;
  } else {
    state.steps.push({ title: "preanalyse, not run", note: "tests/e2e/answers/ holds no recorded answer of a preanalyse call, so this run does not run gcontext preanalyse. The stub run (npm run e2e -- --stub) runs it with a fixed answer. A recording run (npm run e2e -- --record) adds the recorded answer." });
    process.stdout.write(`  ${state.steps.length}. preanalyse, not run: no recorded answer of a preanalyse call\n`);
  }

  // 7. The capture with no fact index stops before any model call, and says to build the fact index first.
  const callCount = () => read(paths.keys).split("\n").filter(Boolean).length;
  const traces = join(paths.data, NAME, "traces");
  const sessionFolders = () => existsSync(traces) ? readdirSync(traces).length : 0;
  const callsBefore = callCount(), capturesBefore = sessionFolders();
  const refused = gcontext(state, mode, "capture with no fact index", ["capture", NAME, SESSION], { model: true, expected: 1 });
  check(state, "a capture with no fact index stops before any model call and says to build it first", refused.code === 1
    && `${refused.stdout}${refused.stderr}`.includes(`This handbook has no fact index yet. Build the fact index first: gcontext build ${NAME}.`)
    && callCount() === callsBefore && sessionFolders() === capturesBefore, `exit ${refused.code}, ${callCount() - callsBefore} calls, ${sessionFolders() - capturesBefore} capture folders`);
  if (stop()) return state;

  // 8. gcontext build: the first fact index, by code: one entry
  // for each line of information, with no model call.
  const stub = join(paths.run, "index-stub");
  if (mode === "stub") cpSync(join(HERE, "stub"), stub, { recursive: true });
  const buildCalls = callCount();
  const built = gcontext(state, mode, "build", ["build", NAME], { model: true });
  const firstIndex = existsSync(ledger) ? JSON.parse(read(ledger)) : { entries: [] };
  check(state, "gcontext build makes the first fact index by code, with no model call", built.code === 0 && firstIndex.entries.length > 0 && firstIndex.firstBuild === "done"
    && callCount() === buildCalls && /Fact index by code: .* 0 calls/.test(built.stdout!), `exit ${built.code}, ${callCount() - buildCalls} calls`);
  check(state, "each entry is one line of the handbook: the fact is the line, no search words, no index.md entry", firstIndex.entries.every((entry: { file: string; fact: string; span: string; words: string[] }) =>
    entry.fact === entry.span && !entry.words.length && !entry.file.endsWith("index.md") && read(join(paths.handbook, entry.file)).includes(entry.span)));
  if (stop()) return state;

  // 9. capture: a proposal is made.
  cpSync(paths.handbook, paths.before, { recursive: true });
  let capture: Step;
  if (mode === "stub") {
    // The Claude build is the off switch ("factIndex": "claude"). The switch makes the next build or capture build the
    // whole index again with Claude calls (the stub answers). A Claude build with invalid answers fails, names the
    // failed files, and keeps the index. A capture whose index update fails keeps its folder for retry.
    const settingsFile = join(paths.data, NAME, "settings.json");
    const setFactIndex = (value: string) => writeFileSync(settingsFile, JSON.stringify({ ...JSON.parse(read(settingsFile)), factIndex: value }, null, 2) + "\n");
    setFactIndex("claude");
    const codeIndex = read(ledger);
    writeFileSync(join(stub, "build.txt"), "Invalid index answer");
    const bad = gcontext(state, mode, "build with invalid answers, after the switch to claude", ["build", NAME], { model: true, expected: 1 });
    check(state, "a Claude build with invalid answers names the failed files and keeps the fact index", bad.code === 1
      && /The fact index build failed for \d+ of \d+ files: .*the answer is not valid JSON/.test(`${bad.stdout}${bad.stderr}`) && read(ledger) === codeIndex);
    const failed = gcontext(state, mode, "capture with a failed index update", ["capture", NAME, SESSION], { model: true, expected: 1 });
    const dir = /^Capture folder: (.+)$/m.exec(failed.stdout!)?.[1];
    check(state, "index failure keeps a saved capture for retry", failed.code === 1 && !!dir && read(ledger) === codeIndex);
    if (stop()) return state;
    cpSync(join(HERE, "stub/build.txt"), join(stub, "build.txt"));
    const retry = spawnSync(process.execPath, ["--import", "tsx", join(HERE, "index-retry.ts")], { cwd: REPO, env: environment(paths, mode, true), input: JSON.stringify({ instance: NAME, dir, run: paths.run, facts: codeIndex }), encoding: "utf8", timeout: 120000 });
    let result: {dir?:string;error?:string} = {}; try { result = JSON.parse(retry.stdout); } catch { result.error = retry.stderr || retry.stdout; }
    capture = { title: "retry first index through the queue", code: retry.status, stdout: `Proposal: ${result.dir}`, stderr: result.error };
    state.steps.push(capture);
    check(state, "the queue retry passes its HTTP proof", retry.status === 0 && !!result.dir, result.error);
    // Back to the default: the next capture builds the whole index again by code.
    setFactIndex("code");
  } else capture = gcontext(state, mode, "capture", ["capture", NAME, SESSION], { model: true });
  // The proposal ID: <session>/capture-<time>. The first line of the review, "Proposal: proposed", is its status.
  let proposal = /^Proposal: (\S+\/capture-\S+)$/m.exec(capture.stdout!)?.[1];
  const status = proposal ? read(join(paths.data, NAME, "traces", proposal, "addition", "status.json")) : "";
  check(state, "capture makes a proposal", capture.code === 0 && !!proposal && /"status": "proposed"/.test(status));
  check(state, "the fact index has facts after the capture", existsSync(ledger) && JSON.parse(read(ledger)).entries.length > 0);
  if (proposal) state.capture = join(paths.data, NAME, "traces", proposal);
  if (stop() || !proposal) { state.stopped ??= `step ${state.steps.length} (capture): no proposal ID in its output`; return state; }
  const trace = JSON.parse(read(join(state.capture!, "trace.json"))) as { title?: string };
  const preanalysisTitle = savedPreanalysis(state.preanalysis ?? "").answer?.whatHappened;
  check(state, "capture uses the saved Preanalyse title and makes no description step",
    trace.title === preanalysisTitle && !existsSync(join(state.capture!, "addition", "description.json")),
    `title ${trace.title ?? "none"}, description.json ${existsSync(join(state.capture!, "addition", "description.json")) ? "present" : "absent"}`);

  // The HTTP review loop uses fixed replies. The normal accept proof uses its new proposal.
  if (mode === "stub") {
    const review = spawnSync(process.execPath, ["--import", "tsx", join(HERE, "review-loop.ts")], {
      cwd: REPO, env: environment(paths, mode, true), encoding: "utf8", timeout: 10 * 60_000,
      input: JSON.stringify({ instance: NAME, dir: proposal, run: paths.run, handbook: paths.handbook, empty: emptyReview }),
    });
    let result: { dir?: string; error?: string } = {};
    try { result = JSON.parse(review.stdout); } catch { result.error = review.stderr || review.stdout; }
    state.steps.push({ title: "review rules and rerun through the HTTP route", code: review.status, expected: 0,
      note: "See tests/e2e/artifacts/review-loop.md for the repeatable proof.", stdout: review.stdout, stderr: review.stderr });
    check(state, "the review loop produces a new proposal with the approved rule", review.status === 0 && !!result.dir, result.error);
    if (!result.dir) { state.stopped = "review loop: " + (result.error ?? "no new proposal"); return state; }
    proposal = result.dir;
    state.capture = join(paths.data, NAME, "traces", proposal);
    if (emptyReview) return state;
  }

  // 10. accept.
  const accept = gcontext(state, mode, "accept", ["accept", NAME, proposal]);
  check(state, "accept ends with exit code 0", accept.code === 0);
  if (stop()) return state;

  // 11. The checks after the accept.
  const before = filesOf(paths.before);
  const after = filesOf(paths.handbook);
  const changed = [...new Set([...before, ...after])].filter((path) => read(join(paths.before, path)) !== read(join(paths.handbook, path)));
  check(state, "at least one handbook file changed", changed.length > 0, changed.join(", "));
  const text = handbookText(paths.handbook);
  const absent = CONNECTION.filter((word) => !text.includes(word));
  check(state, "the new connection is in the handbook (Harborline, HARBORLINE_API_KEY)", !absent.length, absent.length ? `missing ${absent.join(", ")}` : undefined);
  check(state, "the secret-looking value is not in the handbook", !text.includes(SECRET) && !text.includes("hl_live_"));
  check(state, "the file path is not in the handbook", !text.includes(CODE_PATH) && !text.includes("src/lib/tides"));
  check(state, "the run number is not in the handbook", !RUN_NUMBER.test(text), RUN_NUMBER.exec(text)?.[0]);
  const again = gcontext(state, mode, "inbox, after the accept", ["inbox", NAME]);
  check(state, "inbox shows the session as captured", again.code === 0 && inboxState(again.stdout!) === "captured", `state ${inboxState(again.stdout!) ?? "none"}`);
  const count = captures(paths).length;
  const second = gcontext(state, mode, "capture again, refused", ["capture", NAME, SESSION], { expected: 1 });
  check(state, "a second capture is refused with no model call", second.code === 1 && second.stderr!.includes("captured already")
    && !`${second.stdout}${second.stderr}`.includes("Replay: no recorded answer") && captures(paths).length === count);
  const dry = gcontext(state, mode, "build --dry, after the accept", ["build", NAME, "--dry"]);
  check(state, "build --dry plans no call (the accept updated the fact index)", dry.code === 0 && /\(0 calls\)/.test(dry.stdout!));
  for (const old of OLD_LINES) {
    state.observations.push(`${old.file}: "${old.line}" ${read(join(paths.handbook, old.file)).includes(old.line) ? "is still there" : "is gone or changed"}.`);
  }
  // The timings of each capture (src/gateway/timings.ts): each capture folder of the session has timings.json, no span
  // is unfinished, and it has one call span for each model call record in ai-calls/ that started during the capture.
  // The review calls (review-explain, review-propose) run later in their own actions and keep their records there too.
  const sessionTraces = join(traces, SESSION);
  const timings = captures(paths).map((path) => {
    const folder = join(sessionTraces, dirname(path));
    const file = join(folder, "timings.json");
    if (!existsSync(file)) return `${dirname(path)}: no timings.json`;
    const spans = (JSON.parse(read(file)) as { spans: { kind: string; status: string; start: string; end: string | null; parent_id: string | null }[] }).spans;
    const top = spans[0]!;
    const during = (at: string) => Date.parse(at) >= Date.parse(top.start) && Date.parse(at) <= Date.parse(top.end ?? top.start);
    const records = existsSync(join(folder, "ai-calls")) ? readdirSync(join(folder, "ai-calls")).filter((name) => name.endsWith(".json"))
      .filter((name) => during((JSON.parse(read(join(folder, "ai-calls", name))) as { started: string }).started)).length : 0;
    const calls = spans.filter((span) => span.kind === "call").length;
    const open = spans.filter((span) => span.status === "unfinished").length;
    return calls === records && !open ? "" : `${dirname(path)}: ${calls} call spans, ${records} call records, ${open} unfinished`;
  }).filter(Boolean);
  check(state, "each capture has timings.json with one call span for each model call", !timings.length, timings.join("; ") || `${captures(paths).length} captures`);
  // The code repair of the extract answer (C3): the fixed answer has a keep line ID as a type and an open piece with no
  // "Open:". The first capture repairs both with no correction call.
  const firstCapture = join(sessionTraces, dirname(captures(paths).sort()[0]!));
  const units = existsSync(join(firstCapture, "units.json")) ? (JSON.parse(read(join(firstCapture, "units.json"))) as { pieces: { id: string; type?: string; line?: string | null; text: string }[] }).pieces : [];
  const harbor = units.find((piece) => piece.id === "harborline-connection"), tide = units.find((piece) => piece.id === "low-tide-alert");
  const extracts = (JSON.parse(read(join(firstCapture, "timings.json"))) as { spans: { kind: string; name: string }[] }).spans.filter((span) => span.kind === "call" && span.name === "extract").length;
  // The extract prompt holds only the index.md files where the session worked (C6): this session reads no handbook file
  // (its Read is a project file), so only the top index.md, not the other index.md files of the seeded handbook.
  const extractCall = join(firstCapture, "calls", "01-extract.json");
  const extractPrompt = existsSync(extractCall) ? (JSON.parse(read(extractCall)) as { prompt: string }).prompt : "";
  const indexFiles = [...extractPrompt.matchAll(/<file path=\\"([^"\\]+)\\">/g)].map((match) => match[1]);
  check(state, "the extract prompt holds only the top index.md (the session read no handbook file)", indexFiles.length === 1 && indexFiles[0] === "index.md", `${indexFiles.join(", ") || "none"}; ${extractPrompt.length} characters`);
  check(state, "code repairs a keep line ID in type and a missing \"Open:\" with one extract call", harbor?.type === "fact" && harbor.line === "connection" && !!tide?.text.startsWith("Open: ") && extracts === 1,
    `harborline-connection ${harbor?.type}/${harbor?.line}, low-tide-alert "${tide?.text.slice(0, 12)}", ${extracts} extract calls`);
  // The extract answer has no use (C7a). The fixed answer still gives one on europe-first: it parses, and the code drops it.
  const extractSystem = existsSync(extractCall) ? (JSON.parse(read(extractCall)) as { system: string | null }).system ?? "" : "";
  const withUse = units.filter((piece) => "use" in piece).map((piece) => piece.id);
  check(state, "the extract call asks for no use, and units.json keeps none", !!extractSystem && !extractSystem.includes("`use`") && units.length > 0 && !withUse.length,
    `${extractSystem.length} characters of system text, ${extractSystem.includes("`use`") ? "names `use`" : "no `use`"}; ${units.length} pieces, ${withUse.join(", ") || "none"} with a use`);
  // The group view holds in full only the index.md files on the path of its files and of the reads (C8): the top
  // index.md and connections/index.md (the stub group answer updates it by span), not plans/index.md (plans/ has no
  // content file), which is one line of <folders>. The first capture failed its index, so the view is in the first
  // capture with a group. The span of the step "group view" counts the same view.
  const grouped = captures(paths).sort().map((path) => join(sessionTraces, dirname(path))).find((folder) => existsSync(join(folder, "addition", "groups", "01", "view.md")));
  const groupView = grouped ? read(join(grouped, "addition", "groups", "01", "view.md")) : "";
  const fullIndexes = [...groupView.matchAll(/<file path="((?:[^"]*\/)?index\.md)">/g)].map((match) => match[1]!);
  const folderLines = groupView.match(/<folders>\n([\s\S]*?)\n<\/folders>/)?.[1]?.split("\n") ?? [];
  const viewSpan = grouped ? (JSON.parse(read(join(grouped, "timings.json"))) as { spans: { name: string; attributes: Record<string, unknown> }[] }).spans.find((span) => span.name === "group view") : undefined;
  check(state, "the group view holds in full only the index.md files on the path, and the other folders as lines", fullIndexes.includes("index.md") && fullIndexes.includes("connections/index.md")
    && !fullIndexes.includes("plans/index.md") && folderLines.some((line) => line.startsWith("plans/index.md"))
    && viewSpan?.attributes.view_characters === groupView.length && viewSpan?.attributes.index_files === fullIndexes.length,
    `${grouped ? basename(grouped) : "no capture with a group"}: in full ${fullIndexes.join(", ") || "none"}; folders ${folderLines.map((line) => line.split(" | ")[0]).join(", ") || "none"}; span view_characters ${viewSpan?.attributes.view_characters} of ${groupView.length}, index_files ${viewSpan?.attributes.index_files}`);
  if (stop()) return state;

  // 12. doctor again: every check passes.
  const last = gcontext(state, mode, "doctor, at the end", ["doctor"]);
  check(state, "doctor passes every check at the end", last.code === 0 && last.stdout!.includes("Every check passes."));
  return state;
}

// --- The artifact ------------------------------------------------------------------------------------------------------

// The text of the artifact with no value that changes from run to run or from machine to machine: the run folder and its
// encoded form (the Claude Code folder name), the repository, folder times, durations, tool versions, and diff hashes.
function clean(text: string, paths: Paths): string {
  const roots = new Map<string, string>();
  const add = (path: string, name: string) => { for (const root of [path, existsSync(path) ? realpathSync(path) : path]) if (!roots.has(root)) roots.set(root, name); };
  add(paths.run, "<run>");
  add(REPO, "<repo>");
  for (const [root, name] of [...roots]) roots.set(root.replace(/[^a-zA-Z0-9]/g, "-"), `<${name.slice(1, -1)}, encoded>`);
  let out = [...roots].sort(([a], [b]) => b.length - a.length).reduce((value, [root, name]) => value.split(root).join(name), text);
  out = out.replace(/\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}(?:-\d{3})?(?:-\d+)?/g, "<time>");
  out = out.replace(/\b\d+\.\d s\b/g, "<t> s");
  out = out.replace(/^ok {4}(Node|uv|claude) .*$/gm, "ok    $1 <version>");
  // The gcontext command of the PATH depends on the machine.
  out = out.replace(/^ok {4}gcontext (command|is not on the PATH).*$/gm, "ok    gcontext command <path>");
  // Git shortens the hashes of a diff index line by the number of objects in the repository.
  out = out.replace(/^index [0-9a-f]+\.\.[0-9a-f]+/gm, "index <hash>..<hash>");
  return out;
}

// A fence longer than any run of backticks in the text.
const fenced = (text: string, language = "") => {
  const fence = "`".repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map((found) => found[0].length + 1)));
  return `${fence}${language}\n${text.replace(/\n+$/, "")}\n${fence}`;
};

type Units = {
  pieces?: { id: string; text: string; type?: string; line?: string | null; from?: string[] }[];
  discards?: { what: string; line: string | null; reason: string | null }[];
};

// The first saved preanalysis of the session: its state, its size, and its answer.
function preanalysisSection(state: Run): string[] {
  const saved = savedPreanalysis(state.preanalysis ?? "");
  const answer = saved.answer ?? {};
  return [
    "## The preanalysis", "",
    // The input ID is a hash of the session folder, which is under the run folder. The file name ends with a random ID.
    `- File: \`${relative(join(state.paths.data, NAME), state.preanalysis ?? "").replace(/^(maps\/v\d+\/)[0-9a-f]+\//, "$1<input id>/").replace(/[^/]+\.json$/, "<time>-<id>.json")}\` under the state folder.`,
    `- State: ${saved.state ?? "none"}. Model calls: ${saved.calls ?? 0}. Size: ${saved.size ? `${saved.size.characters.toLocaleString("en-US")} of ${saved.size.limit.toLocaleString("en-US")} characters` : "none"}.`,
    ...(saved.error ? [`- Error: ${saved.error}`] : []),
    ...(saved.notes?.length ? [`- Notes: ${saved.notes.join(" ")}`] : []),
    `- What happened: ${answer.whatHappened ?? ""}`,
    `- Topic: ${answer.topic ?? ""}`,
    ...(answer.changes ?? []).map((item) => `- Change (${item.kind}, ${item.status}): ${item.text}`),
    ...(answer.research ?? []).map((item) => `- Research: ${item.text}`),
  ];
}

function captureSection(state: Run): string[] {
  if (!state.capture || !existsSync(join(state.capture, "units.json"))) return ["## The capture", "", "No capture folder with units.json."];
  const units = JSON.parse(read(join(state.capture, "units.json"))) as Units;
  const pieces = units.pieces ?? [];
  const discards = units.discards ?? [];
  const oneLine = (value: string) => value.replace(/\s+/g, " ").trim();
  return [
    "## The capture", "",
    `### Kept pieces (${pieces.length})`, "",
    ...(pieces.length ? pieces.flatMap((piece) => [
      `- \`${piece.id}\` (keep line \`${piece.line ?? "none"}\`, type ${piece.type ?? "none"}): ${oneLine(piece.text)}`,
      ...(piece.from ?? []).map((quoted) => `  - quote: "${oneLine(quoted)}"`),
    ]) : ["None."]), "",
    `### Dropped items (${discards.length})`, "",
    ...(discards.length ? discards.map((item) => `- ${item.line ? `drop line \`${item.line}\`` : `no drop line, reason: ${oneLine(item.reason ?? "none")}`}: ${oneLine(item.what)}`) : ["None."]),
  ];
}

// The diff of the handbook from before the capture to after the accept, with stable headers.
function handbookDiff(state: Run): string | undefined {
  const { paths } = state;
  if (!existsSync(paths.before)) return undefined;
  cpSync(paths.before, join(paths.diff, "before"), { recursive: true });
  cpSync(paths.handbook, join(paths.diff, "after"), { recursive: true });
  const run = spawnSync("git", ["diff", "--no-index", "--no-color", "--no-ext-diff", "before", "after"], { cwd: paths.diff, env: environment(paths, "replay", false), encoding: "utf8" });
  return run.stdout ?? "";
}

// The source of the model answers, for the text at the top of the artifact.
const SOURCES: Record<Mode, string> = {
  replay: "The model answers come from tests/e2e/answers/, so a run makes no model call, and two runs give the same file.",
  record: "This is the recording run: claude -p answered each call, and tests/e2e/answers/ keeps each answer.",
  stub: "The stub runner (src/models/stub.ts) gave fixed answers, so a run makes no model call. This file shows only that the flow reaches each call.",
};

function artifact(state: Run, title: string, mode: Mode): string {
  const { paths } = state;
  const passed = state.checks.filter((item) => item.ok).length;
  const result = state.stopped
    ? `Result: the run stopped at ${state.stopped}. The steps after it did not run. ${passed} of ${state.checks.length} checks that ran pass.`
    : `Result: ${passed} of ${state.checks.length} checks pass.`;
  const steps = state.steps.flatMap((step, index) => [
    `### ${index + 1}. ${step.title}`, "",
    ...(step.command ? [fenced(`$ ${step.command}`), "", `Exit code: ${step.code}${step.code === step.expected ? "" : ` (expected ${step.expected})`}`, ""] : []),
    ...(step.note ? [step.note, ""] : []),
    ...(step.command ? [step.stdout?.trim() ? fenced(step.stdout) : "No output.", ""] : []),
    ...(step.stderr?.trim() ? ["Standard error:", "", fenced(step.stderr), ""] : []),
  ]);
  const diff = state.diff ?? (state.capture ? handbookDiff(state) : undefined);
  return clean([
    `# ${title}`, "",
    `\`npm run e2e\` (tests/e2e/quickstart.ts) writes this file. It runs the quickstart of the README from zero to an accepted proposal, on a fictional project (Tides, a tide-times web app) and one synthetic Claude Code session. ${SOURCES[mode]}`, "",
    "- `gcontext` is `node bin/gcontext.js` of this repository.",
    "- `<run>` is the run folder under tests/e2e/runs/. It holds the home folder of the run (`<run>/home`), the data folder (`<run>/home/.gcontext`), the project (`<run>/home/code/tides`), and the handbook inside the project (`<run>/home/code/tides/handbook`). `<run, encoded>` is its form in a Claude Code folder name.",
    "- `<repo>` is this repository. `<time>` is the time in a folder name, `<t> s` a duration, `<version>` the version of a tool, and `<hash>` a short git hash.",
    "- Only build, the two preanalyse runs that call the model, and the first capture get the model answers. Every other command gets an empty answers folder, so a model call there fails.", "",
    result, "",
    "## Steps", "",
    ...steps,
    ...(state.preanalysis ? [...preanalysisSection(state), ""] : []),
    ...(state.capture ? [...captureSection(state), ""] : []),
    ...(diff !== undefined ? ["## The handbook, from before the capture to after the accept", "", diff.trim() ? fenced(diff, "diff") : "No change.", ""] : []),
    ...(state.observations.length ? ["## Observations", "", "The seeded handbook holds lines that the session makes false. These are not checks.", "", ...state.observations.map((line) => `- ${line}`), ""] : []),
    "## Checks", "",
    "| Check | Result |", "| --- | --- |",
    ...state.checks.map((item) => `| ${item.name.replaceAll("|", "\\|")}${item.detail ? ` (${item.detail.replaceAll("|", "\\|")})` : ""} | ${item.ok ? "pass" : "fail"} |`),
    ...(state.stopped ? ["", `The run stopped at ${state.stopped}.`] : []),
    "",
  ].join("\n"), paths);
}

// --- Modes -------------------------------------------------------------------------------------------------------------

const ok = (state: Run) => !state.stopped && state.checks.length > 0 && state.checks.every((item) => item.ok);

function replay(): number {
  process.stdout.write(`Replay of the answers in ${relative(REPO, ANSWERS)}/ (${answerFiles().length} files). No model call.\n`);
  const state = flow("replay");
  mkdirSync(dirname(ARTIFACT), { recursive: true });
  writeFileSync(ARTIFACT, artifact(state, "The quickstart proof", "replay"));
  report(state);
  process.stdout.write(`Artifact: ${relative(REPO, ARTIFACT)}\n`);
  return ok(state) ? 0 : 1;
}

function record(): number {
  const old = answerFiles();
  if (old.length) {
    process.stderr.write(`${relative(REPO, ANSWERS)}/ holds ${old.length} answers already. Remove them with git rm first, so the folder holds the answers of one recording only.\n`);
    return 2;
  }
  process.stdout.write(`Recording: claude -p answers each call, and ${relative(REPO, ANSWERS)}/ keeps each answer. These are model calls.\n`);
  const live = flow("record");
  if (!ok(live)) markFailed();
  writeFileSync(join(live.paths.run, "quickstart.md"), artifact(live, "The quickstart proof (the recording run)", "record"));
  report(live);
  process.stdout.write(`${answerFiles().length} answers recorded. Now the replay of them, in a new run folder.\n\n`);
  return replay();
}

function stub(): number {
  const runs = [flow("stub"), flow("stub")];
  const empty = flow("stub", true);
  const lists = runs.map((state) => read(state.paths.keys).trim());
  for (const state of [...runs, empty]) {
    writeFileSync(join(state.paths.run, "quickstart.md"), artifact(state, "The quickstart proof (the stub runner)", "stub"));
    process.stdout.write(`\nThe checks of ${relative(REPO, state.paths.run)}:\n`);
    report(state);
  }
  const [a, b] = lists.map((list) => list.split("\n").filter(Boolean));
  const length = Math.max(a!.length, b!.length);
  const differ = Array.from({ length }, (_, index) => [a![index], b![index]] as const).filter(([x, y]) => x !== y);
  process.stdout.write(`\nThe keys of ${relative(REPO, runs[0]!.paths.run)} (${a!.length} calls):\n${lists[0]}\n\n`);
  process.stdout.write(differ.length ? `The keys differ from ${relative(REPO, runs[1]!.paths.run)}:\n${differ.map(([x, y]) => `- ${x ?? "(none)"}\n+ ${y ?? "(none)"}`).join("\n")}\n`
    : `The keys of ${relative(REPO, runs[1]!.paths.run)} are the same (${b!.length} calls). The diff of the two lists is empty.\n`);
  return [...runs, empty].every(ok) && !differ.length && a!.length > 0 ? 0 : 1;
}

function report(state: Run) {
  for (const item of state.checks) process.stdout.write(`  ${item.ok ? "pass" : "FAIL"}  ${item.name}${item.detail ? ` (${item.detail})` : ""}\n`);
  if (state.stopped) process.stdout.write(`Stopped at ${state.stopped}.\n${clean(state.steps.at(-1)?.stderr?.trim() ?? "", state.paths)}\n`);
}

const words = process.argv.slice(2);
const unknown = words.filter((word) => !["--record", "--stub"].includes(word));
if (unknown.length || words.length > 1) {
  process.stderr.write("Usage: npm run e2e [-- --record | -- --stub]\n");
  process.exit(2);
}
if (!statSync(FIXTURE).isDirectory()) throw new Error(`No fixture folder ${FIXTURE}.`);
process.exitCode = words[0] === "--record" ? record() : words[0] === "--stub" ? stub() : replay();
