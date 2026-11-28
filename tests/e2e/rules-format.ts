// The rules format proof: Phase 1 of the Rules page, and the new form as the only form (2026-11-08, the maintainer:
// "let's make the move now, without button. no backwards compatibility"). Two handbooks, one session each, through the
// real HTTP route of the viewer, with the stub runner. rules-new has the rules of templates/rules.md: its capture makes a
// proposal, and the checks read the saved input of its extraction call and of its proposal call. rules-old gets each old
// form of rules.md in turn: the parser, the preview, the capture, and doctor refuse it with its message, and no model
// call runs. No model call and no browser run.
//
//   node --import tsx tests/e2e/rules-format.ts
//
// The failures to check, written before the build:
// 1. An old form reads as before: a ## Rules, ## Handling rules, or ## Ban section, a line with the ID of a line of
//    gcontext, or a Writing paragraph.
// 2. The refusal does not name the problem and its fix.
// 3. A capture with an old form makes a model call, or opens a capture folder, before it refuses.
// 4. A discard that names data-elsewhere is refused because the line is not in rules.md.
// 5. A Writing list reaches the proposal as one long line with the list marks inside it, or not at all.
// 6. The extraction input has the lines of gcontext twice.
// 7. A Writing rule with a second line indented under it loses that line.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { workspaceRoute } from "../../viewer/server/route.js";
import { readInputs } from "../../src/readers/inputs.js";
import { parseRules } from "../../src/gateway/state/rules.js";
import { doctor } from "../../src/cli/doctor.js";

const repo = resolve(".");
const run = resolve("tests/e2e/runs", `rules-format-${Date.now()}`);
const home = join(run, "home"), data = join(home, ".gcontext"), replies = join(run, "replies"), keys = join(run, "calls.txt");
for (const folder of [home, data, replies]) mkdirSync(folder, { recursive: true });
Object.assign(process.env, { HOME: home, GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: replies, GCONTEXT_STUB_KEYS: keys,
  CLAUDE_CONFIG_DIR: join(home, ".claude"), UV_CACHE_DIR: resolve("tests/e2e/runs/cache/uv"),
  UV_PYTHON_INSTALL_DIR: resolve("tests/e2e/runs/cache/python"), FASTEMBED_CACHE_PATH: resolve("tests/e2e/runs/cache/fastembed") });

// The lines and the sentences of gcontext, as the plan gives them.
const GCONTEXT_LINES = [
  { id: "in-handbook", text: "Knowledge the handbook already holds." },
  { id: "secret", text: "A key, a password, or a value of an env file." },
  { id: "data-elsewhere", text: "Data that lives in another system, such as a database, Notion, or Stripe. Keep how to reach it, not the data." },
];
const SENTENCES = "Keep the lesson of the session, in the fewest pieces. A drop line wins over a keep line.";

// The old form in full: the template of gcontext before the Rules page.
const OLD_WRITING = "A new subject gets its own file, with headings, lists, and tables. Put related lines together under a heading. Write each fact in the fewest words, in the form of the file. Never write a fact ID in the text.";
const OLD_RULES_SECTION = "Keep the lesson of the session, in the fewest pieces. Keep only what a later session needs to work on rules-old. How one task was done is not kept. A drop line wins over a keep line. A plan is not a fact of built behavior until the session shows that it is built.";
const OLD_RULES = `# Rules of the handbook rules-old

Agents: the coding agents that develop rules-old.
Purpose: keep what a later development session needs to understand the product and the system, and why they are as they are.

Change these rules to fit your handbook. Each capture reads them. A change needs no build.

## Keep

- product-decision: A product decision, with its reason.
- technical-decision: A technical decision, with its reason.
- architecture: How the parts of the system work together.
- connection: A third-party service or machine: what it does and how the project reaches it.
- future-plan: A future plan, kept apart from built behavior. Its type is decision: what was set for later.

## Drop

- code-path: An exact file path, function name, or code detail. The code is the source for it.
- run-number: A count, amount, or measure from one run.
- in-handbook: Knowledge the handbook already holds.
- general-knowledge: What any coding agent already knows.
- secret: A key, a password, or a value of an env file.

## Rules

${OLD_RULES_SECTION}

## Writing

${OLD_WRITING}
`;
// The new form: the template of gcontext, as init writes it.
const NEW_RULES = readFileSync(join(repo, "templates/rules.md"), "utf8").replaceAll("{{name}}", "rules-new");
// The Writing list of the new form, as clean sentences.
const NEW_WRITING = ["A new subject gets its own file, with headings, lists, and tables.", "Put related lines together under a heading.",
  "Write each fact in the fewest words, in the form of the file.", "Never write a fact ID in the text."];

