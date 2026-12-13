// The two texts pages of the viewer. handbook-texts: the texts of one handbook, from its state
// folder, its handbook folder, and its project. gcontext-texts: the texts of gcontext, the same for every handbook, from
// this repo. The tab How it works of the Rules page shows them by their IDs (viewer/src/how-it-works-steps.ts). Both only
// read files: no write and no model call. Each action reads every file again, so an edit in an editor shows at the next
// Refresh. handbook/development/text-changes/index.md has the same list. Keep the two lists the same.
import { existsSync, readdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILD as BUNDLE } from "../../src/built.js";
import { BEGIN, END, loadBlock } from "../../src/cli/init.js";
import { handbookAgents, hasClaudeCodeReader } from "../../src/gateway/agents/presets.js";
import { included } from "../../src/gateway/state/handbook.js";
import { instancePaths } from "../../src/gateway/state/paths.js";
import { parseRules } from "../../src/gateway/state/rules.js";
import { readSettings } from "../../src/gateway/state/settings.js";
import type { TextEntry, TextGroup } from "./contract.js";

// The repo root: the same computation as REPO in src/cli/gcontext.ts.
const REPO = fileURLToPath(new URL("../../", import.meta.url)).replace(/\/$/, "");

type Kind = TextEntry["kind"];
type About = { id: string; title: string; readBy: string; reaches: string; group: TextGroup; parent?: string; note?: string };
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const kindOf = (path: string): Kind => path.endsWith(".md") ? "markdown" : path.endsWith(".json") ? "json" : "code";

// One file as one entry. A file that does not read is missing, with an empty text.
async function fileEntry(about: About, path: string, kind: Kind = kindOf(path)): Promise<TextEntry> {
  try {
    return { ...about, path, kind, text: await readFile(path, "utf8") };
  } catch (error) {
    const absent = (error as NodeJS.ErrnoException).code === "ENOENT";
    return { ...about, path, kind, text: "", missing: true, ...(!absent && { note: message(error) }) };
  }
}

// Root first, then by the folder of the path, then by the path. So the index.md of a folder comes before its subfolders.
const folderOf = (path: string) => (dirname(path) === "." ? "" : dirname(path));
const byFolder = (a: string, b: string) => folderOf(a).localeCompare(folderOf(b)) || a.localeCompare(b);

// The files of a folder, as paths relative to it, in the order of byFolder. A name that starts with "." is skipped.
function filesOf(folder: string, base = folder): string[] {
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { withFileTypes: true })
    .flatMap((entry) => entry.name.startsWith(".") ? [] : entry.isDirectory() ? filesOf(join(folder, entry.name), base) : [relative(base, join(folder, entry.name))])
    .sort(byFolder);
}

// ---------- gcontext ----------

const CAPTURE = "A change reaches every handbook at its next capture.";
const TEMPLATE = { readBy: "Copied once into each new handbook for older local handbooks.", reaches: "A change reaches new handbooks only. A handbook that exists does not change." };
const UNUSED = { readBy: "Read by no call today.", reaches: "A change reaches no handbook today." };
const GROUPED = { readBy: "Read by the model in every capture of a handbook with grouped true, the default.", reaches: "A change reaches every such handbook at its next capture." };
const BUILD = { readBy: "Read by the model in every build of the fact index of every handbook.", reaches: "A change reaches every handbook at its next build." };
const SENTENCES = "Only for the sentences check of the addition, which no capture turns on.";

const GCONTEXT_GROUPS = {
  reader: { id: "session-read", title: "A session is read", order: 1, step: "Read", decides: "Decides what the model sees of a session, and where a session starts and ends." },
  preanalyse: { id: "preanalyse", title: "Preanalyse", order: 2, step: "Preanalyse", decides: "Decides what happened in a session, its topic, changes, and findings." },
  extraction: { id: "capture-extraction", title: "Capture, step 1: the extraction", order: 3, step: "Extraction", decides: "Decides which pieces a session gives, and what it drops." },
  addition: { id: "capture-addition", title: "Capture, step 2: the addition", order: 4, step: "Addition", decides: "Decides the changes to the files of the handbook." },
  build: { id: "fact-index", title: "The fact index", order: 5, step: "Build", decides: "Decides the facts of the index that a capture searches." },
  setup: { id: "new-handbook", title: "Setup of a new handbook", order: 6, step: "Setup", decides: "Decides what a new handbook starts with, and what the agent of the project loads." },
  review: { id: "capture-review", title: "Review a capture", order: 8, step: "Review", decides: "Explains selected text and proposes a rule change after a click." },
  model: { id: "model-runner", title: "The model runner", order: 7, step: "Model runner", decides: "Decides the form of every answer, and the retry when an answer is not valid." },
} satisfies Record<string, TextGroup>;

