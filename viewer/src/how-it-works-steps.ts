// The tab How it works of the Rules page: the steps of the loop, their words, the
// texts that each step shows, and the blanks of those texts. The words come from the approved mockup. The
// texts come from the files, through the server action gcontext-texts (viewer/server/texts.ts): a text is the ID of its
// entry there, and file is its path in the repo. handbook/development/text-changes/index.md has the same files.
//
// Only the texts that a call reads show here (failure 19). Read by no call today, so not here: the four files
// addition-intro-whole.md (the calls pass facts/addition-intro.md), addition-group-answer-sentences.md,
// addition-verdicts.md, and addition-sentences.md (only with the sentences check, which no capture turns on).
// src/readers/claude-code/load/focus.md is not here either: it is the heading of the read status for the user, and no
// model or agent reads it.

// A blank {{name}} of a text, and how the page shows it.
// - yours: your rules. It shows open in place, in the accent. A click closes it.
// - part: a part of gcontext. It shows closed, and a click opens it in place.
// - data: a value that code fills, such as the session. A dashed mark.
// - value: a known value, such as the handbook name. It shows as the value.
// fill: what a blank of yours shows. text: the text of gcontext that a part shows. note: a line under it. inline: the
// open blank stays in the line of text. slots: the blanks of the text that it shows.
export type SlotKind = "yours" | "part" | "data" | "value";
export type Fill = "brief" | "keep" | "ban" | "writing" | "guide" | "gcontext-rules";
export type Value = "name" | "handbook" | "guide-path" | "none";
export type Text = { id: string; file: string };
export type Slot = { label: string; kind: SlotKind; fill?: Fill; text?: Text; note?: string; src?: string; inline?: boolean; value?: Value; slots?: Slots };
export type Slots = Record<string, Slot>;
export type Also = { when: string; text: Text; slots?: Slots };
export type StepId = "setup" | "load" | "session" | "preanalyse" | "extraction" | "proposal" | "review" | "index";
// reads: each thing the step reads. With a target, it is your rules: a button that goes to the key of its blank.
export type Step = {
  id: StepId; name: string; once?: boolean; yours?: boolean; optional?: boolean; call?: boolean;
  does: string; reads: [string, string?][]; result: string[]; calls: string[];
  doc?: { text: Text; slots?: Slots }; input?: [string, Slot][]; also?: Also[];
};
export type ReviewDoc = { id: "explain" | "propose"; title: string; main: Text; fixed: Text; slots: Slots };

const t = (id: string, file: string): Text => ({ id, file });
export const TEXTS = {
  rulesTemplate: t("template-rules", "templates/rules.md"),
  starter: t("template-handbook:index.md", "templates/handbook/index.md"),
  seed: t("seed-skill", "skills/gcontext-seed/SKILL.md"),
  start: t("load-start", "src/readers/claude-code/load/context.md"),
  startSetup: t("load-setup-start", "src/readers/claude-code/load/setup.md"),
  setupLine: t("load-setup-line", "src/cli/load-setup.md"),
  block: t("load-block-file", "src/cli/load-block.md"),
  guard: t("load-guard", "src/readers/claude-code/load/guard.md"),
  claudeAbout: t("reader-claude-code-about", "src/readers/claude-code/conversation-about.md"),
  cutAbout: t("reader-claude-code-cut-about", "src/readers/claude-code/about.md"),
  packageAbout: t("reader-package-about", "src/readers/package/about.md"),
  preanalyse: t("preanalyse-prompt", "src/gateway/preanalyse/prompt.md"),
  preanalyseContext: t("preanalyse-context", "src/gateway/preanalyse/context.md"),
  extraction: t("extraction-prompt", "src/gateway/extraction/prompt.md"),
  gcontextRules: t("extraction-gcontext-rules", "src/gateway/extraction/gcontext-rules.md"),
  correction: t("extraction-correction", "src/gateway/extraction/correction.md"),
  extractionContext: t("extraction-context", "src/gateway/extraction/context.md"),
  schema: t("json-schema", "src/models/json-schema.md"),
  retry: t("json-retry", "src/models/json-retry.md"),
  group: t("addition-group", "src/gateway/proposal/addition-group.md"),
  intro: t("addition-intro", "src/gateway/facts/addition-intro.md"),
  groupAnswer: t("addition-group-answer", "src/gateway/proposal/addition-group-answer.md"),
  operations: t("addition-operations", "src/gateway/proposal/addition-operations.md"),
  operationFact: t("addition-operation-fact", "src/gateway/proposal/addition-operation-fact.md"),
  operationFileFacts: t("addition-operation-file-facts", "src/gateway/proposal/addition-operation-file-facts.md"),
  ask: t("addition-ask", "src/gateway/proposal/addition-ask.md"),
  askedFiles: t("addition-asked-files", "src/gateway/proposal/addition-asked-files.md"),
  contribution: t("addition-contribution", "src/gateway/proposal/addition-contribution.md"),
  explain: t("review-explain", "src/gateway/review/explain.md"),
  explainFixed: t("review-explain-fixed", "src/gateway/review/explain-fixed.md"),
  propose: t("review-propose", "src/gateway/review/propose.md"),
  proposeFixed: t("review-propose-fixed", "src/gateway/review/propose-fixed.md"),
  build: t("build", "src/gateway/facts/build.md"),
  buildLines: t("build-lines", "src/gateway/facts/build-lines.md"),
} satisfies Record<string, Text>;

