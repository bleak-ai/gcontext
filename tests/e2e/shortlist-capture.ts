import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the shortlist capture. It runs the real command with the Jev stub and the stub model runner.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. An automated session reaches Jev or Claude after the build.
//  2. A session below the score threshold reaches Jev. Since the confirm signal of failure 16, a user passage always
//     gets confirm 1, so the threshold guards only agent text. An unrelated user message passes it, and Jev pass 1 is
//     its guard: it drops everything, at the cost of 1 Jev call and no Claude call.
//  3. Pass 1 keeps nothing, but pass 2 or Claude still runs.
//  4. A good session writes outside its chosen folder, or loses the selected item.
//  5. A group of repeats with no adds-fact item loses every item.
//  6. A later agent result is not offered as a from-evidence item.
//  7. Folder rules change the two-call prompt or a malformed folder rule passes.
//  8. A missing Jev key fails instead of taking the two-call path with a note.
//  9. A handbook with no facts stops every session at the threshold, so its first capture never comes.
// 10. With no facts, an unrelated session reaches Claude. Its user message passes the threshold (failure 2), so Jev
//     pass 1 must drop it with 1 Jev call.
// 11. Place cannot choose a folder of ## Folders that does not exist yet, so a new handbook keeps every item pending.
// 12. A session that a person continued through an SDK client (some lines "cli", some "sdk-cli") stops as automated.
// 13. Place describes a folder that exists by the first lines of a file, not by its keep line of ## Folders, so Jev
//     answers need-context.
// 14. Pass 1 gets a Claude Code command text (/clear) as its task, not the task of pass 2, and command texts or
//     "[Request interrupted by user]" become candidates of the shortlist.
// 15. With no handbook read, an empty folder beats a folder with facts only because its score is scaled up.
// 16. The confirm signal does not separate passages: an agent passage gets confirm 1 when the next user message only
//     has a confirm word somewhere ("ok, wait, why ...?"), a user decision with no confirm word after it is lowered, and
//     a bare user message ("go", "ok") becomes a candidate.
// 17. Compare marks a file outside the chosen folder "change" (a correction of an out-of-date fact), and the filter of
//     the chosen folder removes it, so the handbook stays out of date.
// 18. One folder for the whole session: a session with content for two folders writes into one folder only.
// 19. Pass 1 judges each passage against one folder. Question A (lasting) must judge against every rule together, and
//     question B (the folder: each folder of ## Folders, or none) must come only for the passages that A kept.
// 20. A session where question A keeps nothing still reaches question B, pass 2, or Claude, or a folder with nothing
//     kept still gets a pass 2 call.
// 22. A passage with no clear folder (none, or a top folder under 0.5) still reaches pass 2.
// 21. A handbook with no ## Folders loses its one-folder pass 1 (keep or drop for the best folder).
import "./on-path.js";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import type { Source } from "../../src/gateway/contracts/source.js";
import { parseRules } from "../../src/gateway/state/rules.js";
import { buildContext, type Passage } from "../../src/gateway/shortlist/context.js";
import { keepRepeatGroups } from "../../src/gateway/shortlist/run.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(join(HERE, "..", ".."));
const FIXTURE = join(HERE, "fixture");
const ARTIFACT = join(HERE, "artifacts", "shortlist-capture.md");
const CACHE = process.env.GCONTEXT_E2E_CACHE || join(HERE, "runs", "cache");
const NAME = "tides";
const SESSION = "7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35";
const ROOT = makeTempRun("gcontext-shortlist-capture-");
const CHOSEN_TEXT = "Good. We stop using NOAA: Harborline also covers the US harbors, so one source is enough. And we launch in Europe first, not worldwide, because most people on the waitlist sail in France and Spain.";
const ADDED = "- Tides uses Harborline for US and European harbors, and launches in Europe first.";

type Check = { name: string; ok: boolean; detail?: string };
type Step = { run: string; title: string; command: string; code: number | null; stdout: string; stderr: string };
type Run = { name: string; root: string; home: string; data: string; project: string; handbook: string; stub: string; jevStub: string; jevKeys: string; session: string; env: NodeJS.ProcessEnv };
const checks: Check[] = [], steps: Step[] = [];
const check = (name: string, ok: boolean, detail?: string) => { checks.push({ name, ok, ...(detail && { detail }) }); process.stdout.write(`  ${ok ? "pass" : "FAIL"}: ${name}${!ok && detail ? ` (${detail})` : ""}\n`); };
const read = (file: string) => existsSync(file) ? readFileSync(file, "utf8") : "";
const json = (file: string): any => existsSync(file) ? JSON.parse(read(file)) : undefined;
const filesOf = (folder: string, base = folder): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true })
  .flatMap(entry => entry.isDirectory() ? filesOf(join(folder, entry.name), base) : [relative(base, join(folder, entry.name))]).sort();

const folderRules = `\n## Folders\n\n### product/\n\n- keep: Product decisions about Harborline, launch coverage, repeated facts, and completed results.\n- drop: Work status and code investigation.\n`;
// An empty folder of ## Folders, as design/ in the trial context-health: its keep line is about something else, and its
// drop line is the drop line of product/. So only the facts make the two folders different.
const EMPTY_FOLDER = `\n### design/\n\n- keep: The colors, fonts, and screen layouts of the app.\n- drop: Work status and code investigation.\n`;
const ARCH_FOLDER = `\n### architecture/\n\n- keep: The technical system of Tides: the server, the tide data source, and the cache.\n- drop: Work status.\n`;
const writeAnswer = { operations: [{ op: "add", file: "product/decisions.md", text: ADDED }], coverage: { s1: { operations: [0], facts: [] } } };
const goodRules = [
  { match: "evidence-p12-l0", choice: "out-of-scope", confidence: 0.95 },
  { match: CHOSEN_TEXT, choice: "keep", probabilities: { keep: 0.9, drop: 0.1 } },
  { match: CHOSEN_TEXT, choice: "product/", probabilities: { "product/": 0.9 } },
  { choice: "drop", probabilities: { drop: 0.9 } },
  { choice: "product/", confidence: 0.95 },
  { choice: "adds-fact", confidence: 0.95 },
  { match: "\"path\":\"product/decisions.md\"", choice: "change", confidence: 0.95 },
  { choice: "update-existing", confidence: 0.95 },
  { choice: "unrelated", confidence: 0.95 },
];

