// The proof of the steps capture: the capture of the Tides
// session of the quickstart, through the real gcontext command (node bin/gcontext.js capture and accept), which calls
// captureSession and acceptCapture of src/gateway/capture-flow.ts, the same functions as the Capture and Accept
// buttons of the viewer.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. A kept passage does not reach the proposal, or Accept does not write it into the handbook.
//  2. A low-confidence answer is kept, or it disappears in silence: it must be pending, with its text and why, in
//     units.json, in operations.json, and in the output of the command.
//  3. A Write answer with a wrong coverage key is saved as a proposal: the proposal must fail with the reason, and no
//     file of the handbook changes.
//  4. "capture": "two-calls" of settings.json is ignored (since 2026-11-18 the default; the other cases set "steps"): the old path must run (extract and group calls), with no Jev call.
//  5. A missing Jev key fails the capture: it must use the two-call capture and say so.
//  6. Claude and Jev tokens are mixed: measures.md and the command output must show them on separate lines.
//  7. The Jev key is saved or printed: a canary key must appear in no file of the run and in no output.
//  8. The proof makes a paid call: the model runner is the stub (src/models/stub.ts) and the Jev provider is the stub
//     (src/models/jev.ts). JEV_API_KEY, TYPESAFE_API_KEY, and ANTHROPIC_API_KEY are removed from every environment.
//  9. A session with more than 32 passages sends one Jev request of more than 32 questions: Select must split it.
// 10. Place is never reached: a Compare answer add-information must ask Place, and its allow must reach Write.
//
//   npm run e2e:steps-capture   writes tests/e2e/artifacts/steps-capture.md. Exit 0 only when every check passes.
import "./on-path.js";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = realpathSync(join(HERE, "..", ".."));
const FIXTURE = join(HERE, "fixture");
const ARTIFACT = join(HERE, "artifacts", "steps-capture.md");
const CACHE = process.env.GCONTEXT_E2E_CACHE || join(HERE, "runs", "cache");
const NAME = "tides";
const SESSION = "7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35";
const CANARY = "canary-not-a-real-key-7Hq2";
const ROOT = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-steps-capture-")));

const KEPT = "We stop using NOAA: Harborline also covers the US harbors, so one source is enough.";
const LOW = "push alert one hour before low tide";
const ADDED = "- Tides gets its tide data from Harborline only, not NOAA: Harborline covers the harbors of Europe and of the United States, so one source is enough.";

// The fixed Jev answers: the first rule whose match is in the question and whose choice is an option answers it.
const JEV_RULES = [
  { match: KEPT, choice: "keep", confidence: 0.95 },
  { match: LOW, choice: "keep", confidence: 0.2 },
  { choice: "new-information", confidence: 0.9 },
  { choice: "drop", confidence: 0.9 },
  { match: "\"path\":\"product/decisions.md\"", choice: "change", confidence: 0.9 },
  { choice: "update-existing", confidence: 0.9 },
  { choice: "unrelated", confidence: 0.9 },
];
const WRITE_OK = { operations: [{ op: "add", file: "product/decisions.md", text: ADDED }], coverage: { s1: { operations: [0], facts: [] } } };
const WRITE_WRONG_KEY = { operations: [{ op: "add", file: "product/decisions.md", text: ADDED }], coverage: { "0": { operations: [0], facts: [] } } };

type Check = { name: string; ok: boolean; detail?: string };
type Step = { title: string; command: string; code: number | null; stdout: string; stderr: string };
const checks: Check[] = [];
const steps: Step[] = [];
const check = (name: string, ok: boolean, detail?: string) => { checks.push({ name, ok, ...(detail && { detail }) }); process.stdout.write(`  ${ok ? "pass" : "FAIL"}: ${name}${!ok && detail ? ` (${detail})` : ""}\n`); return ok; };
const read = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : "");
const json = (file: string): any => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined);
const filesOf = (folder: string, base = folder): string[] => !existsSync(folder) ? [] : readdirSync(folder, { withFileTypes: true })
  .flatMap((entry) => (entry.isDirectory() ? filesOf(join(folder, entry.name), base) : [relative(base, join(folder, entry.name))])).sort();