const ONE_PIECE = "Only in the prompt of one piece. The prompt of a group leaves it empty.";
const setupLine: Slot = { label: "the setup line, while the handbook is new", kind: "part", text: TEXTS.setupLine, slots: { skill: { label: "the path of the seed skill", kind: "data" } } };
const rootGuide: Slot = { label: "Your root guide", kind: "yours", fill: "guide", src: "index.md" };

// The blanks of the prompt of a group. The Also texts of the Proposal step share them.
const PROPOSAL_SLOTS: Slots = {
  intro: { label: "What the view is", kind: "part", text: TEXTS.intro, inline: true },
  writing: { label: "Your Writing", kind: "yours", fill: "writing", inline: true },
  answer: { label: "The answer form", kind: "part", text: TEXTS.groupAnswer, inline: true },
  labels: { label: "the labels of the pieces", kind: "data" },
  operations: { label: "The operations", kind: "part", text: TEXTS.operations, slots: {
    fact: { label: "the fact", kind: "part", text: TEXTS.operationFact, note: ONE_PIECE, inline: true },
    "file-facts": { label: "the facts of the file", kind: "part", text: TEXTS.operationFileFacts, note: ONE_PIECE, inline: true },
  } },
  ask: { label: "Ask for a full file", kind: "part", text: TEXTS.ask },
  view: { label: "Your folder guides, and the facts close to each piece", kind: "yours", note: "The index.md of each folder in full. Then the files with close facts, as their headings and those lines." },
  pieces: { label: "The pieces of the extraction", kind: "data" },
};