function makeRun(name: string, options: { entrypoint?: string; mixedEntrypoint?: boolean; unrelated?: boolean; agentOnly?: boolean; rules?: unknown[]; provider?: "stub" | "jev"; capture?: string; noFacts?: boolean; write?: unknown; writes?: unknown[]; noFolders?: boolean; commands?: boolean; moreFolders?: string; turns?: { role: "user" | "assistant"; text: string }[] } = {}): Run {
  const root = join(ROOT, name), home = join(root, "home"), project = join(home, "code", NAME);
  const run: Run = { name, root, home, data: join(home, ".gcontext"), project, handbook: join(project, "handbook"), stub: join(root, "stub"),
    jevStub: join(root, "jev-stub.json"), jevKeys: join(root, "jev-keys.txt"), session: "", env: {} };
  for (const folder of [home, project, join(root, "tmp"), run.stub]) mkdirSync(folder, { recursive: true });
  cpSync(join(FIXTURE, "project"), project, { recursive: true });
  const real = realpathSync(project), sessions = join(home, ".claude", "projects", real.replace(/[^a-zA-Z0-9]/g, "-"));
  mkdirSync(sessions, { recursive: true });
  let text = read(join(FIXTURE, "session.jsonl")).replaceAll("{{project}}", JSON.stringify(real).slice(1, -1));
  if (options.entrypoint) text = text.split("\n").filter(Boolean).map(line => JSON.stringify({ ...JSON.parse(line), entrypoint: options.entrypoint })).join("\n") + "\n";
  // mixedEntrypoint: the first half of the lines comes from the terminal ("cli"), the rest from an SDK client ("sdk-cli").
  if (options.mixedEntrypoint) { const lines = text.split("\n").filter(Boolean); text = lines.map((line, at) => JSON.stringify({ ...JSON.parse(line), entrypoint: at < lines.length / 2 ? "cli" : "sdk-cli" })).join("\n") + "\n"; }
  if (options.unrelated) {
    const first = JSON.parse(text.split("\n")[0]!);
    const second = { ...first, type: "assistant", uuid: "10000002-4a1e-4c0b-9d2f-6b1e2a3c4d5e", parentUuid: first.uuid,
      timestamp: "2026-10-20T08:00:01.000Z", message: { id: "msg_unrelated", type: "message", role: "assistant", model: "stub", content: [{ type: "text", text: "The purple banana poem has three lines." }] } };
    first.message = { role: "user", content: "Write a short poem about a purple banana." };
    // agentOnly: the agent line only, with no user passage, so only the threshold can stop it.
    text = options.agentOnly ? `${JSON.stringify({ ...second, parentUuid: null })}\n` : `${JSON.stringify(first)}\n${JSON.stringify(second)}\n`;
  }
  // commands: the lines that Claude Code adds before a /clear: a caveat (isMeta), the command, its output, and an
  // interrupt line. None of them is a task or a candidate.
  if (options.commands) {
    const lines = text.split("\n").filter(Boolean), first = JSON.parse(lines[0]!);
    const added = [
      { isMeta: true, content: "<local-command-caveat>Caveat: The messages below were generated by the user while running local commands. DO NOT respond to these messages or otherwise consider them in your response unless the user explicitly asks you to.</local-command-caveat>" },
      { content: "<command-name>/clear</command-name>\n            <command-message>clear</command-message>\n            <command-args></command-args>" },
      { content: "<local-command-stdout></local-command-stdout>" },
      { content: "[Request interrupted by user]" },
    ].map((line, at) => ({ ...first, ...(line.isMeta && { isMeta: true }), uuid: `0000000${at}-cmd0-4c0b-9d2f-6b1e2a3c4d5e`, parentUuid: at ? `0000000${at - 1}-cmd0-4c0b-9d2f-6b1e2a3c4d5e` : null,
      timestamp: `2026-10-20T07:59:5${at}.000Z`, message: { role: "user", content: line.content } }));
    text = [...added.map(line => JSON.stringify(line)), JSON.stringify({ ...first, parentUuid: added.at(-1)!.uuid }), ...lines.slice(1)].join("\n") + "\n";
  }
  // turns: messages added at the end of the session, one line each.
  if (options.turns) {
    const lines = text.split("\n").filter(Boolean), last = JSON.parse(lines.at(-1)!);
    let parent = last.uuid as string;
    const added = options.turns.map((turn, at) => {
      const uuid = `20000${String(at).padStart(3, "0")}-4a1e-4c0b-9d2f-6b1e2a3c4d5e`;
      const line = { ...last, type: turn.role, uuid, parentUuid: parent, timestamp: `2026-10-20T09:00:${String(at).padStart(2, "0")}.000Z`,
        message: turn.role === "user" ? { role: "user", content: turn.text }
          : { id: `msg_turn_${at}`, type: "message", role: "assistant", model: "stub", content: [{ type: "text", text: turn.text }] } };
      parent = uuid;
      return JSON.stringify(line);
    });
    text = [...lines, ...added].join("\n") + "\n";
  }
  run.session = join(sessions, `${SESSION}.jsonl`);
  writeFileSync(run.session, text);
  cpSync(join(HERE, "stub"), run.stub, { recursive: true });
  writeFileSync(join(run.stub, "write.txt"), JSON.stringify(options.write ?? writeAnswer));
  // writes: one answer for each Write call in order (write-1.txt, write-2.txt), for a session that writes in two folders.
  for (const [at, answer] of (options.writes ?? []).entries()) writeFileSync(join(run.stub, `write-${at + 1}.txt`), JSON.stringify(answer));
  writeFileSync(join(run.stub, "write.tokens.json"), JSON.stringify({ input: 100, cache_write: 0, cache_read: 0, output: 20 }));
  writeFileSync(run.jevStub, JSON.stringify({ rules: options.rules ?? goodRules, keys: run.jevKeys }));
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|JEV_|TYPESAFE_|UV_|XDG_|FASTEMBED_|HF_|VIRTUAL_ENV$|HOME$|TMPDIR$|TZ$)/.test(key)) env[key] = value;
  Object.assign(env, { HOME: home, GCONTEXT_DATA_DIR: run.data, TMPDIR: join(root, "tmp"), TZ: "UTC", NO_COLOR: "1",
    UV_CACHE_DIR: join(CACHE, "uv"), UV_PYTHON_INSTALL_DIR: join(CACHE, "python"), FASTEMBED_CACHE_PATH: join(CACHE, "fastembed"), HF_HUB_DISABLE_TELEMETRY: "1",
    GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: run.stub, GCONTEXT_STUB_KEYS: join(root, "model-keys.txt"), GCONTEXT_JEV_PROVIDER: options.provider ?? "stub",
    ...((options.provider ?? "stub") === "stub" && { GCONTEXT_JEV_STUB: run.jevStub, JEV_API_KEY: "shortlist-test-key" }) });
  run.env = env;
  // The fixed answers use the keep lines of templates/rules.md, and this proof accepts by hand: "review".
  command(run, "init", ["init", "--since", "2026-10-20", "--rules", join(REPO, "templates", "rules.md")]);
  cpSync(join(FIXTURE, "handbook-seeded"), run.handbook, { recursive: true, force: true });
  const settings = join(run.data, NAME, "settings.json");
  // noFacts: a new handbook with only its root guide, as at the start of a real handbook. Its folders hold no facts.
  if (options.noFacts) { run.handbook = join(root, "new-handbook"); mkdirSync(run.handbook, { recursive: true }); writeFileSync(join(run.handbook, "index.md"), "# Tides handbook\n\n- product/: what Tides is for, and the product decisions.\n"); }
  writeFileSync(settings, JSON.stringify({ ...json(settings), review: true, capture: options.capture ?? "shortlist", ...(options.noFacts && { handbook: run.handbook }) }, null, 2));
  const rules = String(json(settings)!.rules);
  // noFolders: a handbook whose rules.md has no ## Folders.
  if (!options.noFolders) writeFileSync(rules, read(rules) + folderRules + (options.moreFolders ?? ""));
  const built = command(run, "build", ["build", NAME]);
  if (built.code !== 0) throw new Error(`build failed: ${built.stdout}${built.stderr}`);
  return run;
}