type Run = { root: string; home: string; data: string; project: string; handbook: string; stub: string; jevStub: string; jevKeys: string; env: NodeJS.ProcessEnv };

// One run: its own home, data folder, project, and stub folders. jev: the Jev provider of the run ("stub", "jev", or none).
function newRun(name: string, jev: "stub" | "jev", write: unknown, options: { extra?: number; rules?: unknown[] } = {}): Run {
  const root = join(ROOT, name);
  const home = join(root, "home"), project = join(home, "code", NAME);
  const run: Run = { root, home, data: join(home, ".gcontext"), project, handbook: join(project, "handbook"), stub: join(root, "stub"), jevStub: join(root, "jev-stub.json"), jevKeys: join(root, "jev-keys.txt"), env: {} };
  for (const folder of [home, project, join(root, "tmp"), run.stub]) mkdirSync(folder, { recursive: true });
  cpSync(join(FIXTURE, "project"), project, { recursive: true });
  const real = realpathSync(project);
  const sessions = join(home, ".claude", "projects", real.replace(/[^a-zA-Z0-9]/g, "-"));
  mkdirSync(sessions, { recursive: true });
  const lines = read(join(FIXTURE, "session.jsonl")).replaceAll("{{project}}", JSON.stringify(real).slice(1, -1)).trim().split("\n");
  // Extra user messages after the session, chained to its last line, so Select has more than 32 passages.
  for (let n = 1; n <= (options.extra ?? 0); n++) {
    const last = JSON.parse(lines[lines.length - 1]!);
    lines.push(JSON.stringify({ ...JSON.parse(lines[0]!), parentUuid: last.uuid, uuid: `9${String(n).padStart(7, "0")}-4a1e-4c0b-9d2f-6b1e2a3c4d5e`,
      timestamp: new Date(Date.parse(last.timestamp) + 1000).toISOString(), message: { role: "user", content: `Extra note ${n}: the test harbor list has ${n} more entries.` } }));
  }
  writeFileSync(join(sessions, `${SESSION}.jsonl`), lines.join("\n") + "\n");
  cpSync(join(HERE, "stub"), run.stub, { recursive: true });
  writeFileSync(join(run.stub, "write.txt"), JSON.stringify(write));
  writeFileSync(join(run.stub, "write.tokens.json"), JSON.stringify({ input: 1200, cache_write: 0, cache_read: 0, output: 300 }));
  writeFileSync(run.jevStub, JSON.stringify({ rules: options.rules ?? JEV_RULES, keys: run.jevKeys }));
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) if (!/^(GCONTEXT_|CLAUDE|ANTHROPIC_|JEV_|TYPESAFE_|UV_|XDG_|FASTEMBED_|HF_|VIRTUAL_ENV$|HOME$|TMPDIR$|TZ$)/.test(key)) env[key] = value;
  Object.assign(env, {
    HOME: home, GCONTEXT_DATA_DIR: run.data, TMPDIR: join(root, "tmp"), TZ: "UTC", NO_COLOR: "1",
    UV_CACHE_DIR: join(CACHE, "uv"), UV_PYTHON_INSTALL_DIR: join(CACHE, "python"), FASTEMBED_CACHE_PATH: join(CACHE, "fastembed"), HF_HUB_DISABLE_TELEMETRY: "1",
    GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: run.stub, GCONTEXT_STUB_KEYS: join(root, "keys.txt"),
    GCONTEXT_JEV_PROVIDER: jev, ...(jev === "stub" && { GCONTEXT_JEV_STUB: run.jevStub, JEV_API_KEY: CANARY }),
  });
  run.env = env;
  return run;
}