const ADDITION_PARTS = new Set([
  "addition-operations", "addition-operation-fact", "addition-operation-file-facts", "addition-ask", "addition-asked-files",
  "addition-intro", "addition-intro-whole", "addition-group-answer", "addition-group-answer-sentences", "addition-verdicts", "addition-sentences",
]);

function gcontextGroup(id: string): TextGroup {
  if (id.startsWith("load-")) return GCONTEXT_GROUPS.setup;
  if (id.startsWith("review-")) return GCONTEXT_GROUPS.review;
  if (id.startsWith("reader-")) return GCONTEXT_GROUPS.reader;
  if (id === "preanalyse-prompt") return GCONTEXT_GROUPS.preanalyse;
  if (id.startsWith("extraction-")) return GCONTEXT_GROUPS.extraction;
  if (id.startsWith("addition-")) return GCONTEXT_GROUPS.addition;
  if (id === "build" || id === "build-lines") return GCONTEXT_GROUPS.build;
  if (id === "json-schema" || id === "json-retry") return GCONTEXT_GROUPS.model;
  return GCONTEXT_GROUPS.setup;
}

// The prompt files of gcontext, in the order of a capture, then the build and the readers: [id, title, path, readBy,
// reaches, note]. Each one is a markdown entry.
const PROMPTS: [string, string, string, { readBy: string; reaches: string }, string?][] = [
  ["review-explain", "Explain selected text", "src/gateway/review/explain.md", { readBy: "Read by the model when the developer clicks Ask in the Why column of a capture.", reaches: "A change reaches every handbook at its next explanation request." }, "The default instructions. The Why column shows them in an editable field. An edit there changes one call only."],
  ["review-propose", "Propose a rule change", "src/gateway/review/propose.md", { readBy: "Read by the model when the developer asks for a rule change.", reaches: "A change reaches every handbook at its next rule proposal." }, "The default instructions. The Why column shows them in an editable field. An edit there changes one call only."],
  ["review-explain-fixed", "Explain selected text: the fixed part", "src/gateway/review/explain-fixed.md", { readBy: "Read by the model after the instructions of explain.md, at each Ask why.", reaches: "A change reaches every handbook at its next explanation request." }, "The answer format and the saved evidence. The Why column shows this part read only."],
  ["review-propose-fixed", "Propose a rule change: the fixed part", "src/gateway/review/propose-fixed.md", { readBy: "Read by the model after the instructions of propose.md, at each rule proposal.", reaches: "A change reaches every handbook at its next rule proposal." }, "The answer format and the input. The Why column shows this part read only."],
  ["extraction-prompt", "Extraction prompt", "src/gateway/extraction/prompt.md", { readBy: "Read by the model in every capture of every handbook.", reaches: CAPTURE }],
  ["extraction-gcontext-rules", "The rules of gcontext", "src/gateway/extraction/gcontext-rules.md", { readBy: "Read by the model in every capture of every handbook.", reaches: CAPTURE },
    "Its lines go first into the drop lines of every extraction. No rules.md can remove them: gcontext refuses a line of rules.md with the same ID. Its sentences go into the extraction prompt."],
  ["extraction-context", "Earlier messages", "src/gateway/extraction/context.md", { readBy: "Read by the model when a capture has earlier messages for context.", reaches: CAPTURE }],
  ["preanalyse-context", "Earlier messages for Preanalyse", "src/gateway/preanalyse/context.md", { readBy: "Read by the model when Preanalyse has earlier messages for context.", reaches: "A change reaches the next Preanalyse with earlier context." }],
  ["extraction-correction", "Extraction correction", "src/gateway/extraction/correction.md",
    { readBy: "Read by the model in a capture when the answer of the extraction is not valid.", reaches: CAPTURE }],
  ["json-schema", "Answer schema line", "src/models/json-schema.md",
    { readBy: "Read by the model in every capture of every handbook, after the extraction prompt.", reaches: CAPTURE }],
  ["json-retry", "Answer retry", "src/models/json-retry.md",
    { readBy: "Read by the model in a capture when the answer of the extraction is not JSON.", reaches: CAPTURE }],
  ["addition-group", "Addition prompt: a group of pieces", "src/gateway/proposal/addition-group.md", GROUPED],
  ["addition-operations", "Addition prompt: the operations", "src/gateway/proposal/addition-operations.md",
    { readBy: "Read by the model in every capture of every handbook, in the addition prompt.", reaches: CAPTURE }],
  ["addition-operation-fact", "Addition prompt: the fact of an operation", "src/gateway/proposal/addition-operation-fact.md",
    { readBy: "Read by the model in the addition prompt of one piece only.", reaches: CAPTURE }],
  ["addition-operation-file-facts", "Addition prompt: the facts of a new file", "src/gateway/proposal/addition-operation-file-facts.md",
    { readBy: "Read by the model in the addition prompt of one piece only.", reaches: CAPTURE }],
  ["addition-ask", "Addition prompt: the request for files", "src/gateway/proposal/addition-ask.md",
    { readBy: "Read by the model in the first addition call of every capture.", reaches: CAPTURE }],
  ["addition-asked-files", "Addition prompt: the files asked for", "src/gateway/proposal/addition-asked-files.md",
    { readBy: "Read by the model in a capture when the addition asked for the full text of files.", reaches: CAPTURE }],
  ["addition-intro", "Addition prompt: the intro of the view", "src/gateway/facts/addition-intro.md",
    { readBy: "Read by the model in every capture of every handbook, in the addition prompt.", reaches: CAPTURE }],
  ["addition-intro-whole", "Addition prompt: the default intro", "src/gateway/proposal/addition-intro-whole.md", UNUSED,
    "The default of the code. The calls pass the intro of src/gateway/facts/addition-intro.md."],
  ["addition-group-answer", "Addition prompt: the answer form of a group", "src/gateway/proposal/addition-group-answer.md", GROUPED],
  ["addition-group-answer-sentences", "Addition prompt: the answer form with sentences", "src/gateway/proposal/addition-group-answer-sentences.md", UNUSED, SENTENCES],
  ["addition-verdicts", "Addition prompt: the verdicts", "src/gateway/proposal/addition-verdicts.md", UNUSED, SENTENCES],
  ["addition-sentences", "Addition prompt: the second call for the sentences", "src/gateway/proposal/addition-sentences.md", UNUSED, SENTENCES],
  ["addition-contribution", "Addition prompt: one piece", "src/gateway/proposal/addition-contribution.md",
    { readBy: "Read by the model in every capture of a handbook with grouped false, and when the answer for a group is not JSON.", reaches: CAPTURE }],
  ["preanalyse-prompt", "Preanalyse prompt", "src/gateway/preanalyse/prompt.md",
    { readBy: "Read by the model in every Preanalyse of every handbook.", reaches: "A change reaches every handbook at its next Preanalyse." }],
  ["build", "Build prompt", "src/gateway/facts/build.md", BUILD, "For the files that the build reads whole."],
  ["build-lines", "Build prompt: changed lines", "src/gateway/facts/build-lines.md", BUILD, "For the lines that changed since the last build."],
  ["reader-claude-code-about", "Reader claude-code: the description of a session", "src/readers/claude-code/conversation-about.md",
    { readBy: "Read by the model in every capture of a handbook with the reader claude-code, as the description of the session.",
      reaches: "A change reaches every such handbook at its next capture." }, "The Preanalyse reads it too."],
  ["reader-package-about", "Reader package: the description of a session", "src/readers/package/about.md",
    { readBy: "Read by the model in every capture of a handbook with the reader package, as the description of the session.",
      reaches: "A change reaches every such handbook at its next capture." }, "The Preanalyse reads it too."],
  ["reader-claude-code-cut-about", "Reader claude-code: the description of a session of the old cut reader", "src/readers/claude-code/about.md",
    { readBy: "Read by the model when a capture of the old cut reader, claude-code/2, runs again.", reaches: "A change reaches the next such capture." }],
  // The two load texts as files, with their blanks, for How it works of the Rules page. The entry load-block below is the
  // filled block.
  ["load-block-file", "Load block: the file", "src/cli/load-block.md",
    { readBy: "Written into AGENTS.md of the project for older local handbooks, for Codex. For a package handbook, also into CLAUDE.md.", reaches: "A change reaches new handbooks only." }],
  ["load-setup-line", "Setup line", "src/cli/load-setup.md",
    { readBy: "Read by the agent of the project while the handbook is new: in the load block, and in the start text through setup.md.",
      reaches: "The AGENTS.md block at the next init; the start text at the next session." }],
];

