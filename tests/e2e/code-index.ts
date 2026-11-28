// The proof of the fact index by code: the default build makes
// one entry for each line of information, with no model call, and a switch of "factIndex" in settings.json builds the
// whole index again, in either direction.
//
// The ways it can fail, written before the code. Each one is a check below.
//  1. A capture before the first build goes on, or makes a call: the first build stays a step that the person starts.
//  2. gcontext build makes a model call, asks for one, or prints calls other than 0.
//  3. A line of information has no entry, or two; a heading, a blank line, a code fence, or a table separator gets one.
//  4. The span or the fact keeps its list marker, or differs from the line; the words are not empty.
//  5. The section has no # title in front, or the heading path is wrong; a file with no # title gets a title.
//  6. An index.md gets entries. A file with no line of information is not recorded, or fails.
//  7. The view of the selection (factsParts) places an entry under another heading than the one it sits under in the
//     file, now that the section starts with the title.
//  8. A capture whose handbook did not change rebuilds, embeds, or calls; its index-preparation.json does not say code,
//     0 calls, and 0 tokens.
//  9. A changed line gives new ids to the lines that did not change, or keeps the old line.
// 10. An entry that an operation wrote with another section (no title) stays different from the code entry.
// 11. A switch to "claude" does not rebuild with the Claude build (the stub answers), or a switch back to "code" does
//     not rebuild every file by code.
// 12. The proof calls claude, or writes outside its run folder.
//
// The model runner is the stub runner (src/models/stub.ts): fixed answers, no model call. The vectors come from the local
// model of embed.py (no Claude call), with the caches of tests/e2e/runs/cache.
//
//   npm run e2e:code-index   writes tests/e2e/artifacts/code-index.md. Exit 0 only when every check passes.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, dirname, join, resolve } from "node:path";

const repo = resolve(".");
const root = resolve("tests/e2e/runs", `code-index-${Date.now()}`);
const data = join(root, "data"), name = "trip", state = join(data, name), handbook = join(root, "handbook"), stub = join(root, "stub"), bin = join(root, "bin");
const keys = join(root, "model-calls.txt"), claudeCalls = join(root, "claude-calls.jsonl");
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
const read = (path: string) => (existsSync(path) ? readFileSync(path, "utf8") : "");
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const calls = () => read(keys).split("\n").filter(Boolean).map((line) => line.split("\t")[1] ?? "");
const cache = (path: string) => resolve("tests/e2e/runs/cache", path);

// A fake claude command: it records each call. Nothing may call it.
mkdirSync(bin, { recursive: true });
writeFileSync(join(bin, "claude"), `#!${process.execPath}\nrequire("node:fs").appendFileSync(${JSON.stringify(claudeCalls)}, JSON.stringify(process.argv.slice(2)) + "\\n");\n`, { mode: 0o755 });
Object.assign(process.env, {
  GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: stub, GCONTEXT_STUB_KEYS: keys, HF_HUB_OFFLINE: "1",
  PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, UV_CACHE_DIR: cache("uv"), UV_PYTHON_INSTALL_DIR: cache("python"), FASTEMBED_CACHE_PATH: cache("fastembed"),
});
const { load, save, factsParts, sectionAt } = await import("../../src/gateway/facts/ledger.js") as any;
const { propose } = await import("../../src/gateway/proposal/addition.js");
const { needsIndexUpdate } = await import("../../src/gateway/facts/preparation.js");
const { lineEntries } = await import("../../src/gateway/facts/lines.js");

// ---------- the handbook ----------
const PLAN = [
  "# Leipzig trip", "", "The trip starts on Friday.", "", "## Hotel", "", "- The hotel is near the station.", "- Check-in is at 15:00.", "",
  "### Breakfast", "", "1. Breakfast is from 7:00 to 10:00.", "", "| Day | Plan |", "|---|---|", "| Friday | Zoo |", "", "## Tickets", "",
  "```sh", "uv run tickets.py", "```", "",
].join("\n");
const NOTES = "No title line in this file.\n\n## Tools\n\n* Use the green pen.\n";
write(join(handbook, "index.md"), "# Trip handbook\n\n- [notes.md](notes.md): notes.\n- trip/: the trip.\n");
write(join(handbook, "trip/index.md"), "# Trip\n\nThe plan of the trip.\n");
write(join(handbook, "trip/plan.md"), PLAN);
write(join(handbook, "notes.md"), NOTES);
write(join(handbook, "template.md"), "# Template\n\n## Steps\n");
const settings: Record<string, unknown> = { handbook, reader: { name: "package", location: join(root, "inbox") } };
const writeSettings = () => write(join(state, "settings.json"), JSON.stringify(settings, null, 2) + "\n");
writeSettings();
write(join(state, "rules.md"), read("templates/rules.md").replaceAll("{{name}}", name));
// The answer of the Claude build after the switch: one entry for each fact, with Claude words.
const claudeFact = (file: string, span: string, section: string) => ({ file, section, span, fact: span, words: ["trip"] });
write(join(stub, "build.txt"), JSON.stringify({ entries: [
  claudeFact("trip/plan.md", "The trip starts on Friday.", ""), claudeFact("trip/plan.md", "The hotel is near the station.", "Hotel"),
  claudeFact("notes.md", "Use the green pen.", "Tools"),
] }));