function gcontext(run: Run, title: string, words: string[]): Step {
  const started = Date.now();
  const result = spawnSync(process.execPath, [join(REPO, "bin", "gcontext.js"), ...words], { cwd: run.project, env: run.env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 10 * 60_000 });
  const step = { title, command: `gcontext ${words.join(" ")}`, code: result.status, stdout: result.stdout ?? "", stderr: `${result.stderr ?? ""}${result.error ? `\n${result.error.message}` : ""}` };
  steps.push(step);
  process.stdout.write(`${run.root.split("/").pop()}: ${title}: exit ${result.status} (${((Date.now() - started) / 1000).toFixed(1)} s)\n`);
  return step;
}

// init, the seeded handbook, and the first fact index (stub build answers).
function prepare(run: Run, settings?: Record<string, unknown>) {
  // The fixed answers use the keep lines of templates/rules.md, and this proof accepts by hand: "review".
  gcontext(run, "init", ["init", "--since", "2026-10-20", "--rules", join(REPO, "templates", "rules.md")]);
  cpSync(join(FIXTURE, "handbook-seeded"), run.handbook, { recursive: true, force: true });
  const file = join(run.data, NAME, "settings.json");
  writeFileSync(file, JSON.stringify({ ...json(file), review: true, ...settings }, null, 2));
  const built = gcontext(run, "build", ["build", NAME]);
  if (built.code !== 0) throw new Error(`build failed: ${built.stdout}${built.stderr}`);
}
const captureFolder = (step: Step) => /^Capture folder: (.+)$/m.exec(step.stdout)?.[1];
const proposalId = (step: Step) => /^Proposal: (\S+\/capture-\S+)$/m.exec(step.stdout)?.[1];

// ---------- 1. The steps capture: kept, pending, Accept, the tokens, the key ----------
{
  const run = newRun("steps", "stub", WRITE_OK);
  prepare(run, { capture: "steps" });
  const before = read(join(run.handbook, "product", "decisions.md"));
  const capture = gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture) ?? "";
  const units = json(join(dir, "units.json")) ?? { pieces: [], discards: [] };
  const operations = json(join(dir, "addition", "operations.json")) ?? {};
  const status = json(join(dir, "addition", "status.json")) ?? {};
  check("1. the steps capture ends with a proposal", capture.code === 0 && status.status === "proposed" && json(join(dir, "capture-mode.json"))?.mode === "steps", `exit ${capture.code}, status ${status.status}`);
  check("1. the kept passage is a piece with its exact text", units.pieces.length === 1 && units.pieces[0].text.includes(KEPT) && units.pieces[0].from?.[0] === units.pieces[0].text, JSON.stringify(units.pieces.map((piece: { id: string }) => piece.id)));
  check("1. the dropped passages are discards with the reason Select: drop", units.discards.some((item: { reason: string }) => item.reason === "Select: drop"));
  check("1. the proposal changes product/decisions.md with the Write text", (status.changed ?? []).includes("product/decisions.md") && read(join(dir, "addition", "after", "product", "decisions.md")).includes(ADDED.slice(2)));
  const pendingUnits = units.discards.filter((item: { reason: string }) => item.reason.startsWith("Pending:"));
  check("2. the low-confidence passage is pending in units.json, with its text and why", pendingUnits.length > 0 && pendingUnits.every((item: { reason: string; from: string[] }) => /low confidence \(0\.20\) for keep/.test(item.reason) && item.from[0]!.includes(LOW)), JSON.stringify(pendingUnits).slice(0, 300));
  check("2. operations.json lists the pending passages with their text and why", Array.isArray(operations.pending) && operations.pending.length === pendingUnits.length && operations.pending.every((item: { text: string; reason: string }) => item.text.includes(LOW) && item.reason.includes("low confidence")));
  check("2. the command output shows each pending passage with its text", (capture.stdout.match(/^Pending p\S+: Select: low confidence/gm) ?? []).length === pendingUnits.length && capture.stdout.includes(LOW));
  check("2. the low-confidence text never reaches the Write prompt", !filesOf(join(dir, "addition", "groups")).filter((path) => path.endsWith("write-request.md")).some((path) => read(join(dir, "addition", "groups", path)).includes(LOW)));
  const measures = read(join(dir, "measures.md"));
  check("6. measures.md has Claude tokens, Jev tokens, and time on separate lines", /^Claude tokens: 1500 \(1 call\)$/m.test(measures) && /^Jev tokens: [1-9]\d* \(\d+ calls\)$/m.test(measures) && /^Time: \d+\.\d\d s$/m.test(measures), measures);
  // The fact index by code: the index check of the capture makes no call.
  check("6. measures.md says the fact index is by code, with 0 Claude tokens and 0 calls", /^Fact index: code, 0 Claude tokens \(0 calls\)$/m.test(measures), measures);
  check("6. the command output shows Claude and Jev on separate lines", /^Claude: 1 call, 1500 tokens$/m.test(capture.stdout) && /^Jev: \d+ calls, [1-9]\d* tokens$/m.test(capture.stdout));
  const measured = json(join(dir, "addition", "measures.json")) ?? {};
  check("6. measures.json keeps claude_tokens and jev_tokens apart for the viewer", measured.path === "steps" && measured.claude_tokens === 1500 && measured.jev_tokens > 0 && measured.tokens === 1500);
  const jevCalls = filesOf(dir).filter((path) => path.includes("jev-calls/"));
  check("8. the Jev calls went to the stub and have records", jevCalls.length > 0 && read(run.jevKeys).trim().split("\n").length === jevCalls.length, `${jevCalls.length} records, ${read(run.jevKeys).trim().split("\n").length} stub calls`);
  const id = proposalId(capture);
  const accept = gcontext(run, "accept", ["accept", NAME, id ?? "none"]);
  const after = read(join(run.handbook, "product", "decisions.md"));
  check("1. Accept writes the kept passage into the handbook", accept.code === 0 && after.includes(ADDED.slice(2)) && after.startsWith(before.trimEnd()) && json(join(dir, "addition", "status.json"))?.status === "accepted", `exit ${accept.code}: ${accept.stdout}${accept.stderr}`.slice(0, 300));
  const leaked = filesOf(run.root).filter((path) => !path.startsWith("home/.cache") && read(join(run.root, path)).includes(CANARY));
  check("7. the Jev key is in no file of the run and in no output", !leaked.length && !steps.some((step) => step.stdout.includes(CANARY) || step.stderr.includes(CANARY)), leaked.join(", "));
}

