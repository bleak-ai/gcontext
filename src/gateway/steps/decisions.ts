// The Jev questions of the steps capture: the calls with
// their batches and records, the answer checks, the low-confidence guard, the guide reduction, the sentence split, and
// the Compare and Place questions. Ported from expanded.ts of the private decisions bench (the final configuration of the
// experiment), without the bench scaffolding.
//
// The ways it can fail, written before the code:
//  1. A request has more than 32 questions: Jev refuses it. ask splits the questions into batches of 32 and joins the
//     answers in the order of the questions.
//  2. An answer is missing, repeated, or outside its options: checkedAnswers throws, and no step uses a partial answer.
//  3. A near tie becomes a silent keep or drop: guardedSelect turns a keep or drop below 0.3 confidence into defer.
//     An answer with no confidence throws.
//  4. A record of a call holds the key: the records hold the request and the reply only. The key is only in jev.ts.
//  5. The user stops the capture: ask throws CaptureStopped before the next call, as the model calls do.
//  6. A guide section that the reduction leaves out is lost without a notice: each omitted section keeps its heading and
//     the line "[Guide section omitted.]", and Compare asks again with the full guides on need-context.
//  7. The sentence split loses text: sentenceSpans throws when the joined sentences differ from the passage.
//  8. A question has more than 255 options (Place on a handbook with many folders): placeQuestions answers null, and the
//     caller makes the group pending with the reason. No call is made.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { jevDecide, jevTokens, type ChoiceQuestion, type DecisionAnswer, type DecisionRequest, type DecisionResult } from "../../models/jev.js";
import { promptFile } from "../prompt.js";
import { callSpan } from "../timings.js";
import { CaptureStopped, USER_STOP, stoppedByUser } from "../extraction/trace.js";

// The most questions of one Jev request.
export const MAX_QUESTIONS = 32;
const MAX_OPTIONS = 255;
// The Jev requests that run at the same time in one ask.
const PARALLEL = 4;

// One source passage as the steps see it. index: the index of the part in the source. id: p<index>, or p<index>.<n> for
// sentence n of a deferred part. parentIndex and spanOrder: set on a sentence.
// before: the agent message before a user answer, only to understand it (the shortlist, failure 17 of shortlist/run.ts).
export type Passage = { id: string; index: number; kind: string; text: string; at?: string; origin: string; parentIndex?: number; spanOrder?: number; before?: string };
export type Rules = { handbookRules: string; globalRules: string };

// The form of a passage in a Jev request: as the experiment sent it, with no id.
export const shown = (passage: Passage) => {
  const { id: _, ...rest } = passage;
  return rest;
};

// ---------- the calls ----------

export type JevCall = { phase: string; questions: number; milliseconds: number; tokens: number; model: string; provider: string; file: string };
// folder: where the records of the calls go (jev-calls/). signal: the stop of the user.
export type JevLog = { folder: string; calls: JevCall[]; signal?: AbortSignal; next: number };
export const jevLog = (folder: string, signal?: AbortSignal): JevLog => ({ folder, calls: [], next: 1, ...(signal && { signal }) });
export const jevTotals = (log: JevLog) => ({
  calls: log.calls.length, tokens: log.calls.reduce((sum, call) => sum + call.tokens, 0), milliseconds: log.calls.reduce((sum, call) => sum + call.milliseconds, 0),
});

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "call";

// The answers of one request, checked: each question has one answer, with a choice of its options.
export function checkedAnswers(questions: ChoiceQuestion[], result: Pick<DecisionResult, "answers">): Map<string, DecisionAnswer> {
  if (result.answers.length !== questions.length || new Set(result.answers.map((answer) => answer.id)).size !== result.answers.length) throw new Error("Decision answer coverage differs.");
  for (const question of questions) if (!question.options.includes(result.answers.find((answer) => answer.id === question.id)?.choice ?? "")) throw new Error("An answer is absent or outside its choices.");
  return new Map(result.answers.map((answer) => [answer.id, answer]));
}

// One request of a batch: the call, its record in jev-calls/, and its call span in timings.json.
async function one(log: JevLog, phase: string, request: DecisionRequest): Promise<Map<string, DecisionAnswer>> {
  if (stoppedByUser(log.signal)) throw new CaptureStopped(USER_STOP, phase);
  const file = join(log.folder, "jev-calls", `${String(log.next++).padStart(2, "0")}-${slug(phase)}.json`);
  mkdirSync(join(log.folder, "jev-calls"), { recursive: true });
  const save = (value: unknown) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
  save({ phase, state: "running", request });
  const end = callSpan({ label: `jev ${phase}`, prompt: JSON.stringify(request), cwd: log.folder, model: "jev", tools: [], format: "json" }, "jev");
  let result: DecisionResult;
  try {
    result = await jevDecide(request);
  } catch (error) {
    end(undefined, error);
    save({ phase, state: "failed", request, error: error instanceof Error ? error.message : String(error) });
    throw error;
  }
  const tokens = jevTokens(result.usage);
  const usage = (result.usage ?? {}) as Record<string, number>;
  end({
    answer: JSON.stringify(result.answers), error: null, model: result.model, seconds: result.milliseconds / 1000, turns: 0, tools: [],
    tokens: { input: Number(usage.input_tokens) || 0, cache_write: 0, cache_read: 0, output: Number(usage.output_tokens) || 0, thinking: 0 },
    usage: result.usage as Record<string, unknown> ?? null, events: [],
  });
  save({ phase, state: "done", request, reply: result });
  log.calls.push({ phase, questions: request.questions.length, milliseconds: result.milliseconds, tokens, model: result.model, provider: result.provider, file });
  return checkedAnswers(request.questions, result);
}

