// Select, the first step of the steps capture: Jev chooses
// keep, drop, or defer for each source passage. Code turns a keep or drop below 0.3 confidence into defer. A deferred
// passage that the kept passages do not already hold is split into sentences and asked again. Ported from
// expanded-capture.ts of the private decisions bench with --facts-in-requests, --drop-duplicates, and --confidence-defer.
//
// The ways it can fail, written before the code:
//  1. A passage disappears in silence: every passage ends in exactly one list, kept, dropped (with its reason), or
//     pending (with its reason). The sentences of a split passage end in these lists one by one. A check at the end
//     throws when a passage is in no list.
//  2. A secret reaches Write through a mixed passage: a deferred passage goes on only by its sentences, each one asked
//     again. A sentence that stays deferred, or a passage of one sentence, is pending, never kept.
//  3. A request of more than 32 questions: ask (decisions.ts) splits it.
//  4. A large session sends one huge state: the source is read in windows of at most split characters, as the
//     extraction does, and each window is the state of its own questions.
//  5. A source over the size limit with no split: it throws before any call.
//  6. An empty tool record is asked about: code drops it with its reason, before any call.
//  7. The question context points at the wrong passage: the context of an agent passage is the last user passage
//     before it in the source, and only when it ends with a question mark.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Source } from "../contracts/source.js";
import type { ExtractionOutput, Lines } from "../contracts/unit.js";
import { SOURCE_LIMIT } from "../extraction/contract.js";
import { promptFile } from "../prompt.js";
import { ask, choiceOf, guardedSelect, jevLog, jevTotals, sentenceSpans, shown, type JevLog, type Passage, type Rules } from "./decisions.js";

const SELECT = promptFile(new URL("./select.md", import.meta.url));
const DEFERRED = promptFile(new URL("./select-deferred.md", import.meta.url));

// The reader records with no content: a tool call or a tool result with only its name.
const EMPTY_TOOL = /^Tool (?:call: [^\r\n]+|result: [^\r\n]+; (?:returned|error))$/;

export type Decided = { passage: Passage; reason: string };
// kept: in the order of the source. questions: for a kept agent passage, the user question just before it, for Search.
export type Selection = { kept: Passage[]; dropped: Decided[]; pending: Decided[]; questions: Record<string, string>; lowConfidence: string[] };

const passageOf = (part: Source["paragraphs"][number]): Passage => ({ id: `p${part.index}`, index: part.index, kind: part.kind ?? "unknown", text: part.text, ...(part.at !== undefined && { at: part.at }), origin: part.origin });

// The windows of the passages: at most size characters each, cut before a user passage when it can.
function windows(passages: Passage[], size: number): Passage[][] {
  const groups: Passage[][] = [[]];
  let length = 0;
  for (const passage of passages) {
    const current = groups[groups.length - 1]!;
    if (current.length && length + passage.text.length > size && (passage.kind === "user" || length + passage.text.length > SOURCE_LIMIT)) {
      groups.push([passage]);
      length = passage.text.length;
    } else {
      current.push(passage);
      length += passage.text.length;
    }
  }
  return groups.filter((group) => group.length);
}