// The expected entries, written by hand from the files above (failures 3 to 6).
const EXPECTED = [
  ["trip/plan.md", "Leipzig trip", "The trip starts on Friday."],
  ["trip/plan.md", "Leipzig trip > Hotel", "The hotel is near the station."],
  ["trip/plan.md", "Leipzig trip > Hotel", "Check-in is at 15:00."],
  ["trip/plan.md", "Leipzig trip > Hotel > Breakfast", "Breakfast is from 7:00 to 10:00."],
  ["trip/plan.md", "Leipzig trip > Hotel > Breakfast", "| Day | Plan |"],
  ["trip/plan.md", "Leipzig trip > Hotel > Breakfast", "| Friday | Zoo |"],
  ["trip/plan.md", "Leipzig trip > Tickets", "uv run tickets.py"],
  ["notes.md", "", "No title line in this file."],
  ["notes.md", "Tools", "Use the green pen."],
];

const checks: { id: number[]; name: string; ok: boolean; detail?: string }[] = [];
const check = (id: number[], label: string, ok: boolean, detail?: string) => { checks.push({ id, name: label, ok, ...(detail !== undefined && { detail }) }); console.log(`${ok ? "pass" : "FAIL"}  ${label}${!ok && detail ? ` (${detail})` : ""}`); };
const ledgerFile = join(state, "fact-index", "facts.json");
const current = () => load(ledgerFile).entries.filter((entry: any) => entry.status === "current");
const rows = () => current().map((entry: any) => [entry.file, entry.section, entry.span]);
const sorted = (list: string[][]) => list.map((row) => JSON.stringify(row)).sort().join("\n");
let sequence = 0;
const proposal = async (label: string) => { const dir = join(root, "captures", `${++sequence}-${label}`); await propose(name, [], dir); return { dir, prep: json(join(dir, "index-preparation.json")) }; };
const cli = (...words: string[]) => spawnSync(process.execPath, [join(repo, "bin", "gcontext.js"), ...words], { cwd: root, env: process.env, encoding: "utf8", timeout: 180_000 });
const notes: string[] = [];
let views = { code: "", before: "" };
let problem = "";