// The questions with one state, in batches of MAX_QUESTIONS, up to PARALLEL at a time. The answers come back in one map.
export async function ask(log: JevLog, phase: string, state: unknown, questions: ChoiceQuestion[]): Promise<Map<string, DecisionAnswer>> {
  if (!questions.length) return new Map();
  if (questions.some((question) => question.options.length > MAX_OPTIONS)) throw new Error(`${phase}: a question has more than ${MAX_OPTIONS} options. No call made.`);
  const requests: DecisionRequest[] = [];
  for (let at = 0; at < questions.length; at += MAX_QUESTIONS) requests.push({ state, questions: questions.slice(at, at + MAX_QUESTIONS) });
  return askEach(log, phase, requests);
}

// Requests that the caller packed, each with its own state (the Jev filter, steps/filter.ts), up to PARALLEL at a time.
// Each one goes through one: its record in jev-calls/ and its call span. The answers come back in one map.
export async function askEach(log: JevLog, phase: string, requests: DecisionRequest[]): Promise<Map<string, DecisionAnswer>> {
  const answers = new Map<string, DecisionAnswer>();
  let next = 0;
  const worker = async () => {
    while (next < requests.length) {
      const position = next++;
      const name = requests.length > 1 ? `${phase} ${position + 1} of ${requests.length}` : phase;
      for (const [id, answer] of await one(log, name, requests[position]!)) answers.set(id, answer);
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, requests.length) }, worker));
  return answers;
}

export const choiceOf = (answers: Map<string, DecisionAnswer>, id: string) => answers.get(id)?.choice;

// ---------- Select: the low-confidence guard and the sentences ----------

export const MINIMUM_CONFIDENCE = 0.3;
// The choices of Select after the guard: a keep or drop below MINIMUM_CONFIDENCE becomes defer. changed: the IDs it
// changed, with the choice and the confidence, for the reason that the capture shows.
export function guardedSelect(answers: Map<string, DecisionAnswer>) {
  const choices = new Map<string, string>(), changed = new Map<string, string>();
  for (const [id, answer] of answers) {
    if (typeof answer.confidence !== "number" || !Number.isFinite(answer.confidence)) throw new Error(`Select answer ${id} has no confidence.`);
    if (answer.choice !== "defer" && answer.confidence < MINIMUM_CONFIDENCE) {
      choices.set(id, "defer");
      changed.set(id, `low confidence (${answer.confidence.toFixed(2)}) for ${answer.choice}`);
    } else choices.set(id, answer.choice);
  }
  return { choices, changed };
}

// The sentences of one passage, as passages. The joined sentences are the passage text.
export function sentenceSpans(passage: Passage): Passage[] {
  const segments = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(passage.text)];
  if (segments.map((item) => item.segment).join("") !== passage.text) throw new Error("Sentence splitting lost source text.");
  return segments.map((item, order) => ({ ...passage, text: passage.text.slice(item.index, item.index + item.segment.length), origin: `${passage.origin}#${item.index}:${item.index + item.segment.length}`, spanOrder: order }));
}

// ---------- Compare and Place ----------

const COMPARE_OVERALL = promptFile(new URL("./compare-overall.md", import.meta.url));
const COMPARE_FILE = promptFile(new URL("./compare-file.md", import.meta.url));
const PLACE_FILE = promptFile(new URL("./place-file.md", import.meta.url));
const PLACE_NEW = promptFile(new URL("./place-new.md", import.meta.url));

export type Block = { path: string; body: string; block: string };
export const blocksOf = (text: string): Block[] => [...text.matchAll(/<file path="([^"]+)">\n([\s\S]*?)\n<\/file>/g)].map((match) => ({ path: match[1]!, body: match[2]!, block: match[0] }));