export async function selectPassages(input: { source: Source; rules: Rules; log: JevLog; split?: number }): Promise<Selection> {
  const { source, rules, log } = input;
  const size = source.paragraphs.reduce((sum, part) => sum + part.text.length, 0);
  if (size > SOURCE_LIMIT && !input.split) throw new Error(`The source has ${size} characters, over the limit of ${SOURCE_LIMIT}.`);
  const all = source.paragraphs.map(passageOf);
  const dropped: Decided[] = [], pending: Decided[] = [], kept: Passage[] = [];
  const asked = all.filter((passage) => {
    if (passage.kind === "tool" && EMPTY_TOOL.test(passage.text)) { dropped.push({ passage, reason: "Select: a tool record with no content" }); return false; }
    return true;
  });
  const context = source.context?.length ? { context: source.context } : {};
  const selectQuestion = (passage: Passage) => ({ id: passage.id, question: SELECT({ target: JSON.stringify(shown(passage)) }), options: ["keep", "drop", "defer"] });
  const parts = size > SOURCE_LIMIT ? windows(asked, Math.min(input.split!, SOURCE_LIMIT)) : [asked];
  const deferred: Decided[] = [];
  const lowConfidence: string[] = [];
  for (const [position, part] of parts.entries()) {
    if (!part.length) continue;
    const phase = parts.length > 1 ? `select window ${position + 1} of ${parts.length}` : "select";
    const answers = await ask(log, phase, { ...rules, source: { paragraphs: part.map(shown), ...context } }, part.map(selectQuestion));
    const { choices, changed } = guardedSelect(answers);
    lowConfidence.push(...changed.keys());
    for (const passage of part) {
      const choice = choices.get(passage.id);
      if (choice === "keep") kept.push(passage);
      else if (choice === "drop") dropped.push({ passage, reason: "Select: drop" });
      else deferred.push({ passage, reason: changed.get(passage.id) ?? "defer: the passage mixes useful information with something to drop, or the choice is unclear" });
    }
  }
  // A deferred passage that the kept passages already hold goes. Only a drop: this question never keeps text.
  let open = deferred;
  if (open.length && kept.length) {
    const answers = await ask(log, "select duplicates", { retained: kept.map(shown), ...rules },
      open.map(({ passage }) => ({ id: passage.id, question: DEFERRED({ target: JSON.stringify(shown(passage)) }), options: ["already-covered", "new-information", "uncertain"] })));
    open = open.filter((item) => {
      if (choiceOf(answers, item.passage.id) !== "already-covered") return true;
      dropped.push({ passage: item.passage, reason: `Select: ${item.reason}, and the kept passages already hold it` });
      return false;
    });
  }
  // The sentences of each open deferred passage, asked again with the deferred passages as the state.
  if (open.length) {
    const sentences: { sentence: Passage; from: Decided }[] = [];
    let next = Math.max(...source.paragraphs.map((part) => part.index)) + 1;
    for (const item of open) {
      const spans = sentenceSpans(item.passage);
      if (spans.length < 2) { pending.push({ passage: item.passage, reason: `Select: ${item.reason}; it is one sentence, so it cannot be split` }); continue; }
      spans.forEach((span, order) => sentences.push({ sentence: { ...span, id: `${item.passage.id}.${order + 1}`, index: next++, parentIndex: item.passage.index, spanOrder: order }, from: item }));
    }
    if (sentences.length) {
      const answers = await ask(log, "select sentences", { ...rules, source: { paragraphs: open.map(({ passage }) => shown(passage)) } }, sentences.map(({ sentence }) => selectQuestion(sentence)));
      const { choices, changed } = guardedSelect(answers);
      lowConfidence.push(...changed.keys());
      for (const { sentence } of sentences) {
        const choice = choices.get(sentence.id);
        if (choice === "keep") kept.push(sentence);
        else if (choice === "drop") dropped.push({ passage: sentence, reason: "Select: drop (one sentence of a deferred passage)" });
        else pending.push({ passage: sentence, reason: `Select: ${changed.get(sentence.id) ?? "defer"} on one sentence of a deferred passage` });
      }
    }
  }
  // The source order: a sentence goes at the place of its passage, in its order.
  const place = new Map(all.map((passage, at) => [passage.index, at]));
  const rank = (passage: Passage) => [place.get(passage.parentIndex ?? passage.index) ?? 0, passage.spanOrder ?? -1] as const;
  kept.sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1]);
  // Every passage that Select asked about, or dropped by code, ends in one list.
  const ends = new Map<number, number>();
  const count = (passage: Passage) => ends.set(passage.parentIndex ?? passage.index, (ends.get(passage.parentIndex ?? passage.index) ?? 0) + 1);
  [...kept, ...dropped.map((item) => item.passage), ...pending.map((item) => item.passage)].forEach(count);
  const lost = all.filter((passage) => !ends.has(passage.index));
  if (lost.length) throw new Error(`Select lost ${lost.length} passages: ${lost.map((passage) => passage.id).join(", ")}.`);
  // The question just before a kept agent passage, for Search.
  const questions: Record<string, string> = {};
  for (const passage of kept) {
    if (!["agent", "assistant"].includes(passage.kind)) continue;
    const at = source.paragraphs.findIndex((part) => part.index === (passage.parentIndex ?? passage.index));
    const prior = source.paragraphs.slice(0, at).findLast((part) => part.kind === "user");
    if (prior && prior.text.trim().endsWith("?")) questions[passage.id] = prior.text;
  }
  return { kept, dropped, pending, questions, lowConfidence };
}

// ---------- units.json of a steps capture ----------

// The global rules of gcontext: the drop lines that every handbook has (extraction/gcontext-rules.md).
export const GLOBAL_RULES = readFileSync(new URL("../extraction/gcontext-rules.md", import.meta.url), "utf8");
const shortText = (text: string) => (text.length > 300 ? `${text.slice(0, 300)} [cut]` : text);

// Select for one capture folder: the Jev calls go to jev-calls/ of the folder, the passages to select.json, and the
// answer is units.json in the form of the extraction: the kept passages as pieces with their exact text, the dropped
// passages as discards with the reason "Select: drop", and the pending passages as discards whose reason starts with
// "Pending:", so the capture page shows their text and why.
export async function selectUnits(input: { dir: string; source: Source; rulesText: string; lines: Lines; split?: number; signal?: AbortSignal }): Promise<{ units: ExtractionOutput; summary: string }> {
  const log = jevLog(input.dir, input.signal);
  const selection = await selectPassages({ source: input.source, rules: { handbookRules: input.rulesText, globalRules: GLOBAL_RULES }, log, ...(input.split && { split: input.split }) });
  const jev = jevTotals(log);
  writeFileSync(join(input.dir, "select.json"), `${JSON.stringify({ ...selection, jev }, null, 2)}\n`);
  const units: ExtractionOutput = {
    sourceId: input.source.id,
    pieces: selection.kept.map((passage) => ({ id: passage.id, sourceId: input.source.id, text: passage.text, line: null, from: [passage.text] })),
    discards: [
      ...selection.dropped.map(({ passage, reason }) => ({ what: shortText(passage.text), line: null, reason, from: [passage.text] })),
      ...selection.pending.map(({ passage, reason }) => ({ what: shortText(passage.text), line: null, reason: `Pending: ${reason}`, from: [passage.text] })),
    ],
    lines: input.lines,
  };
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const summary = `Select (Jev): ${plural(selection.kept.length, "passage kept", "passages kept")}, ${selection.dropped.length} dropped, ${selection.pending.length} pending`
    + `, ${plural(jev.calls, "Jev call", "Jev calls")}, ${jev.tokens} Jev tokens`;
  return { units, summary };
}