// The general texts: the same list for every handbook.
export async function gcontextTexts(): Promise<TextEntry[]> {
  const at = (path: string) => join(REPO, path);
  const starter = at("templates/handbook");
  return Promise.all([
    ...PROMPTS.map(([id, title, path, lines, note]) => fileEntry({
      id, title, ...lines, group: gcontextGroup(id), ...(ADDITION_PARTS.has(id) && { parent: "addition-group" }), ...(note && { note }),
    }, at(path), "markdown")),
    // The package holds no source files.
    ...(BUNDLE ? [] : [fileEntry({ id: "reader-claude-code", title: "Reader claude-code", readBy: "Runs in every capture of a handbook with the reader claude-code.",
      reaches: "A change reaches every such handbook at its next capture.",
      group: GCONTEXT_GROUPS.reader,
      note: "Each conversation has one row, for as long as it lasts. No time decides when it is ready: each capture takes the messages after the last capture." },
      at("src/readers/claude-code/conversation.ts"))]),
    fileEntry({ id: "template-rules", title: "Default rules", ...TEMPLATE, group: GCONTEXT_GROUPS.setup }, at("templates/rules.md")),
    ...filesOf(starter).map((path) => fileEntry({ id: `template-handbook:${path}`, title: `Starter handbook: ${path}`, ...TEMPLATE, group: GCONTEXT_GROUPS.setup }, join(starter, path))),
    fileEntry({ id: "seed-skill", title: "Seed skill", readBy: "Read by the coding agent of the developer when it fills a new handbook.",
      reaches: "A change reaches the next seed only.", group: GCONTEXT_GROUPS.setup }, at("skills/gcontext-seed/SKILL.md")),
    fileEntry({ id: "load-start", title: "Start text", readBy: "Read by the Claude Code agent of the project at each start, resume, clear, and compaction, from the start hook.",
      reaches: "A change reaches the next session of every Claude Code handbook with the hooks.", group: GCONTEXT_GROUPS.setup,
      note: "native.ts of src/readers/claude-code/load/ fills it: the name, the handbook folder, the setup line of setup.md while the root index.md holds a {{...}} blank, and the root index.md." },
      at("src/readers/claude-code/load/context.md")),
    fileEntry({ id: "load-setup-start", title: "Setup line of the start text", readBy: "Read by the Claude Code agent of the project while the handbook is new.",
      reaches: "A change reaches the next session of every new Claude Code handbook.", group: GCONTEXT_GROUPS.setup,
      note: "It wraps the setup line of src/cli/load-setup.md, the same line as the AGENTS.md block." }, at("src/readers/claude-code/load/setup.md")),
    fileEntry({ id: "load-guard", title: "Guard reason", readBy: "Read by the user in the Claude Code permission prompt when a file tool writes into the handbook.",
      reaches: "A change reaches the next guard prompt of every Claude Code handbook with the hooks.", group: GCONTEXT_GROUPS.setup },
      at("src/readers/claude-code/load/guard.md")),
    Promise.resolve<TextEntry>({ id: "load-block", title: "Load block", path: at("src/cli/load-block.md"), kind: "markdown",
      text: loadBlock("<handbook folder>", false, at("skills/gcontext-seed/SKILL.md")),
      readBy: "Written into AGENTS.md of the project for older local handbooks, for Codex. For a package handbook, also into CLAUDE.md.", reaches: "A change reaches new handbooks only.",
      group: GCONTEXT_GROUPS.setup,
      note: "loadBlock() of src/cli/init.ts fills this file. A Claude Code handbook gets no CLAUDE.md block: the start hook loads it. When the handbook is inside the project, the path is relative to the project, for example handbook/index.md. The last line is the setup line of src/cli/load-setup.md: init writes it only while the root index.md of the handbook holds a {{...}} blank, and the seed skill removes it." }),
  ]);
}