function command(run: Run, title: string, words: string[]): Step {
  const result = spawnSync(process.execPath, [join(REPO, "bin", "gcontext.js"), ...words], { cwd: run.project, env: run.env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60_000 });
  const made = { run: run.name, title, command: `gcontext ${words.join(" ")}`, code: result.status, stdout: result.stdout ?? "", stderr: `${result.stderr ?? ""}${result.error ? `\n${result.error.message}` : ""}` };
  steps.push(made);
  process.stdout.write(`${run.name}: ${title}: exit ${made.code}\n`);
  return made;
}
const captureFolder = (step: Step) => /^Capture folder: (.+)$/m.exec(step.stdout)?.[1] ?? "";

// Automated stop.
{
  const run = makeRun("automated", { entrypoint: "sdk-cli" }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  check("an automated session stops with no Jev or Claude call", capture.code === 0 && json(join(dir, "shortlist", "stop.json"))?.reason === "automated run"
    && !existsSync(run.jevKeys) && !read(join(run.root, "model-keys.txt")).includes("write") && json(join(dir, "addition", "status.json"))?.stopReason === "automated run", capture.stdout + capture.stderr);
}

// A session that a person continued through an SDK client is not automated.
{
  const run = makeRun("mixed-entrypoint", { mixedEntrypoint: true }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  check("a session with cli and sdk-cli lines is not stopped as automated", capture.code === 0 && !!dir && json(join(dir, "shortlist", "stop.json"))?.reason !== "automated run" && existsSync(run.jevKeys)
    && json(join(dir, "addition", "status.json"))?.stopReason !== "automated run", capture.stdout + capture.stderr);
}

// The guards of an unrelated session: Jev pass 1 for its user message, the score threshold for agent text only.
const dropAll = [{ choice: "drop", probabilities: { drop: 0.95 } }];
const jevCalls = (run: Run) => read(run.jevKeys).trim().split("\n").filter(Boolean).length;
const claudeWrote = (run: Run) => read(join(run.root, "model-keys.txt")).includes("write");
{
  const run = makeRun("unrelated-pass-one", { unrelated: true, rules: dropAll }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  check("an unrelated session stops at Jev pass 1 (Jev kept nothing), with 1 Jev call and no Claude call", capture.code === 0
    && json(join(dir, "shortlist", "stop.json"))?.reason === "Jev kept nothing" && jevCalls(run) === 1 && !claudeWrote(run), `${capture.stdout}${capture.stderr}`.slice(0, 400));
  const agent = makeRun("threshold-agent-only", { unrelated: true, agentOnly: true }), stopped = command(agent, "capture", ["capture", NAME, SESSION]), agentDir = captureFolder(stopped);
  check("an unrelated session of agent text only stops under the threshold before Jev", stopped.code === 0
    && json(join(agentDir, "shortlist", "stop.json"))?.reason === "nothing scored over the threshold" && !existsSync(agent.jevKeys), `${stopped.stdout}${stopped.stderr}${read(join(agentDir, "shortlist", "scores.json"))}`.slice(0, 400));
}

// A handbook with no facts: the score leaves out the topic and read signals.
{
  const run = makeRun("no-facts", { noFacts: true }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  check("a handbook with no facts passes a good session to Jev", capture.code === 0 && json(join(dir, "shortlist", "stop.json"))?.reason !== "nothing scored over the threshold" && existsSync(run.jevKeys), read(join(dir, "shortlist", "scores.json")).slice(0, 300));
  const other = makeRun("no-facts-unrelated", { noFacts: true, unrelated: true, rules: dropAll }), stopped = command(other, "capture", ["capture", NAME, SESSION]), otherDir = captureFolder(stopped);
  // Place offers the folder of ## Folders that does not exist yet, with its keep line, and Accept writes the new file.
  const newFileRules = [{ match: "Do the selected facts require a new file", choice: "d0", confidence: 0.95 }, { choice: "add-information", confidence: 0.95 }, ...goodRules];
  const newFile = { operations: [{ op: "new_file", file: "product/decisions.md", text: `# Product decisions\n\n${ADDED}` }], coverage: { s1: { operations: [0], facts: [] } } };
  const fresh = makeRun("no-facts-new-folder", { noFacts: true, rules: newFileRules, write: newFile }), made = command(fresh, "capture", ["capture", NAME, SESSION]), madeDir = captureFolder(made);
  const madeStatus = json(join(madeDir, "addition", "status.json")) ?? {};
  const placeCall = filesOf(join(madeDir, "addition", "jev-calls")).find(file => file.includes("place"));
  const placeState = placeCall ? json(join(madeDir, "addition", "jev-calls", placeCall))?.request?.state : undefined;
  const accepted = madeDir ? command(fresh, "accept", ["accept", NAME, madeDir]) : undefined;
  check("a new handbook places a good session in a new folder of Folders, and Accept writes it", made.code === 0 && madeStatus.status === "proposed"
    && placeState?.folders?.[0]?.path === "product" && String(placeState?.folders?.[0]?.description ?? "").includes("Product decisions about Harborline")
    && (madeStatus.changed ?? []).includes("product/decisions.md") && accepted?.code === 0 && read(join(fresh.handbook, "product", "decisions.md")).includes(ADDED.slice(2)),
    `${made.stdout}${made.stderr}${accepted ? `\n${accepted.stdout}${accepted.stderr}` : ""}`.slice(0, 800));
  check("a handbook with no facts stops an unrelated session at Jev pass 1 (Jev kept nothing), with 1 Jev call and no Claude call", stopped.code === 0
    && json(join(otherDir, "shortlist", "stop.json"))?.reason === "Jev kept nothing" && jevCalls(other) === 1 && !claudeWrote(other), `${stopped.stdout}${stopped.stderr}`.slice(0, 400));
}

// Place for a folder that exists: its description starts with its keep line of ## Folders.
{
  const placeRules = [{ match: "Do the selected facts require a new file", choice: "d0", confidence: 0.95 }, { choice: "add-information", confidence: 0.95 }, { choice: "allow", confidence: 0.95 }, ...goodRules];
  const run = makeRun("existing-folder-place", { rules: placeRules }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const placeCall = filesOf(join(dir, "addition", "jev-calls")).find(file => file.includes("place"));
  const folder = placeCall ? json(join(dir, "addition", "jev-calls", placeCall))?.request?.state?.folders?.[0] : undefined;
  check("Place describes a folder that exists by its keep line of Folders first", folder?.path === "product" && !folder?.new
    && String(folder?.description ?? "").startsWith("Product decisions about Harborline"), JSON.stringify(folder ?? capture.stdout + capture.stderr).slice(0, 500));
}

// Command texts: no candidate, and pass 1 gets the task of pass 2.
{
  const run = makeRun("command-texts", { commands: true }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const passages: { text: string }[] = json(join(dir, "shortlist", "passages.json")) ?? [];
  const commandText = passages.filter(item => /<command-name>|<local-command-|\[Request interrupted by user/.test(item.text));
  // The Write stub does not fit this run (the evidence IDs move), so the capture may fail after Jev. The checks read the records.
  check("command texts and interrupt lines are not candidates of the shortlist", passages.length > 0 && !commandText.length, JSON.stringify(commandText).slice(0, 300));
  const firstTask = json(join(dir, "shortlist", "pass-1.json"))?.lasting?.request?.state?.task, secondTask = json(join(dir, "shortlist", "answers.json"))?.pass2?.folders?.[0]?.requests?.[0]?.state?.task;
  check("pass 1 gets the task of pass 2, not a command text", typeof firstTask === "string" && firstTask === secondTask && firstTask.startsWith("Sailors in Europe"), JSON.stringify({ firstTask, secondTask }).slice(0, 300));
}

// A folder with facts and an empty folder, and the session read nothing of the handbook. The passages are about the
// product decisions, so product/ (with facts) must not lose to the empty folder only because of a scale.
{
  const run = makeRun("facts-versus-empty", { moreFolders: EMPTY_FOLDER }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const candidates = json(join(dir, "shortlist", "candidates.json")) ?? {}, scores = new Map<string, number>((candidates.folderScores ?? []).map((row: { folder: string; score: number }) => [row.folder, row.score]));
  check("with no handbook read, a folder with facts is not beaten by an empty folder only because of the scale", capture.code === 0 && candidates.topFolder === "product/"
    && scores.has("design/") && scores.get("product/")! > scores.get("design/")!, JSON.stringify(candidates.folderScores ?? capture.stdout + capture.stderr).slice(0, 300));
}

// The confirm signal: strict for agent passages, always 1 for user passages, and no bare user message as a candidate.
{
  const paused = "The tide chart keeps the Harborline answer of each harbor for six hours, so a page load makes no new request.";
  const accepted = "I can add a harbor search box above the tide chart, so a sailor finds Brest by its name.";
  const decision = "We do not want to make something production ready: the cache in memory is enough for the first launch in Europe.";
  const run = makeRun("confirm-signal", { turns: [
    { role: "assistant", text: paused }, { role: "user", text: "ok, wait, why six hours and not one hour?" },
    { role: "assistant", text: accepted }, { role: "user", text: "yes, proceed with the harbor search box." },
    { role: "assistant", text: "The harbor search box is added above the tide chart." }, { role: "user", text: "go" },
    { role: "assistant", text: "I will also add the harbor names of Spain to the search box." }, { role: "user", text: "ok" },
    { role: "assistant", text: "The harbor names of Spain are in the search box now." }, { role: "user", text: decision },
    { role: "assistant", text: "Understood. The cache stays in memory for the first launch." },
  ] });
  const capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  // The Write stub does not fit this run, so the capture may fail after Jev. The checks read the records.
  const scores: { passage: { text: string }; signals: { confirm: number } }[] = json(join(dir, "shortlist", "scores.json")) ?? [];
  const confirmOf = (text: string) => [...new Set(scores.filter(row => row.passage.text === text).map(row => row.signals.confirm))];
  check("an agent passage before \"ok, wait, why ...?\" gets confirm 0, before \"yes, proceed\" gets 1",
    JSON.stringify(confirmOf(paused)) === "[0]" && JSON.stringify(confirmOf(accepted)) === "[1]", JSON.stringify({ paused: confirmOf(paused), accepted: confirmOf(accepted) }));
  const candidates: { passage: { text: string }; signals: { confirm: number } }[] = json(join(dir, "shortlist", "candidates.json"))?.passages ?? [];
  const chosen = candidates.find(row => row.passage.text === decision);
  check("a user decision with no confirm word after it is a candidate with confirm 1", chosen?.signals.confirm === 1, JSON.stringify(chosen ?? candidates.map(row => row.passage.text.slice(0, 40))).slice(0, 400));
  const passages: { text: string }[] = json(join(dir, "shortlist", "passages.json")) ?? [];
  const bare = candidates.filter(row => ["go", "ok"].includes(row.passage.text.trim()));
  check("a bare \"go\" or \"ok\" user message is a passage but not a candidate", ["go", "ok"].every(word => passages.some(item => item.text.trim() === word)) && !bare.length,
    JSON.stringify(bare).slice(0, 300));
}

// A correction outside the chosen folder: the session goes to architecture/, and Compare marks product/overview.md
// "change", because the session makes its NOAA fact out of date. The proposal changes it, and Accept writes it.
{
  const oldSpan = "Tides covers the harbors of the United States only, because its tide data comes from NOAA stations.";
  const newText = "Tides covers the harbors of Europe and of the United States, because its tide data comes from Harborline.";
  const rules = [
    { match: "evidence-p12-l0", choice: "out-of-scope", confidence: 0.95 },
    { match: CHOSEN_TEXT, choice: "keep", probabilities: { keep: 0.9, drop: 0.1 } },
    { match: CHOSEN_TEXT, choice: "architecture/", probabilities: { "architecture/": 0.9 } },
    { choice: "drop", probabilities: { drop: 0.9 } },
    { choice: "architecture/", confidence: 0.95 },
    { choice: "adds-fact", confidence: 0.95 },
    { match: "\"path\":\"product/overview.md\"", choice: "change", confidence: 0.95 },
    { choice: "update-existing", confidence: 0.95 },
    { choice: "unrelated", confidence: 0.95 },
  ];
  const write = { operations: [{ op: "update", file: "product/overview.md", span: oldSpan, new_text: newText }], coverage: { s1: { operations: [0], facts: [] } } };
  const run = makeRun("outside-correction", { moreFolders: ARCH_FOLDER, rules, write }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const status = json(join(dir, "addition", "status.json")) ?? {}, selection = json(join(dir, "select.json")) ?? {};
  const accepted = status.status === "proposed" ? command(run, "accept", ["accept", NAME, dir]) : undefined;
  check("a Compare correction outside the chosen folder is proposed, and Accept writes it", capture.code === 0 && selection.chosenFolder === "architecture/"
    && (status.changed ?? []).includes("product/overview.md") && accepted?.code === 0 && read(join(run.handbook, "product", "overview.md")).includes(newText) && !read(join(run.handbook, "product", "overview.md")).includes(oldSpan),
    `${capture.stdout}${capture.stderr}${accepted ? `\n${accepted.stdout}${accepted.stderr}` : ""}`.slice(0, 800));
}

// The per-folder shortlist: a session with a product decision and an architecture decision, and a third folder
// (design/) that no passage fits. Pass 1 asks for the folder of each passage, and each folder runs on its own.
{
  const archText = "We keep the Harborline answer of each harbor in memory on the server for six hours, so a page load makes no new request to Harborline.";
  const archAdded = "- The server keeps the Harborline answer of each harbor in memory for six hours.";
  const turns = [{ role: "user" as const, text: archText }];
  const folders = ARCH_FOLDER + EMPTY_FOLDER;
  const rules = [
    { match: "evidence-p12-l0", choice: "out-of-scope", confidence: 0.95 },
    { match: CHOSEN_TEXT, choice: "keep", probabilities: { keep: 0.9 } },
    { match: archText, choice: "keep", probabilities: { keep: 0.9 } },
    { match: CHOSEN_TEXT, choice: "product/", probabilities: { "product/": 0.9 } },
    { match: archText, choice: "architecture/", probabilities: { "architecture/": 0.9 } },
    { choice: "drop", probabilities: { drop: 0.9 } },
    { choice: "product/", confidence: 0.95 },
    { choice: "architecture/", confidence: 0.95 },
    { choice: "adds-fact", confidence: 0.95 },
    { match: "\"path\":\"product/decisions.md\"", choice: "change", confidence: 0.95 },
    { match: "\"path\":\"architecture/system.md\"", choice: "change", confidence: 0.95 },
    { choice: "update-existing", confidence: 0.95 },
    { choice: "unrelated", confidence: 0.95 },
  ];
  const archWrite = { operations: [{ op: "add", file: "architecture/system.md", text: archAdded }], coverage: { s1: { operations: [0], facts: [] } } };
  const run = makeRun("two-folders", { moreFolders: folders, turns, rules, writes: [writeAnswer, archWrite] }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const status = json(join(dir, "addition", "status.json")) ?? {}, selection = json(join(dir, "select.json")) ?? {};
  const after = (path: string) => read(join(dir, "addition", "after", path));
  const writeRequest = (run: string) => read(join(dir, "addition", "folders", run, "groups", "01", "write-request.md"));
  const writes = read(join(run.root, "model-keys.txt")).split("\n").filter(line => line.includes("\twrite")).length;
  check("a session with passages for two folders writes into both folders, one run for each folder", capture.code === 0 && status.status === "proposed"
    && JSON.stringify((selection.folders ?? []).map((item: { chosenFolder: string }) => item.chosenFolder)) === JSON.stringify(["product/", "architecture/"]) && selection.chosenFolder === undefined
    && (status.changed ?? []).includes("product/decisions.md") && (status.changed ?? []).includes("architecture/system.md")
    && after("product/decisions.md").includes(ADDED.slice(2)) && after("architecture/system.md").includes(archAdded.slice(2)) && writes === 2
    && writeRequest("01-product").includes(CHOSEN_TEXT) && !writeRequest("01-product").includes(archText) && writeRequest("02-architecture").includes(archText) && !writeRequest("02-architecture").includes(CHOSEN_TEXT),
    `${capture.stdout}${capture.stderr}${JSON.stringify({ changed: status.changed, folders: selection.folders?.map((item: { chosenFolder: string }) => item.chosenFolder), writes })}`.slice(0, 900));
  const first = json(join(dir, "shortlist", "pass-1.json")) ?? {}, options = ["product/", "architecture/", "design/", "none"];
  const lastingQuestions: { id: string; question: string; options: string[] }[] = first.lasting?.request?.questions ?? [], folderQuestions: { id: string; question: string; options: string[] }[] = first.folder?.request?.questions ?? [];
  const idOf = (text: string) => lastingQuestions.find(question => question.question.includes(text))?.id;
  const choiceOf = (text: string) => (first.choices ?? []).find((row: { id: string }) => row.id === idOf(text));
  check("question A asks keep or drop for every candidate, against the general rules and every folder rule together", lastingQuestions.length > 2
    && lastingQuestions.every(question => JSON.stringify(question.options) === JSON.stringify(["keep", "drop"]))
    && JSON.stringify((first.lasting.request.state?.folders ?? []).map((item: { folder: string }) => item.folder)) === JSON.stringify(options.slice(0, 3)) && String(first.lasting.request.state.folders[1]?.keep ?? "").includes("technical system")
    && "keep" in (first.lasting.request.state?.rules ?? {}) && first.lasting.request.state.folder === undefined,
    JSON.stringify({ options: lastingQuestions[0]?.options, state: first.lasting?.request?.state?.folders }).slice(0, 600));
  check("question B asks the folder (each folder of Folders, or none) only for the passages that question A kept", folderQuestions.length === 2
    && JSON.stringify(folderQuestions.map(question => question.id).sort()) === JSON.stringify([idOf(CHOSEN_TEXT), idOf(archText)].sort())
    && folderQuestions.every(question => JSON.stringify(question.options) === JSON.stringify(options))
    && choiceOf(CHOSEN_TEXT)?.folder === "product/" && choiceOf(CHOSEN_TEXT)?.kept === true && choiceOf(archText)?.folder === "architecture/" && choiceOf(archText)?.kept === true,
    JSON.stringify({ asked: folderQuestions.map(question => question.id), choices: first.choices }).slice(0, 600));
  const second = json(join(dir, "shortlist", "answers.json"))?.pass2?.folders ?? [];
  const calls = filesOf(join(dir, "jev-calls")).map(file => json(join(dir, "jev-calls", file))?.phase ?? file);
  check("pass 2 runs once for each folder with kept passages, and the folder with nothing kept gets no call", JSON.stringify(second.map((item: { folder: string }) => item.folder)) === JSON.stringify(["product/", "architecture/"])
    && second.every((item: { folder: string; requests: { questions: { options: string[] }[] }[] }) => JSON.stringify(item.requests[0]?.questions[0]?.options) === JSON.stringify([item.folder, "none"]))
    && existsSync(join(dir, "addition", "folders", "01-product")) && existsSync(join(dir, "addition", "folders", "02-architecture")) && !calls.some(name => String(name).includes("design")),
    JSON.stringify({ second: second.map((item: { folder: string }) => item.folder), calls }).slice(0, 600));
  // A user answer goes with the agent message before it: in questions A and B, and in the passage of Compare and Write.
  const archQuestion = lastingQuestions.find(question => question.question.includes(archText))?.question ?? "";
  const archPassage = (selection.folders ?? []).flatMap((item: { kept: { text: string; before?: string }[] }) => item.kept).find((passage: { text: string }) => passage.text.includes(archText));
  const archKept = archPassage?.before ?? "";
  const lastAgent = (json(join(dir, "shortlist", "passages.json")) ?? []).filter((passage: { role: string; order: number }) => passage.role === "agent").at(-1)?.text ?? "";
  check("a user answer carries the agent message before it, in questions A and B and in the passage for Compare and Write", !!lastAgent
    && archQuestion.includes("The agent message before this passage") && archQuestion.includes(lastAgent.slice(0, 60))
    && (folderQuestions.find(question => question.question.includes(archText))?.question ?? "").includes(lastAgent.slice(0, 60))
    && archPassage?.text === archText && archKept.includes(lastAgent.slice(0, 60)) && writeRequest("02-architecture").includes(`"before":`),
    JSON.stringify({ archQuestion: archQuestion.slice(0, 300), archKept: archKept.slice(0, 200) }));
  // A later-evidence item goes only to the folder that question B gives it.
  const evidence = json(join(dir, "shortlist", "items.json"))?.evidence;
  const runItems: { folder: string; items: { id: string; fromEvidence?: boolean }[] }[] = json(join(dir, "shortlist", "items.json"))?.folders ?? [];
  const misplaced = runItems.flatMap(run => run.items.filter(item => item.fromEvidence && evidence?.routed?.[item.id] !== run.folder).map(item => `${run.folder} ${item.id}`));
  check("question B also gives each later-evidence item its folder, and the item joins only that folder run", !!evidence && Object.keys(evidence.routed ?? {}).length > 0
    && (evidence.request?.questions ?? []).every((question: { options: string[] }) => JSON.stringify(question.options) === JSON.stringify(options)) && !misplaced.length
    && runItems.some(run => run.items.some(item => item.fromEvidence)), JSON.stringify({ routed: evidence?.routed, misplaced }).slice(0, 400));
  const empty = makeRun("two-folders-nothing", { moreFolders: folders, turns, rules: dropAll }), stopped = command(empty, "capture", ["capture", NAME, SESSION]), emptyDir = captureFolder(stopped);
  const emptyFirst = json(join(emptyDir, "shortlist", "pass-1.json")) ?? {};
  check("a session where question A keeps nothing stops with no question B, 1 Jev call, and no Claude call", stopped.code === 0
    && json(join(emptyDir, "shortlist", "stop.json"))?.reason === "Jev kept nothing" && jevCalls(empty) === 1 && !claudeWrote(empty)
    && (emptyFirst.lasting?.request?.questions ?? []).length > 0 && emptyFirst.folder === null
    && emptyFirst.choices.every((row: { folder: string | null; kept: boolean }) => row.folder === null && !row.kept), `${stopped.stdout}${stopped.stderr}${JSON.stringify(emptyFirst.choices ?? null)}`.slice(0, 500));
  // Question A keeps both passages, but question B has no clear folder: none for one, a top folder under 0.5 for the other.
  const unclear = [
    { match: CHOSEN_TEXT, choice: "keep", probabilities: { keep: 0.9 } }, { match: archText, choice: "keep", probabilities: { keep: 0.9 } },
    { match: CHOSEN_TEXT, choice: "none", probabilities: { none: 0.6 } }, { match: archText, choice: "architecture/", probabilities: { "architecture/": 0.4, "product/": 0.3, "design/": 0.2 } },
    { choice: "drop", probabilities: { drop: 0.9 } },
  ];
  const low = makeRun("two-folders-unclear", { moreFolders: folders, turns, rules: unclear }), lowCapture = command(low, "capture", ["capture", NAME, SESSION]), lowDir = captureFolder(lowCapture);
  const lowFirst = json(join(lowDir, "shortlist", "pass-1.json")) ?? {};
  check("a passage whose question B answer is none, or a top folder under 0.5, is dropped before pass 2", lowCapture.code === 0
    && json(join(lowDir, "shortlist", "stop.json"))?.reason === "Jev kept nothing" && jevCalls(low) === 2 && !claudeWrote(low)
    && (lowFirst.choices ?? []).some((row: { reason: string | null }) => row.reason === "question B: none") && (lowFirst.choices ?? []).some((row: { reason: string | null }) => row.reason === "question B: top folder under 0.5"),
    `${lowCapture.stdout}${lowCapture.stderr}${JSON.stringify(lowFirst.choices ?? null)}`.slice(0, 500));
}

// A handbook with no ## Folders keeps the one-folder pass 1: keep or drop for the best folder of the free score.
{
  const run = makeRun("no-folders", { noFolders: true }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const status = json(join(dir, "addition", "status.json")) ?? {}, selection = json(join(dir, "select.json")) ?? {}, first = json(join(dir, "shortlist", "pass-1.json")) ?? {};
  check("a handbook with no Folders keeps the one-folder pass 1 and writes in its folder", capture.code === 0 && status.status === "proposed"
    && (first.request?.questions ?? []).length > 0 && first.request.questions.every((question: { options: string[] }) => JSON.stringify(question.options) === JSON.stringify(["keep", "drop"]))
    && first.request.state?.folder === "product/" && first.choices === undefined && selection.chosenFolder === "product/" && selection.folders === undefined
    && !existsSync(join(dir, "addition", "folders")) && (status.changed ?? []).includes("product/decisions.md"),
    `${capture.stdout}${capture.stderr}${JSON.stringify({ state: first.request?.state, chosen: selection.chosenFolder })}`.slice(0, 600));
}

// A capture whose extraction is done but whose proposal fails (Write makes a new file that exists, as fd39c1ab in trial
// run 6) does not take the session: a second capture of the same session runs.
{
  const failing = { operations: [{ op: "new_file", file: "product/decisions.md", text: `# Product decisions\n\n${ADDED}` }], coverage: { s1: { operations: [0], facts: [] } } };
  const run = makeRun("failed-proposal", { writes: [failing] }), first = command(run, "capture", ["capture", NAME, SESSION]), firstDir = captureFolder(first);
  const firstStatus = json(join(firstDir, "addition", "status.json")) ?? {};
  const second = command(run, "capture again", ["capture", NAME, SESSION]), secondDir = captureFolder(second);
  check("a capture whose proposal failed does not take the session: a second capture runs and makes a proposal", first.code === 1 && firstStatus.status === "failed"
    && first.stdout.includes("it stays new") && !`${second.stdout}${second.stderr}`.includes("captured already") && second.code === 0 && !!secondDir && secondDir !== firstDir
    && json(join(secondDir, "addition", "status.json"))?.status === "proposed", `${first.stdout.slice(-300)}\n---\n${second.stdout}${second.stderr}`.slice(0, 900));
}

// A Write answer that starts its line with a rule ID of rules.md (trial run 6: "- product-decision: The score is
// informative.") gives a proposal with no rule ID, and the Write prompt forbids it.
{
  const labelled = { operations: [{ op: "add", file: "product/decisions.md", text: "- product-decision: Tides uses Harborline for US and European harbors, and launches in Europe first." }], coverage: { s1: { operations: [0], facts: [] } } };
  const run = makeRun("rule-ids", { write: labelled }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const after = read(join(dir, "addition", "after", "product", "decisions.md")), request = filesOf(join(dir, "addition")).filter(file => file.endsWith("write-request.md")).map(file => read(join(dir, "addition", file))).join("\n");
  check("a rule ID at the start of a written line is removed, and the Write prompt forbids rule IDs", capture.code === 0 && json(join(dir, "addition", "status.json"))?.status === "proposed"
    && after.includes(ADDED) && !after.includes("product-decision:") && request.includes("Never write a rule ID in the text"), `${capture.stdout}${capture.stderr}`.slice(0, 600));
}

// A Write answer may change one heading line (trial run 6: "## Future plan (not built)" stayed over built parts), but
// only into one heading line.
{
  const heading = { operations: [{ op: "update", file: "product/decisions.md", span: "# Product decisions", new_text: "# Product decisions of Tides" }, { op: "add", file: "product/decisions.md", text: ADDED }], coverage: { s1: { operations: [0, 1], facts: [] } } };
  const run = makeRun("heading-update", { write: heading }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const after = read(join(dir, "addition", "after", "product", "decisions.md"));
  const bad = { operations: [{ op: "update", file: "product/decisions.md", span: "# Product decisions", new_text: "# Product decisions\n\n- An extra line." }, { op: "add", file: "product/decisions.md", text: ADDED }], coverage: { s1: { operations: [0, 1], facts: [] } } };
  const refused = makeRun("heading-update-bad", { write: bad }), refusedCapture = command(refused, "capture", ["capture", NAME, SESSION]), refusedDir = captureFolder(refusedCapture);
  check("a Write update may change one heading line into one heading line, and nothing more", capture.code === 0 && after.startsWith("# Product decisions of Tides\n") && after.includes(ADDED)
    && refusedCapture.code === 1 && String(json(join(refusedDir, "addition", "status.json"))?.error ?? "").includes("one heading line"), `${capture.stdout}${capture.stderr}\n---\n${refusedCapture.stdout}`.slice(0, 700));
}

// Pass 1 keeps nothing.
{
  const run = makeRun("pass-one-empty", { rules: [{ choice: "drop", probabilities: { drop: 0.95 } }] }), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  check("pass 1 can keep nothing and stop before Claude", capture.code === 0 && json(join(dir, "shortlist", "stop.json"))?.reason === "Jev kept nothing"
    && read(run.jevKeys).trim().split("\n").filter(Boolean).length === 1 && !read(join(run.root, "model-keys.txt")).includes("write"), capture.stdout + capture.stderr);
}

// Good capture and folder constraint.
{
  const run = makeRun("good"), capture = command(run, "capture", ["capture", NAME, SESSION]), dir = captureFolder(capture);
  const status = json(join(dir, "addition", "status.json")) ?? {}, selection = json(join(dir, "select.json")) ?? {};
  check("a good session makes a proposal in the chosen folder", capture.code === 0 && status.status === "proposed" && selection.chosenFolder === "product/"
    && status.changed.length > 0 && status.changed.every((path: string) => path.startsWith("product/")) && read(join(dir, "addition", "after", "product", "decisions.md")).includes(ADDED.slice(2)), `${capture.stdout}${capture.stderr}`.slice(0, 500));
  check("the shortlist folder keeps the required records", ["passages.json", "scores.json", "candidates.json", "items.json", "answers.json", "selection.json"].every(file => existsSync(join(dir, "shortlist", file))));
}

// Repeat fallback and from-evidence construction use the production context code.
{
  const repeats = keepRepeatGroups([
    { text: "The launch uses the same Harborline source for Europe and US harbors.", answer: "repeat", selected: false },
    { text: "The launch uses the same Harborline source for Europe and US harbors.", answer: "repeat", selected: false },
  ]);
  check("the repeat rule keeps the last item when no repeat adds a fact", repeats.size === 1 && repeats.has(1), [...repeats].join(","));
  const source: Source = { id: "evidence", excluded: [], paragraphs: [
    { index: 0, kind: "user", text: "Add the Harborline cache setting.", origin: "s#1.message.content", at: "2026-01-01T00:00:00Z" },
    { index: 1, kind: "agent", text: "I can add a six hour Harborline cache.", origin: "s#2.message.content", at: "2026-01-01T00:00:01Z" },
    { index: 2, kind: "user", text: "Go, add the Harborline cache.", origin: "s#3.message.content", at: "2026-01-01T00:00:02Z" },
    { index: 3, kind: "agent", text: "I added the Harborline cache for six hours and checked it.", origin: "s#4.message.content", at: "2026-01-01T00:00:03Z" },
  ] };
  const initial: Passage = { id: "p0", text: source.paragraphs[1]!.text, role: "agent", order: 0, index: 1, origin: source.paragraphs[1]!.origin, at: source.paragraphs[1]!.at };
  const context = buildContext(source, [initial], [initial], false, new Map([["p0", 0.8]]));
  check("a later agent result becomes a from-evidence item", context.items.some(item => item.fromEvidence && item.text.includes("added the Harborline cache")), JSON.stringify(context.items));
}

// Folder parser, two-call ignore, malformed rule, and missing key fallback.
{
  const valid = `Purpose: Test.\n\n## Keep\n- fact: Facts.\n${folderRules}`;
  check("folder rules parse", parseRules(valid).folders[0]?.folder === "product/" && !!parseRules(valid).folders[0]?.keep?.includes("Product decisions"));
  let message = "";
  try { parseRules(valid.replace("- drop: Work status and code investigation.", "bad folder line")); } catch (error) { message = error instanceof Error ? error.message : String(error); }
  check("a bad line in Folders is refused with a clear message", message.includes("is not valid in ## Folders") && message.includes("- keep: <text>"), message);
  const two = makeRun("two-calls", { capture: "two-calls" }), twoCapture = command(two, "capture", ["capture", NAME, SESSION]), twoDir = captureFolder(twoCapture);
  const extract = filesOf(join(twoDir, "calls")).map(file => read(join(twoDir, "calls", file))).join("\n");
  check("a two-call capture ignores Folders", twoCapture.code === 0 && json(join(twoDir, "capture-mode.json"))?.mode === "two-calls" && !extract.includes("## Folders"), twoCapture.stdout + twoCapture.stderr);
  const noKey = makeRun("no-key", { provider: "jev" }), noKeyCapture = command(noKey, "capture", ["capture", NAME, SESSION]), noKeyDir = captureFolder(noKeyCapture);
  const note = json(join(noKeyDir, "capture-mode.json"))?.note ?? "";
  check("no Jev key falls back to two calls with a note", noKeyCapture.code === 0 && json(join(noKeyDir, "capture-mode.json"))?.mode === "two-calls" && note.includes("Jev key is missing") && noKeyCapture.stdout.includes("Jev key is missing"), noKeyCapture.stdout + noKeyCapture.stderr);
}

const failed = checks.filter(item => !item.ok);
const fence = (text: string) => `\`\`\`\n${text.replaceAll(ROOT, "<run>").trimEnd()}\n\`\`\``;
const artifact = ["# The shortlist capture proof", "", `Run: ${new Date().toISOString()}. ${checks.length - failed.length} of ${checks.length} checks pass. The model runner and Jev provider were stubs. No network call ran.`, "", "## Checks", "",
  ...checks.map(item => `- ${item.ok ? "pass" : "FAIL"}: ${item.name}${item.detail && !item.ok ? ` (${item.detail})` : ""}`), "", "## Commands", "",
  ...steps.filter(step => !["init", "build"].includes(step.title)).flatMap(step => [`### ${step.run}: ${step.command} (exit ${step.code})`, "", fence(`${step.stdout}${step.stderr ? `\n${step.stderr}` : ""}`), ""]),
].join("\n");
mkdirSync(dirname(ARTIFACT), { recursive: true });
writeFileSync(ARTIFACT, `${artifact.replaceAll(ROOT, "<run>")}\n`);
process.stdout.write(`${checks.length - failed.length} of ${checks.length} checks pass. Artifact: ${relative(REPO, ARTIFACT)}. Run folder: ${ROOT}\n`);
await exitTempRun(failed.length ? 1 : 0);