// The guide reduction of Compare: an index.md keeps its first part, its fact lines, its tables, its task lines, and its
// code blocks. Each other section keeps its heading and one line that says it is omitted. As in the experiment, the
// reduced view holds only the file blocks: the folder lines stay in the full view, which the retry gets.
export function compactGuides(text: string) {
  const blocks = blocksOf(text), changed: { path: string; before: number; after: number }[] = [];
  const view = blocks.map((block) => {
    if (posix.basename(block.path) !== "index.md") return block.block;
    const lines = block.body.split("\n"), firstSection = lines.findIndex((line) => /^#{2,6} /.test(line));
    if (firstSection < 0) return block.block;
    const sections = block.body.split(/(?=^#{2,6} )/m);
    const kept = sections.map((section, index) => index === 0 || /^e\d+: |^\s*\||^\s*[-*] \[[ xX]\]|^\s*(```|~~~)/m.test(section) ? section : section.split("\n")[0] + "\n[Guide section omitted.]\n").join("");
    if (kept === block.body) return block.block;
    const body = kept + "\n[Other guide prose is omitted. It can be requested before a decision.]";
    changed.push({ path: block.path, before: block.body.length, after: body.length });
    return `<file path="${block.path}">\n${body}\n</file>`;
  }).join("\n\n");
  return { text: view, changed, before: text.length, after: view.length };
}

export type FileRef = { id: string; path: string };

// The Compare questions: one overall question, and one question for each returned file that is not a template.
export function compareQuestions(selected: Passage[], search: string, rules: Rules, full: boolean) {
  const view = full ? search : compactGuides(search).text;
  const files: FileRef[] = blocksOf(view).filter((block) => !block.path.endsWith("_template.md")).map((block, index) => ({ id: `f${index}`, path: block.path }));
  const questions: ChoiceQuestion[] = [
    { id: "overall", question: COMPARE_OVERALL(), options: ["no-change", "update-existing", "add-information", "mixed", "need-context"] },
    ...files.map((file) => ({ id: file.id, question: COMPARE_FILE({ file: JSON.stringify(file) }), options: ["change", "covered", "unrelated", "need-context"] })),
  ];
  return { state: { selected: selected.map(shown), rules, handbook: view, files }, questions, files };
}

// The Place questions: one for each file that Compare marks change, and one for a new file, with the returned folders as
// its options. null when the folders are more than one question can hold. allowedFolder: the only folder that Place may
// choose (the chosen folder of the shortlist). allowedDescription: its keep line of ## Folders. The description of the
// folder starts with it, and the file outline follows. When the folder is not in the handbook view (a folder of
// ## Folders that does not exist yet), it is offered as a new folder with the keep line only. Without the keep line, a
// folder that exists has only the first lines of a file, and Jev answered need-context (trial context-health, run 3).
export function placeQuestions(selected: Passage[], search: string, changeFiles: FileRef[], rules: Rules, allowedFolder?: string, allowedDescription?: string) {
  const blocks = blocksOf(search);
  const guides = blocks.filter((block) => posix.basename(block.path) === "index.md" && (block.path === "index.md" || changeFiles.some((file) => file.path.startsWith(posix.dirname(block.path) + "/"))));
  const bodies = blocks.filter((block) => changeFiles.some((file) => file.path === block.path));
  const outline = search.match(/<folders>\n([\s\S]*?)\n<\/folders>/)?.[1] ?? "";
  const folderMap = new Map([
    ...outline.split("\n").filter((line) => line.includes(" | ")).map((line) => { const [path, ...description] = line.split(" | "); return [posix.dirname(path!), { path: posix.dirname(path!), description: description.join(" | ") }] as const; }),
    ...blocks.filter((block) => posix.basename(block.path) === "index.md").map((block) => [posix.dirname(block.path), { path: posix.dirname(block.path), description: block.body.split(/\n## /)[0]!.slice(0, 1000) }] as const),
  ]);
  for (const block of blocks) {
    const path = posix.dirname(block.path);
    if (!folderMap.has(path)) folderMap.set(path, { path, description: blocks.filter((item) => posix.dirname(item.path) === path).map((item) => `${posix.basename(item.path)}: ${item.body.split(/\n## /)[0]!.slice(0, 600)}`).join("\n") });
  }
  const allowed = allowedFolder?.replace(/^\/+|\/+$/g, "");
  const shownFolders: { path: string; description: string; new?: true }[] = [...folderMap.values()].filter((folder) => folder.path !== "." && (allowed === undefined || folder.path === allowed))
    .map((folder) => allowed && allowedDescription ? { ...folder, description: [allowedDescription, folder.description].filter(Boolean).join("\n") } : folder);
  if (allowed && !shownFolders.length) shownFolders.push({ path: allowed, description: allowedDescription ?? "", new: true });
  const folders = shownFolders.map((folder, index) => ({ id: `d${index}`, ...folder }));
  if (folders.length + 2 > MAX_OPTIONS) return null;
  const questions: ChoiceQuestion[] = [
    ...changeFiles.map((file) => ({ id: file.id, question: PLACE_FILE({ file: JSON.stringify(file) }), options: ["allow", "omit", "need-context"] })),
    { id: "new-file", question: PLACE_NEW(), options: [...folders.map((folder) => folder.id), "none", "need-context"] },
  ];
  const handbook = [...new Map([...guides, ...bodies].map((block) => [block.path, block.block])).values()].join("\n\n");
  return { state: { selected: selected.map(shown), rules, handbook, files: changeFiles, folders }, questions, folders };
}