try {
  // 1. The first build is a step that the person starts.
  let refused = "";
  try { await proposal("before-build"); } catch (error) { refused = String(error); }
  check([1], "A capture before the first build stops before any call, with no fact index", /no fact index yet/.test(refused) && calls().length === 0 && !existsSync(ledgerFile), refused);

  // 2. gcontext build, by code.
  const built = cli("build", name);
  check([2], "gcontext build passes, makes no model call, and prints 0 calls", built.status === 0 && calls().length === 0 && /Fact index by code: .* 0 calls, .* 0 tokens\./.test(built.stdout), `${built.status} ${built.stdout.slice(-400)}${built.stderr}`);
  notes.push(`gcontext build: ${built.stdout.trim().split("\n").filter((line) => line.startsWith("Fact index by code")).join(" ")}`);
  const ledger = load(ledgerFile);
  check([3, 5], "One entry for each line of information, with the # title in front of the section", sorted(rows()) === sorted(EXPECTED), JSON.stringify(rows()));
  check([4], "Span and fact are the line without its list marker, and the words are empty",
    current().every((entry: any) => entry.fact === entry.span && Array.isArray(entry.words) && entry.words.length === 0 && !/^\s*([-*]|\d+\.)\s/.test(entry.span)));
  check([6], "No index.md has an entry; the template with headings only has its record and no entry",
    !current().some((entry: any) => entry.file.endsWith("index.md")) && !!ledger.files["template.md"] && !Object.keys(ledger.files).some((file) => file.endsWith("index.md")));
  const buildDir = built.stdout.match(/^Build folder: (.+)$/m)?.[1]?.trim() ?? "";
  const report = json(join(buildDir, "build.json"));
  check([2], "build.json says code, 0 calls, 0 tokens; template.md has no facts; updated.json says 0 calls",
    report.factIndex === "code" && report.calls === 0 && report.input_tokens === 0 && report.output_tokens === 0 && report.results["template.md"]?.result === "no facts"
    && json(join(state, "fact-index", "updated.json")).calls === 0 && ledger.firstBuild === "done" && !!ledger.preparation?.vectors && existsSync(join(state, "fact-index", "vectors.npz")));
  check([2], "needsIndexUpdate is false in code mode: the capture says no model call for the index", needsIndexUpdate(name) === false);

  // 7. The placement in the view: the view of a file lists its heading lines and its entries in the order of the file.
  const plan = (parts: { files: string[] }) => parts.files.find((block) => block.startsWith('<file path="trip/plan.md">'))!;
  const viewCode = plan(factsParts(handbook, ledger, undefined, (entry: any) => entry.span));
  const byLine = new Map(current().filter((entry: any) => entry.file === "trip/plan.md").map((entry: any) => [entry.span, entry.id]));
  const fileOrder = PLAN.split("\n").filter((line) => /^#{1,6} /.test(line) || byLine.has(line.trim().replace(/^\s*(?:[-*]|\d+\.)\s+/, "")))
    .map((line) => (/^#{1,6} /.test(line) ? line : `${byLine.get(line.trim().replace(/^\s*(?:[-*]|\d+\.)\s+/, ""))}: ${line.trim().replace(/^\s*(?:[-*]|\d+\.)\s+/, "")}`));
  check([7], "The view lists each entry under the heading it sits under in the file (the title in the section changes no ## or ### place)",
    viewCode === `<file path="trip/plan.md">\n${fileOrder.join("\n")}\n</file>`, viewCode);
  // The same entries with the section of sectionAt (no title), as the test of report.md called B.
  const untitled = { ...ledger, entries: ledger.entries.map((entry: any) => ({ ...entry, section: sectionAt(read(join(handbook, entry.file)), read(join(handbook, entry.file)).indexOf(entry.span)) })) };
  const viewBefore = plan(factsParts(handbook, untitled, undefined, (entry: any) => entry.span));
  const strip = (view: string) => view.split("\n").filter((line) => !/^# /.test(line)).join("\n");
  check([7], "With and without the title, the views differ only in the place of the # title line", strip(viewCode) === strip(viewBefore) && viewCode !== viewBefore);
  views = { code: viewCode, before: viewBefore };
  check([5], "The code entries of lines.ts are the entries of the build", sorted(lineEntries(PLAN).map((entry: any) => ["trip/plan.md", entry.section, entry.span])) === sorted(EXPECTED.filter((row) => row[0] === "trip/plan.md")));

  // 8. A capture with no change.
  const vectorsBefore = read(join(state, "fact-index", "vectors.npz")).length;
  const ledgerBefore = read(ledgerFile);
  const warm = await proposal("no-change");
  check([8], "A capture with no change: ready, code, 0 calls, 0 tokens, nothing embedded, the index unchanged",
    warm.prep.status === "ready" && warm.prep.factIndex === "code" && warm.prep.calls === 0 && warm.prep.inputTokens === 0 && warm.prep.outputTokens === 0 && warm.prep.embedded === 0
    && read(ledgerFile) === ledgerBefore && calls().length === 0, JSON.stringify(warm.prep));

  // 9. A changed line.
  const ids = new Map(current().map((entry: any) => [entry.span, entry.id]));
  write(join(handbook, "trip/plan.md"), PLAN.replace("- Check-in is at 15:00.", "- Check-in is at 14:00.\n- The hotel has a garage."));
  const edited = await proposal("one-line");
  const after = current();
  check([8, 9], "A changed file: updated by code with 0 calls, only that file, the other lines keep their ids, the old line is gone",
    edited.prep.status === "updated" && edited.prep.factIndex === "code" && edited.prep.calls === 0 && JSON.stringify(edited.prep.changed) === '["trip/plan.md"]'
    && after.filter((entry: any) => ids.has(entry.span)).every((entry: any) => entry.id === ids.get(entry.span))
    && after.some((entry: any) => entry.span === "Check-in is at 14:00." && !ids.has(entry.span)) && after.some((entry: any) => entry.span === "The hotel has a garage.")
    && !after.some((entry: any) => entry.span === "Check-in is at 15:00.") && calls().length === 0, JSON.stringify(edited.prep));

  // 10. An entry that an operation wrote with the section of sectionAt (no title).
  const drift = load(ledgerFile);
  const target = drift.entries.find((entry: any) => entry.span === "The hotel has a garage.");
  target.section = "Hotel"; target.fact = "The hotel of the Leipzig trip has a garage for guests.";
  save(ledgerFile, drift);
  const fixed = await proposal("drift");
  const back = current().find((entry: any) => entry.span === "The hotel has a garage.");
  check([10], "An entry that differs from the code entry is made equal again, with its id and no call",
    fixed.prep.factIndex === "code" && fixed.prep.calls === 0 && back.id === target.id && back.section === "Leipzig trip > Hotel" && back.fact === back.span, JSON.stringify(back));

  // 11. The switch to claude, and back.
  settings.factIndex = "claude"; writeSettings();
  check([11], "After the switch to claude, needsIndexUpdate says the next capture calls the model", needsIndexUpdate(name) === true);
  const toClaude = await proposal("switch-to-claude");
  const claudeEntries = current();
  check([11], "The switch to claude rebuilds every file with the Claude build (stub answers): one call for each group",
    toClaude.prep.factIndex === "claude" && toClaude.prep.status === "updated" && toClaude.prep.calls === 2 && calls().length === 2 && calls().every((label) => label.startsWith("build "))
    && JSON.stringify([...toClaude.prep.changed].sort()) === JSON.stringify(["notes.md", "template.md", "trip/plan.md"])
    && claudeEntries.length === 3 && claudeEntries.every((entry: any) => entry.words.join() === "trip"), `${JSON.stringify(toClaude.prep)} ${calls().join(", ")}`);
  const again = await proposal("claude-again");
  check([11], "In claude mode, a capture with no change makes no call", again.prep.status === "ready" && again.prep.calls === 0 && calls().length === 2);
  settings.factIndex = "code"; writeSettings();
  const toCode = await proposal("switch-to-code");
  const expectedNow = EXPECTED.filter((row) => row[2] !== "Check-in is at 15:00.").concat([["trip/plan.md", "Leipzig trip > Hotel", "Check-in is at 14:00."], ["trip/plan.md", "Leipzig trip > Hotel", "The hotel has a garage."]]);
  check([11], "The switch back to code rebuilds every file by code, with no call",
    toCode.prep.factIndex === "code" && toCode.prep.status === "updated" && toCode.prep.calls === 0 && calls().length === 2
    && JSON.stringify([...toCode.prep.changed].sort()) === JSON.stringify(["notes.md", "template.md", "trip/plan.md"]) && sorted(rows()) === sorted(expectedNow), JSON.stringify(rows()));
  const dry = cli("build", name, "--dry");
  check([2], "gcontext build --dry after the switch back: current, 0 calls", dry.status === 0 && /Fact index is current \(0 calls\)\./.test(dry.stdout), dry.stdout);

  // 12.
  check([12], "No claude command ran, and the data folder is the run folder", !existsSync(claudeCalls) && process.env.GCONTEXT_DATA_DIR === data && data.startsWith(root));
} catch (error) { problem = error instanceof Error ? `${error.message}\n${error.stack}` : String(error); }

const failed = checks.filter((item) => !item.ok);
const lines = [
  "# Proof: the fact index by code",
  "",
  `Run: ${new Date().toISOString()}. Command: \`npm run e2e:code-index\`. Run folder: \`${root.replace(repo + "/", "")}\`.`,
  "",
  "No model call: the stub runner answers the Claude build after the switch; the vectors come from the local model of embed.py.",
  "",
  `Result: ${problem ? `stopped: ${problem.split("\n")[0]}` : failed.length ? `${failed.length} of ${checks.length} checks failed` : `${checks.length} of ${checks.length} checks passed`}.`,
  "",
  "## Checks",
  "",
  "| Failure | Check | Result |",
  "|---|---|---|",
  ...checks.map((item) => `| ${item.id.join(", ")} | ${item.name} | ${item.ok ? "pass" : `FAIL${item.detail ? `: ${item.detail.replace(/\|/g, "\\|").replace(/\n/g, " ").slice(0, 300)}` : ""}`} |`),
  "",
  "## The entries of the first build",
  "",
  "| File | Section | Span and fact |",
  "|---|---|---|",
  ...EXPECTED.map(([file, section, span]) => `| ${file} | ${section || "(none)"} | ${span!.replace(/\|/g, "\\|")} |`),
  "",
  "## The view of trip/plan.md",
  "",
  "With the title in the section (the build):",
  "",
  "```", views.code, "```",
  "",
  "With the section of sectionAt (no title):",
  "",
  "```", views.before, "```",
  "",
  "## Notes",
  "",
  ...notes.map((note) => `- ${note}`),
  `- Model calls of the stub: ${calls().length} (${calls().join(", ") || "none"}).`,
  "",
];
write("tests/e2e/artifacts/code-index.md", lines.join("\n"));
if (problem || failed.length) { console.log(problem || `${failed.length} checks failed`); process.exitCode = 1; }
else console.log(`\nEvery check passed (${checks.length}). Artifact: tests/e2e/artifacts/code-index.md`);