// ---------- 3. A wrong coverage key ----------
{
  const run = newRun("wrong-key", "stub", WRITE_WRONG_KEY);
  prepare(run, { capture: "steps" });
  const before = filesOf(run.handbook).map((path) => `${path}\n${read(join(run.handbook, path))}`).join("\n");
  const capture = gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture) ?? "";
  const status = json(join(dir, "addition", "status.json")) ?? {};
  check("3. a wrong coverage key fails the proposal with the reason", capture.code === 1 && status.status === "failed" && /Coverage does not match selected passages/.test(status.error ?? ""), `exit ${capture.code}, ${status.status}: ${status.error}`);
  check("3. no proposal is saved: no changes.diff and no Accept", !existsSync(join(dir, "addition", "changes.diff")) && !/^Accept: /m.test(capture.stdout));
  check("3. the handbook does not change", filesOf(run.handbook).map((path) => `${path}\n${read(join(run.handbook, path))}`).join("\n") === before);
}

// ---------- 4. The off switch: "capture": "two-calls" ----------
{
  const run = newRun("two-calls", "stub", WRITE_OK);
  prepare(run, { capture: "two-calls" });
  const capture = gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture) ?? "";
  const keys = read(join(run.root, "keys.txt"));
  check("4. settings capture two-calls runs the old path", capture.code === 0 && json(join(dir, "capture-mode.json"))?.mode === "two-calls" && !json(join(dir, "capture-mode.json"))?.note
    && json(join(dir, "addition", "measures.json"))?.path === "grouped" && /\textract\b/.test(keys) && /\tgroup\b/.test(keys) && !/\twrite\b/.test(keys), `exit ${capture.code}`);
  check("4. the two-call capture makes no Jev call", !existsSync(run.jevKeys) && !filesOf(dir).some((path) => path.includes("jev-calls/")));
}