// The steps for one reader of settings.json. claude-code: the start hook gives the start text, and the reader reads the
// Claude Code records. package: gcontext init writes the load block into CLAUDE.md and AGENTS.md, and the integration of
// the agent sends each session as a package. Any other reader name gets the steps of claude-code.
export function stepsFor(reader: string): Step[] {
  const pack = reader === "package";
  const about: Slot = { label: "How the model sees a session", kind: "part", text: pack ? TEXTS.packageAbout : TEXTS.claudeAbout };
  const load: Step = pack ? {
    id: "load", name: "Load", yours: true,
    does: "At each session start, the agent reads the gcontext block of CLAUDE.md and AGENTS.md. In CLAUDE.md, the block loads your root guide.",
    reads: [["Your root guide", "load:index"]], result: ["The agent knows the handbook"],
    calls: ["No model call.", "The agent opens the other files with its own tools."],
    doc: { text: TEXTS.block, slots: { at: { label: "@ in CLAUDE.md, nothing in AGENTS.md", kind: "data" }, index: rootGuide, setup: setupLine } },
  } : {
    id: "load", name: "Load", yours: true,
    does: "At each session start, the agent gets the rules of use and your root guide.",
    reads: [["Your root guide", "load:snippets"]], result: ["The agent knows the handbook"],
    calls: ["No model call.", "The agent opens the other files with its own tools."],
    doc: { text: TEXTS.start, slots: {
      name: { label: "the handbook name", kind: "value", value: "name" }, handbook: { label: "the handbook folder", kind: "value", value: "handbook" },
      setup: { label: "the setup line, while the handbook is new", kind: "part", text: TEXTS.startSetup, slots: { line: setupLine } },
      snippets: rootGuide,
    } },
    also: [
      { when: "For Codex: the block in AGENTS.md", text: TEXTS.block, slots: { at: { label: "@", kind: "value", value: "none" }, index: { label: "the root guide", kind: "value", value: "guide-path" }, setup: setupLine } },
      { when: "When a file tool writes into the handbook", text: TEXTS.guard, slots: { path: { label: "the path of the file", kind: "data" }, name: { label: "the handbook name", kind: "value", value: "name" } } },
    ],
  };
  const session: Step = pack ? {
    id: "session", name: "Session",
    does: "The agent works. Its integration sends the session to the inbox of the handbook, as one package.",
    reads: [["The session packages in the inbox"]], result: ["The session, as numbered parts"], calls: ["No model call."],
    doc: { text: TEXTS.packageAbout },
  } : {
    id: "session", name: "Session",
    does: "The agent works. gcontext reads the record of the session.",
    reads: [["The Claude Code records of the project"]], result: ["The session, as numbered parts"], calls: ["No model call."],
    doc: { text: TEXTS.claudeAbout },
    also: [{ when: "When a capture of the old cut reader runs again", text: TEXTS.cutAbout }],
  };
  return [
    {
      id: "setup", name: "Setup", once: true,
      does: "When you create a handbook in the viewer. A new handbook starts from these texts.",
      reads: [["The project"]], result: ["rules.md", "The starter handbook"],
      calls: ["No model call.", "A change here reaches new handbooks only."],
      doc: { text: TEXTS.rulesTemplate, slots: { name: { label: "the handbook name", kind: "data" } } },
      also: [
        { when: "The starter handbook", text: TEXTS.starter, slots: { name: { label: "the handbook name", kind: "data" } } },
        { when: "When the agent sets up a new handbook", text: TEXTS.seed },
      ],
    },
    load,
    session,
    {
      id: "preanalyse", name: "Preanalyse", optional: true, call: true,
      does: "What happened in the session, so you can choose what to capture. It decides nothing.",
      reads: [["The session only"]], result: ["What happened", "Topic", "Changes", "Research"],
      calls: ["1 call, when you press Preanalyse."],
      doc: { text: TEXTS.preanalyse, slots: { about } },
      also: [{ when: "When the session continues", text: TEXTS.preanalyseContext }],
    },
    {
      id: "extraction", name: "Extraction", yours: true, call: true,
      does: "The model reads the session and your rules. It gives the pieces to keep and the items it drops.",
      reads: [["Purpose, Keep, Drop, Rules", "extraction:input:brief"], ["Your folder guides", "extraction:input:index"], ["The session"]],
      result: ["Pieces, each with its keep line", "Dropped items, each with its drop line"],
      calls: ["1 call.", "1 more when the answer is not valid."],
      doc: { text: TEXTS.extraction, slots: { about, "gcontext-rules": { label: "The rules of gcontext", kind: "part", fill: "gcontext-rules", text: TEXTS.gcontextRules } } },
      input: [
        ["brief", { label: "Your rules, without Writing", kind: "yours", fill: "brief", src: "brief" }],
        ["keep", { label: "Your Keep lines", kind: "yours", fill: "keep", src: "keep" }],
        ["ban", { label: "The lines of gcontext, then your Drop lines", kind: "yours", fill: "ban", src: "ban" }],
        ["index", { label: "Your folder guides", kind: "yours", note: "The index.md of each folder of the handbook.", src: "index" }],
        ["sessionReads", { label: "The handbook files that the session read", kind: "data" }],
        ["source", { label: "The session", kind: "data" }],
      ],
      also: [
        { when: "When the answer is not valid", text: TEXTS.correction, slots: { request: { label: "the request again", kind: "data" }, error: { label: "what is not valid", kind: "data" } } },
        { when: "When the session continues", text: TEXTS.extractionContext },
        { when: "At the end of the call: the answer format", text: TEXTS.schema, slots: { schema: { label: "the answer schema", kind: "data" } } },
        { when: "When the answer is not JSON", text: TEXTS.retry, slots: { prompt: { label: "the prompt again", kind: "data" }, answer: { label: "the answer", kind: "data" } } },
      ],
    },
    {
      id: "proposal", name: "Proposal", yours: true, call: true,
      does: "The model adds the pieces to the handbook, in the right place. Nothing changes before Accept.",
      reads: [["Writing", "proposal:writing"], ["Your folder guides", "proposal:view"], ["The pieces"], ["The facts close to each piece"]],
      result: ["The changes to the files"],
      calls: ["1 call for each group of pieces."],
      doc: { text: TEXTS.group, slots: PROPOSAL_SLOTS },
      also: [
        { when: "When the model asks for a full file", text: TEXTS.askedFiles, slots: { files: { label: "the files that the model asked for", kind: "data" } } },
        { when: "When the answer for a group is not JSON: one piece at a time", text: TEXTS.contribution, slots: { contribution: { label: "The piece", kind: "data" } } },
      ],
    },
    {
      id: "review", name: "Review",
      does: "You accept or reject. You can ask why a part is there, or ask for a rule change.",
      reads: [["The text you select"], ["The saved evidence of the capture"], ["Your rules, for a rule change", "review:propose:fixed/input"]],
      result: ["An answer", "A new rule text, that you save or not"],
      calls: ["1 call each time you send.", "You edit the prompt before each call."],
    },
    {
      id: "index", name: "Fact index", call: true,
      does: "Accept writes the files and updates the fact index. The next proposal finds the close facts in it.",
      reads: [["The files of the handbook"]], result: ["One entry for each line of information, made by code"],
      calls: ["No model call.", "With \"factIndex\": \"claude\" in settings.json: 1 call for each folder that changed, with the prompt below."],
      doc: { text: TEXTS.build, slots: { index: { label: "the index.md of the folder", kind: "data" }, files: { label: "the files of the folder", kind: "data" } } },
      also: [{ when: "For the lines that changed", text: TEXTS.buildLines, slots: { index: { label: "the index.md of the folder", kind: "data" }, files: { label: "the changed lines of the files", kind: "data" } } }],
    },
  ];
}