// ---------- one handbook ----------

const HANDBOOK_GROUPS = {
  rules: { id: "rules", title: "The rules", order: 1, step: "Rules", decides: "Decides what a capture of this handbook keeps and drops, and how it writes." },
  settings: { id: "settings", title: "The settings", order: 2, step: "Settings", decides: "Decides the handbook folder, the reader, the model, and the start time." },
  guides: { id: "guides", title: "The guides of the folders", order: 3, step: "Guides", decides: "Decides what each folder holds and where new information goes." },
  loads: { id: "agent-loads", title: "What the agent loads", order: 4, step: "Load", decides: "Decides what the agent gets at the start of a session of the project." },
} satisfies Record<string, TextGroup>;

const PROJECT = { readBy: "Read by the agent at the start of each session of the project.", reaches: "A change reaches the next session of this project.", group: HANDBOOK_GROUPS.loads };
const GUIDE = { readBy: "Read by the agent in its sessions, by the seed, and by the model in the addition of a capture.",
  reaches: "A change reaches this handbook at the next session and the next capture.", group: HANDBOOK_GROUPS.guides };
const RULES = { readBy: "Read by the model in every capture of this handbook.",
  reaches: "A change reaches this handbook at its next capture. No build is needed.", group: HANDBOOK_GROUPS.rules };