// ---------- 5. No Jev key ----------
{
  const run = newRun("no-key", "jev", WRITE_OK);
  prepare(run, { capture: "steps" });
  const capture = gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture) ?? "";
  const message = "The Jev key is missing (JEV_API_KEY or TYPESAFE_API_KEY), so this capture used the two-call capture.";
  check("5. with no key the capture falls back to the two-call capture", capture.code === 0 && json(join(dir, "capture-mode.json"))?.mode === "two-calls" && json(join(dir, "addition", "measures.json"))?.path === "grouped", `exit ${capture.code}`);
  check("5. the capture result says why", capture.stdout.includes(message) && read(join(dir, "trace.json")).includes(message) && read(join(dir, "measures.md")).includes(message));
}

// ---------- 9 and 10. Batches of 32, and Place ----------
{
  const rules = [JEV_RULES[0], JEV_RULES[1], JEV_RULES[2], JEV_RULES[3], JEV_RULES[4], { choice: "add-information", confidence: 0.9 }, { choice: "allow", confidence: 0.9 }, { choice: "none", confidence: 0.9 }, { choice: "unrelated", confidence: 0.9 }];
  const run = newRun("place", "stub", WRITE_OK, { extra: 30, rules });
  prepare(run, { capture: "steps" });
  const capture = gcontext(run, "capture", ["capture", NAME, SESSION]);
  const dir = captureFolder(capture) ?? "";
  const records = [...filesOf(join(dir, "jev-calls")).map((path) => join(dir, "jev-calls", path)), ...filesOf(join(dir, "addition", "jev-calls")).map((path) => join(dir, "addition", "jev-calls", path))].map((file) => json(file));
  const select = records.filter((item) => /^select( window \d+ of \d+)?( \d+ of \d+)?$/.test(item.phase));
  check("9. a Select of more than 32 passages goes in batches of 32 at most", select.length >= 2 && select.every((item) => item.request.questions.length <= 32) && select.reduce((sum, item) => sum + item.request.questions.length, 0) > 32,
    select.map((item) => `${item.phase}: ${item.request.questions.length}`).join(", "));
  check("9. every Jev request has 32 questions at most", records.length > 0 && records.every((item) => item.request.questions.length <= 32));
  const groups = json(join(dir, "addition", "groups.json")) ?? {};
  check("10. Compare add-information asks Place, and the allowed file reaches Write and the proposal", capture.code === 0 && records.some((item) => /^place group 1$/.test(item.phase))
    && JSON.stringify(groups.groups?.[0]?.place?.files) === JSON.stringify(["product/decisions.md"]) && (json(join(dir, "addition", "status.json"))?.changed ?? []).includes("product/decisions.md"), JSON.stringify(groups.groups?.[0]));
}

// ---------- The artifact ----------
const failed = checks.filter((item) => !item.ok);
const fence = (text: string) => `\`\`\`\n${text.replaceAll(ROOT, "<run>").trimEnd()}\n\`\`\``;
const artifact = [
  "# The steps capture proof",
  "",
  `Run: ${new Date().toISOString()}. ${checks.length - failed.length} of ${checks.length} checks pass. No model call and no Jev network call: the model runner and the Jev provider are stubs.`,
  "",
  "## Checks",
  "",
  ...checks.map((item) => `- ${item.ok ? "pass" : "FAIL"}: ${item.name}${item.detail && !item.ok ? ` (${item.detail})` : ""}`),
  "",
  "## Commands",
  "",
  ...steps.filter((step) => step.title !== "init" && step.title !== "build").flatMap((step) => [`### ${step.command} (exit ${step.code})`, "", fence(`${step.stdout}${step.stderr ? `\n${step.stderr}` : ""}`), ""]),
].join("\n");
mkdirSync(dirname(ARTIFACT), { recursive: true });
writeFileSync(ARTIFACT, `${artifact}\n`);
process.stdout.write(`${checks.length - failed.length} of ${checks.length} checks pass. Artifact: ${relative(REPO, ARTIFACT)}. Run folder: ${ROOT}\n`);
process.exit(failed.length ? 1 : 0);