// The two prompts of the Review step. You edit the first part before each call. The fixed part follows it.
export const REVIEW_DOCS: ReviewDoc[] = [
  { id: "explain", title: "Ask why", main: TEXTS.explain, fixed: TEXTS.explainFixed, slots: { evidence: { label: "The saved evidence", kind: "data" } } },
  { id: "propose", title: "Rule change", main: TEXTS.propose, fixed: TEXTS.proposeFixed, slots: { input: { label: "Your comment, your rules, and the editable targets", kind: "yours" } } },
];

// The slots of an Also text: its own, and for the Proposal step the blanks of the prompt of a group too.
export const alsoSlots = (step: Step, item: Also): Slots => step.id === "proposal" ? { ...PROPOSAL_SLOTS, ...item.slots } : item.slots ?? {};

// Every text that How it works shows for this reader, once each, in the order of the steps.
export function shownTexts(reader: string): Text[] {
  const out = new Map<string, Text>();
  const add = (text: Text | undefined) => { if (text) out.set(text.file, text); };
  const walk = (slots: Slots | undefined) => { for (const slot of Object.values(slots ?? {})) { add(slot.text); walk(slot.slots); } };
  for (const step of stepsFor(reader)) {
    add(step.doc?.text); walk(step.doc?.slots);
    for (const [, slot] of step.input ?? []) { add(slot.text); walk(slot.slots); }
    for (const item of step.also ?? []) { add(item.text); walk(alsoSlots(step, item)); }
    if (step.id === "review") for (const doc of REVIEW_DOCS) { add(doc.main); add(doc.fixed); walk(doc.slots); }
  }
  return [...out.values()];
}