// Each old form, as one change of the new form, with the message of its refusal. A heading of an old section is refused
// at any level and in any case. The full old form names its first problem, from the top of the file.
const RULES_FIX = "Move each sentence into a line under ## Keep, ## Drop, or ## Writing.";
const gcontextLine = (id: string) => `${id} is a line of gcontext. Remove it from rules.md.`;
const OLD_FORMS: { name: string; text: string; message: string }[] = [
  { name: "a ## Rules section", text: NEW_RULES.replace("## Writing\n", `## Rules\n\n${OLD_RULES_SECTION}\n\n## Writing\n`), message: `rules.md has a ## Rules section. ${RULES_FIX}` },
  { name: "a ### Handling Rules section", text: NEW_RULES.replace("## Writing\n", "### Handling Rules\n\nHow one task was done is not kept.\n\n## Writing\n"), message: `rules.md has a ### Handling Rules section. ${RULES_FIX}` },
  { name: "a ## Ban section", text: NEW_RULES.replace("## Drop\n", "## Ban\n"), message: "rules.md has a ## Ban section. Rename it to ## Drop." },
  { name: "the line in-handbook in Drop", text: NEW_RULES.replace("## Drop\n\n", "## Drop\n\n- in-handbook: Knowledge the handbook already holds.\n"), message: gcontextLine("in-handbook") },
  { name: "the line secret in Drop", text: NEW_RULES.replace("- task-steps:", "- secret: A key, a password, or a value of an env file.\n- task-steps:"), message: gcontextLine("secret") },
  { name: "the line data-elsewhere in Keep", text: NEW_RULES.replace("## Keep\n\n", "## Keep\n\n- data-elsewhere: Data of another system.\n"), message: gcontextLine("data-elsewhere") },
  { name: "a Writing paragraph", text: NEW_RULES.replace(/## Writing\n[\s\S]*$/, `## Writing\n\n${OLD_WRITING}\n`), message: "## Writing has text that is not a list item. Write each rule as - <text>." },
  { name: "the full old form", text: OLD_RULES, message: gcontextLine("in-handbook") },
];

// One session: a decision, data of another system, a secret, and a file path.
const MESSAGES = [
  "We launch Tides in Europe first, because most people on the waitlist sail in France and Spain.",
  "The orders live in the orders table of Postgres, with 1,240 rows today.",
  "The key for local tests is hl_live_7Qm2xR9vT4kP8sW1.",
  "The client is in src/lib/tides/noaa-client.ts.",
];
// The fixed answers. A discard names each line of gcontext and one drop line of the handbook.
writeFileSync(join(replies, "extract.txt"), JSON.stringify({
  pieces: [{ id: "europe-first", text: "Tides launches in Europe first, because most people on the waitlist sail in France and Spain.", type: "decision", line: "product-decision", use: "test", from: [MESSAGES[0]] }],
  discards: [
    { what: "The rows of the orders table.", line: "data-elsewhere", reason: null, from: ["The orders live in the orders table of Postgres"] },
    { what: "The key for local tests.", line: "secret", reason: null, from: ["The key for local tests is"] },
    { what: "The launch region, which the handbook holds.", line: "in-handbook", reason: null, from: ["We launch Tides in Europe first"] },
    { what: "The path of the client.", line: "code-path", reason: null, from: ["The client is in src/lib/tides/noaa-client.ts."] },
  ],
}));
writeFileSync(join(replies, "group.txt"), JSON.stringify({
  operations: [{ op: "new_file", file: "product/decisions.md", text: "# Decisions\n\n- Tides launches in Europe first, because most people on the waitlist sail in France and Spain.\n", pieces: ["europe-first"] }],
  pieces: { "europe-first": "A new decisions file." },
}));

type Result = { group: string; name: string; pass: boolean; detail?: string };
const results: Result[] = [];
let group = "Setup";
const check = (name: string, pass: unknown, detail?: string) => { results.push({ group, name, pass: !!pass, ...(detail && { detail }) }); };
const json = <T = any>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const count = (text: string, part: string) => text.split(part).length - 1;
const ids = (lines: { id: string }[] | undefined) => (lines ?? []).map((line) => line.id).join(", ");
const excerpts: string[] = [];
const refusals: string[] = [];

const route = workspaceRoute(repo);
const server = createServer((req, res) => { void route(req, res); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/workspace/`;
const post = async (action: string, body: object): Promise<any> => (await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
const settle = async (started: any): Promise<any> => {
  let value = started;
  for (let n = 0; n < 1200 && value.state === "running"; n++) {
    await new Promise((done) => setTimeout(done, 50));
    value = await (await fetch(base + "jobs/" + value.id)).json();
  }
  return value;
};

// One handbook with these rules and one session. The body names the session for the preview and the capture.
async function handbookWith(name: string, rules: string) {
  const project = join(home, "code", name), handbook = join(home, "handbooks", name), state = join(data, name);
  for (const folder of [project, handbook, state]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(state, "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project }, since: "2026-01-01", grouped: true }));
  writeFileSync(join(state, "rules.md"), rules);
  writeFileSync(join(handbook, "index.md"), "# Handbook\n\nThe knowledge of Tides.\n");
  const [input] = await readInputs(name);
  mkdirSync(input!.location, { recursive: true });
  const id = `${name}-session`, file = join(input!.location, `${id}.jsonl`);
  writeFileSync(file, MESSAGES.map((text, index) => JSON.stringify({ uuid: `m${index}`, sessionId: id, type: "user", cwd: project,
    timestamp: `2026-10-20T08:0${index}:00Z`, message: { content: text } })).join("\n") + "\n");
  return { state, body: { instance: name, input: input!.id, path: file } };
}
const callCount = () => existsSync(keys) ? readFileSync(keys, "utf8").split("\n").filter(Boolean).length : 0;
// The capture folders of a handbook: <traces>/<session>/capture-*.
const captureFolders = (state: string) => existsSync(join(state, "traces"))
  ? readdirSync(join(state, "traces")).flatMap((session) => readdirSync(join(state, "traces", session)).filter((name) => /^(?:capture|rerun)-/.test(name))) : [];

// The handbook rules-old: a preview with the new form gives a revision. Then each old form in turn goes into rules.md,
// and the preview, the capture with that revision, and doctor must refuse it with its message, with no model call and
// no capture folder.
async function refused() {
  group = "rules-old: each old form is refused";
  const { state, body } = await handbookWith("rules-old", NEW_RULES);
  const first = await post("preview", body);
  check("The preview of the new form reads, and gives a revision for the captures below", !first.error && !!first.revision, first.error);
  const callsBefore = callCount();
  for (const form of OLD_FORMS) {
    writeFileSync(join(state, "rules.md"), form.text);
    const preview = await post("preview", body);
    check(`${form.name}: the preview is refused with the message "${form.message}"`, preview.error === form.message, preview.error ?? "no error");
    const job = await settle(await post("capture", { ...body, revision: first.revision, confirmed: true }));
    const error = job.result?.error ?? job.error;
    check(`${form.name}: the capture is refused with the same message, with no model call and no capture folder (failure 3)`,
      job.state === "failed" && error === form.message && !job.result?.dir && callCount() === callsBefore && !captureFolders(state).length, `${job.state}: ${error ?? "no error"}`);
    const report = (await doctor()).text;
    const part = report.slice(report.indexOf("handbook rules-old\n"), report.indexOf("\n\n", report.indexOf("handbook rules-old\n")));
    check(`${form.name}: doctor names it as a FAIL line with the message`, part.includes(`FAIL  rules: ${form.message}`), part);
    refusals.push(`- ${form.name}: ${form.message}`);
  }
}

// One handbook with these rules, one session, one capture. The checks read what the capture saved.
async function flow(name: string, rules: string, keepIds: string[], dropIds: string[], writing: string) {
  group = name;
  const { body } = await handbookWith(name, rules);

  const preview = await post("preview", body);
  check("The preview reads the rules", !preview.error, preview.error);
  check("The preview gives the lines of gcontext first in its drop lines, then the drop lines of the handbook, each ID once",
    ids(preview.ban) === ids([...GCONTEXT_LINES, ...dropIds.map((id) => ({ id }))]), `drop lines: ${ids(preview.ban)}`);
  const callsBefore = callCount();
  const job = await settle(await post("capture", { ...body, revision: preview.revision, confirmed: true }));
  const dir: string | undefined = job.result?.dir;
  const error = job.result?.error ?? job.error;
  check("The capture makes a proposal", job.state === "done" && !!dir && !error && existsSync(join(dir!, "addition/status.json"))
    && json(join(dir!, "addition/status.json")).status === "proposed", error ? String(error).slice(0, 300) : undefined);
  const calls = existsSync(keys) ? readFileSync(keys, "utf8").split("\n").filter(Boolean).slice(callsBefore).map((line) => line.split("\t")[1]) : [];
  check("The capture makes one extraction call with no correction, and one proposal call", calls.join(", ") === "extract, group operations", `calls: ${calls.join(", ") || "none"}`);
  if (!dir) return;

  // The extraction call: the system text (prompt.md) and the request (brief, keep, ban, ...).
  const extractFile = readdirSync(join(dir, "calls")).find((file) => file.endsWith("-extract.json"));
  const extractCall = extractFile ? json<{ system: string; prompt: string }>(join(dir, "calls", extractFile)) : { system: "", prompt: "{}" };
  const request = JSON.parse(extractCall.prompt) as { brief: string; keep: { id: string; text: string }[]; ban: { id: string; text: string }[] };
  const input_ = `${extractCall.system}\n${extractCall.prompt}`;
  check("The extraction input has each line of gcontext once: in ban only (failure 6)",
    GCONTEXT_LINES.every((line) => count(input_, line.text) === 1 && count(extractCall.prompt, `"id": "${line.id}"`) === 1),
    GCONTEXT_LINES.map((line) => `${line.id}: ${count(input_, line.text)}`).join(", "));
  check("ban starts with the lines of gcontext, then the drop lines of the handbook",
    JSON.stringify(request.ban?.slice(0, 3)) === JSON.stringify(GCONTEXT_LINES) && ids(request.ban?.slice(3)) === dropIds.join(", "), `ban: ${ids(request.ban)}`);
  check("brief has no line of gcontext, and no line with a built-in ID", !GCONTEXT_LINES.some((line) => request.brief?.includes(line.text) || request.brief?.includes(`- ${line.id}:`)));
  check("brief keeps the handbook text without its Writing section", request.brief?.includes("## Keep") && request.brief.includes("- product-decision:") && !request.brief.includes("## Writing")
    && !request.brief.includes(writing.split(" ").slice(0, 6).join(" ")));
  check("keep has the keep lines of the handbook", ids(request.keep) === keepIds.join(", "), `keep: ${ids(request.keep)}`);
  check("The system text has the two sentences of gcontext once, and no blank", count(extractCall.system, SENTENCES) === 1 && !extractCall.system.includes("{{"));

  // The discards: the lines of gcontext are drop lines of the capture, also when rules.md has no such line.
  type Units = { discards: { line: string | null }[]; lines: { ban: { id: string }[] } };
  const units: Units = existsSync(join(dir, "units.json")) ? json<Units>(join(dir, "units.json")) : { discards: [], lines: { ban: [] } };
  check("units.json keeps the discards that name data-elsewhere, secret, and in-handbook (failure 4)",
    ["data-elsewhere", "secret", "in-handbook", "code-path"].every((id) => units.discards.some((item) => item.line === id)));
  check("units.json saves the drop lines of the capture with the lines of gcontext, so the viewer finds their text",
    ids(units.lines.ban) === ids(request.ban));

  // The proposal call: the Writing rules of the handbook after the general rules, on the same line.
  const proposalCalls = existsSync(join(dir, "addition/calls.json")) ? json<{ label: string; prompt: string }[]>(join(dir, "addition/calls.json")) : [];
  const prompt = proposalCalls.find((call) => call.label === "group operations")?.prompt ?? "";
  const line = prompt.split("\n").find((text) => text.includes("change nothing for it.")) ?? "";
  check("The proposal prompt has the Writing rules as clean sentences on one line, with no list marks (failure 5)",
    line.endsWith(`change nothing for it. ${writing}`) && !/(^|\s)- (A new subject|Put related|Write each|Never write)/.test(prompt), line.slice(line.indexOf("change nothing")));
  excerpts.push(`### ${name}`, "", `- ban of the extraction: ${ids(request.ban)}`, `- keep of the extraction: ${ids(request.keep)}`,
    `- the Writing line of the proposal prompt: \`${line.slice(line.indexOf("change nothing"))}\``, `- capture folder: ${dir}`, "");
}

let failure: string | undefined;
try {
  // The parser alone: each old form, the new form, and the IDs that are there twice.
  group = "The parser";
  const refusal = (text: string) => { try { parseRules(text); return ""; } catch (error) { return (error as Error).message; } };
  for (const form of OLD_FORMS) check(`${form.name}: the parser refuses it with "${form.message}" (failures 1, 2)`, refusal(form.text) === form.message, refusal(form.text) || "no refusal");
  const fresh = parseRules(NEW_RULES);
  check("The template has the new form: no ## Rules, no line of gcontext, task-steps in Drop",
    !/^## Rules/m.test(NEW_RULES) && ids(fresh.ban) === "code-path, run-number, general-knowledge, task-steps"
    && fresh.keep.find((line) => line.id === "future-plan")?.text.endsWith("A plan is not built behavior until the session shows that it is built."), `ban: ${ids(fresh.ban)}`);
  check("A Writing list gives one Writing line for each item, with no list mark", JSON.stringify(fresh.writingLines) === JSON.stringify(NEW_WRITING), JSON.stringify(fresh.writingLines));
  const wrapped = parseRules(NEW_RULES.replace("- Put related lines together under a heading.\n", "- Put related lines together\n  under a heading.\n"));
  check("A Writing rule with a second line indented under it reads as one rule (failure 7)", JSON.stringify(wrapped.writingLines) === JSON.stringify(NEW_WRITING), JSON.stringify(wrapped.writingLines));
  check("Two handbook lines with the same ID are still there twice", refusal("## Keep\n- decision: A decision.\n- decision: Again.\n").includes("is there twice"));

  await refused();
  await flow("rules-new", NEW_RULES, ["product-decision", "technical-decision", "architecture", "connection", "future-plan"], ["code-path", "run-number", "general-knowledge", "task-steps"], NEW_WRITING.join(" "));

  // doctor reads the new form with no problem of the rules.
  group = "doctor";
  const report = (await doctor()).text;
  const part = (name: string) => report.slice(report.indexOf(`handbook ${name}\n`), report.indexOf("\n\n", report.indexOf(`handbook ${name}\n`)));
  check("doctor reads the new rules.md: its keep lines and its drop lines, and no FAIL line of the rules", part("rules-new").includes("ok    rules ") && part("rules-new").includes("5 keep lines, 4 drop lines") && !/FAIL {2}rules/.test(part("rules-new")), part("rules-new"));
} catch (error) {
  failure = error instanceof Error ? error.stack ?? error.message : String(error);
} finally {
  server.closeAllConnections(); server.close();
}

const failed = results.filter((item) => !item.pass).length;
const groups = [...new Set(results.map((item) => item.group))];
const artifact = [
  "# The rules format proof", "",
  "Phase 1 of the Rules page and the new form as the only form: the lines of gcontext, Writing as a list, and the refusal of each old form of rules.md.", "",
  "Repeat: `node --import tsx tests/e2e/rules-format.ts`", "",
  "The stub runner gives fixed answers. No model call and no browser run. The data folder is a new temporary folder under tests/e2e/runs/.", "",
  ...groups.flatMap((name) => [`## ${name}`, "", ...results.filter((item) => item.group === name).map((item) => `- ${item.pass ? "PASS" : "FAIL"}: ${item.name.replace(/[.]$/, "")}.${item.detail && !item.pass ? ` (${item.detail})` : ""}`), ""]),
  "## The refusals", "", ...refusals, "",
  "## What the captures sent", "", ...excerpts,
  ...(failure ? ["## Stopped", "", "```", failure, "```", ""] : []),
  `${results.length - failed} of ${results.length} checks pass.${failure ? " The run stopped." : ""}`, "",
].join("\n").replaceAll(run, "<run>");
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/rules-format.md"), artifact);
writeFileSync(join(run, "rules-format.md"), artifact);
console.log(artifact);
console.log(`Run files: ${run}`);
process.exitCode = failed || failure ? 1 : 0;