// rules.md as the parts that drive a capture. The first part shows the file path. The raw file stays last. If the parser
// refuses the file, the page shows its message and the raw file instead of parts that might be wrong.
async function rulesEntries(path: string): Promise<TextEntry[]> {
  const raw = await fileEntry({ id: "rules-raw", title: "The raw text", ...RULES }, path, "markdown");
  if (raw.missing) return [raw];
  try {
    const parsed = parseRules(raw.text);
    const lines = (values: { id: string; text: string }[]) => values.length
      ? values.map((line) => `${line.id}: ${line.text}`).join("\n") : "None.";
    const part = (id: string, title: string, text: string, first = false): TextEntry => ({
      id, title, text: text || "None.", path: first ? path : "", kind: "markdown", ...RULES,
    });
    return [
      part("rules-purpose", "The purpose", parsed.purpose, true),
      part("rules-keep", "The keep lines", lines(parsed.keep)),
      part("rules-drop", "The drop lines", lines(parsed.ban)),
      part("rules-writing", "The writing text", parsed.writing),
      { ...raw, path: "" },
    ];
  } catch (error) {
    return [
      { id: "rules-error", title: "The rules could not be split", path, kind: "markdown", text: message(error), ...RULES },
      { ...raw, path: "" },
    ];
  }
}

// The load block of one project file: the text between the markers. A file or a block that is absent is missing.
async function blockEntry(id: string, file: string): Promise<TextEntry> {
  const about = { id, title: `Load block in ${file.split("/").pop()}`, path: file, kind: "markdown" as const, ...PROJECT };
  let text = "";
  try { text = await readFile(file, "utf8"); } catch { /* No file: no block. */ }
  const begin = text.indexOf(BEGIN);
  const end = begin === -1 ? -1 : text.indexOf(END, begin);
  if (end === -1) return { ...about, text: "", missing: true, note: "no gcontext block" };
  return { ...about, text: text.slice(begin + BEGIN.length, end).replace(/^\n/, "").replace(/\n$/, "") };
}

// The texts of one handbook: rules.md and settings.json of the state folder, the index.md guides of the handbook folder,
// and, for the reader claude-code, the load blocks and the handbook skill of the project. A settings.json that does not
// read gives only the first two entries, with its error as the note of settings.json.
export async function handbookTexts(instance: string): Promise<TextEntry[]> {
  const state = instancePaths(instance);
  const settingsEntry = await fileEntry({ id: "settings", title: "settings.json", readBy: "Read by every gcontext command and by the viewer, for this handbook.",
    reaches: "A change reaches the next command.", group: HANDBOOK_GROUPS.settings }, state.settings, "json");
  const entries = [...await rulesEntries(state.rules), settingsEntry];
  let settings: ReturnType<typeof readSettings>;
  try { settings = readSettings(instance); } catch (error) {
    if (!settingsEntry.missing) settingsEntry.note = message(error);
    return entries;
  }

  // The guides that the gateway reads: the root index.md, always, then the index.md of each folder that is not excluded.
  const handbook = resolve(settings.handbook);
  let guides: string[] = [];
  try {
    guides = included({ handbook, exclude: settings.exclude, protect: settings.protect, model: settings.model })
      .filter((path) => path.endsWith("/index.md")).sort(byFolder);
  } catch { /* No handbook folder: the root guide shows as not found. */ }
  for (const path of [...new Set(["index.md", ...guides])]) entries.push(await fileEntry({ id: `guide:${path}`, title: `Guide: ${path}`, ...GUIDE }, join(handbook, path), "markdown"));

  // A handbook with a Claude Code agent file is on a server: the project folder and its files are on the machine of the
  // agent. An agent of another client (curl, a script) sends text only. A broken agent file may be a Claude Code agent.
  const agents = handbookAgents(instance);
  if (settings.reader.name === "claude-code" && !agents.agents.some(hasClaudeCodeReader) && !agents.broken.length) {
    const project = settings.reader.project;
    entries.push(await blockEntry("load-claude", join(project, "CLAUDE.md")), await blockEntry("load-agents", join(project, "AGENTS.md")));
    const skill = join(project, ".claude", "skills", "handbook", "SKILL.md");
    entries.push(await fileEntry({ id: "handbook-skill", title: "Handbook skill", ...PROJECT }, skill, "markdown"));
  }
  return entries;
}
