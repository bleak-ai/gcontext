// The Jev filter of the capture "filter": code splits the
// session into blocks, Jev chooses keep, drop, or defer for each block, and the extract call of the two-call capture
// gets only the kept blocks and the typed messages of the person. Jev is cheap; the Claude tokens of the extract call
// are the cost to cut. Ported from blocks.ts of the private decisions bench (the split, the packing, the call) and
// prefilter-extract.ts (the filtered source), without the bench scaffolding and without option descriptions.
//
// The ways it can fail, written before the code:
//  1. A Jev call fails (no key, an HTTP error such as 400 max_tokens_exceeded, a timeout, a bad answer): filterSource
//     throws after it saves filter/summary.json with the error. The capture catches it and sends the full session to
//     the extract call, with a note (extraction/capture.ts). The failed call keeps its error span and its jev-calls/
//     record (decisions.ts, one).
//  2. A Jev call is not in Phoenix: every call goes through askEach of decisions.ts, which makes a call span with the
//     tokens, the prompt, and the answer. The filter is one step span "jev filter" with its counts.
//  3. A request is over the Jev limit: requests are packed to BUDGET estimated tokens and MAX_QUESTIONS questions. A
//     block over BLOCK_LIMIT characters is cut at line ends, never mid-line.
//  4. A table row or a code block is cut apart: a table row carries its header row; a code block stays whole with its
//     lead line.
//  5. A block loses what it is about: each question carries the nearest heading and the last typed user message, by ID.
//  6. Repeats reach Claude twice: exact repeat blocks (same text after trimming) keep only the last one.
//  7. A typed message of the person is lost: a user part with no paste stays whole, and the typed lines of a user part
//     with a paste stay too. Only the pasted blocks of a user part are asked.
//  8. A line shows twice and costs Claude tokens twice: the typed lead of a paste is only its own block; a bracket line
//     is left out when the block or the kept block before it already holds the heading; the lead line of a code block
//     and the header row of a table row are left out when the kept block just before it holds them. The blocks that
//     Jev sees keep them.
//  9. An answer has no probabilities: the filter throws, and the capture uses the full session (1).
// 10. The filter keeps nothing: the typed user messages remain, and the extract call still runs on them. A source with
//     no part at all throws, and the capture uses the full session (1).
// 11. A person cannot see what was dropped: filter/blocks.json holds each block with its choice and P(keep), and
//     filter/source.json the source that the extract call got.
// 12. The user stops the capture: CaptureStopped goes up from the next Jev call, as in the steps capture.
// 13. The text of a block moves to another part: an indented line joins the last block only when that block is of the
//     same part.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ChoiceQuestion, DecisionRequest } from "../../models/jev.js";
import type { Source } from "../contracts/source.js";
import { sourceSize } from "../extraction/extraction.js";
import { promptFile } from "../prompt.js";
import { step, stepAttributes } from "../timings.js";
import { askEach, jevLog, jevTotals, MAX_QUESTIONS } from "./decisions.js";
import { GLOBAL_RULES } from "./select.js";

const INSTRUCTION = promptFile(new URL("./filter.md", import.meta.url))();
const ABOUT = promptFile(new URL("./filter-about.md", import.meta.url))();

// A block stays when P(keep) is at least this value, whatever the choice of Jev.
export const KEEP_THRESHOLD = 0.3;
// The estimated tokens of one request, the characters of one estimated token, and the longest block.
const BUDGET = 8000, CHARS_PER_TOKEN = 3.5, BLOCK_LIMIT = 2400;
const tokens = (text: string) => Math.ceil(text.length / CHARS_PER_TOKEN);
const OPTIONS = ["keep", "drop", "defer"];
// A block that the person typed: it stays, and Jev is not asked about it.
const typedBlock = (block: FilterBlock) => block.kind === "user" && !block.pasted;

// part: the index of its part in the full source. asked: the last typed user message before it ("" for a user block).
// pasted: the block starts inside <pasted_content> of the person.
export type FilterBlock = { id: string; part: number; kind: string; heading: string; asked: string; text: string; pasted: boolean };

// The blocks of the parts of a source, tool parts left out.
export function splitBlocks(source: Source): FilterBlock[] {
  const blocks: FilterBlock[] = [];
  let asked = "";
  for (const part of source.paragraphs.filter((item) => item.kind !== "tool")) {
    if (part.kind === "user") asked = part.text.length > 600 ? part.text.slice(0, 600) + " [...]" : part.text;
    const first = blocks.length;
    let heading = "", tableHeader = "", lead = "", inPaste = false, blockPasted = false;
    const lines = part.text.split("\n");
    const push = (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      // A block over the limit is cut at line ends.
      const chunks: string[] = [];
      let current = "";
      for (const line of trimmed.split("\n")) {
        if (current && current.length + line.length > BLOCK_LIMIT) { chunks.push(current); current = ""; }
        current += (current ? "\n" : "") + line;
      }
      if (current) chunks.push(current);
      for (const chunk of chunks) blocks.push({ id: `b${blocks.length}`, part: part.index, kind: part.kind ?? "unknown", heading, asked: part.kind === "user" ? "" : asked, text: chunk, pasted: blockPasted });
    };
    let paragraph: string[] = [];
    // A one-line paragraph that ends with ":" leads the list items and table rows after it, so it becomes their heading.
    const flush = () => {
      if (paragraph.length) {
        push(paragraph.join("\n"));
        if (paragraph.length === 1 && /:\s*$/.test(paragraph[0]!) && !/^\s*([-*+]|\d+[.)])\s/.test(paragraph[0]!)) heading = paragraph[0]!.trim();
      }
      paragraph = [];
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      // Claude Code marks a paste of the person with <pasted_content>. A block that starts inside it is pasted.
      if (part.kind === "user" && /<pasted_content/.test(line)) { flush(); inPaste = true; }
      if (!paragraph.length) blockPasted = inPaste;
      if (part.kind === "user" && /<\/pasted_content>/.test(line)) { paragraph.push(line); flush(); inPaste = false; continue; }
      if (/^\s*(```|~~~)/.test(line)) {
        flush();
        const fence = line.trim().slice(0, 3);
        const code = [line];
        while (++i < lines.length) { code.push(lines[i]!); if (lines[i]!.trim().startsWith(fence)) break; }
        push((lead ? lead + "\n" : "") + code.join("\n"));
        continue;
      }
      if (/^\s*\|/.test(line)) {
        flush();
        if (!tableHeader) { tableHeader = line; if (/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? "")) i++; continue; }
        push(tableHeader + "\n" + line);
        continue;
      }
      tableHeader = "";
      if (/^#{1,6} |^\*\*[^*]+\*\*:?\s*$/.test(line.trim())) { flush(); heading = line.trim().replace(/^#+ /, ""); continue; }
      if (/^\s*([-*+]|\d+[.)])\s/.test(line)) { flush(); paragraph = [line]; flush(); continue; }
      if (/^\s+\S/.test(line) && blocks.length > first && !paragraph.length) { blocks[blocks.length - 1]!.text += "\n" + line; continue; }
      if (!line.trim()) { flush(); continue; }
      paragraph.push(line);
      lead = line.trim().endsWith(":") ? line.trim() : lead;
    }
    flush();
  }
  return blocks;
}

// The requests of the asked blocks: each with the rules, the instruction, and the typed user messages that its
// questions name, by ID.
function packRequests(asked: FilterBlock[], rulesText: string): DecisionRequest[] {
  const state = { instruction: INSTRUCTION, handbookRules: rulesText, globalRules: GLOBAL_RULES };
  const stateTokens = tokens(JSON.stringify(state));
  const askedIds = new Map<string, string>();
  const askedId = (text: string) => { if (!text) return ""; if (!askedIds.has(text)) askedIds.set(text, `u${askedIds.size}`); return askedIds.get(text)!; };
  type Question = ChoiceQuestion & { asked: string };
  const question = (block: FilterBlock): Question => {
    const id = askedId(block.asked);
    return { id: block.id, asked: id, question: JSON.stringify({ kind: block.kind, ...(block.pasted && { pasted: true }), heading: block.heading, asked: id, block: block.text }), options: OPTIONS };
  };
  const textOf = new Map<string, string>();
  const requestOf = (batch: Question[]): DecisionRequest => {
    const ids = new Set(batch.map((item) => item.asked).filter(Boolean));
    return { state: { ...state, asked: Object.fromEntries([...ids].map((id) => [id, textOf.get(id)!])) }, questions: batch.map(({ asked: _, ...rest }) => rest) };
  };
  const requests: DecisionRequest[] = [];
  let batch: Question[] = [], size = stateTokens;
  const askedCost = (q: Question) => (!q.asked || batch.some((item) => item.asked === q.asked) ? 0 : tokens(textOf.get(q.asked)!));
  for (const block of asked) {
    const q = question(block);
    if (q.asked) textOf.set(q.asked, block.asked);
    let cost = tokens(q.question) + 20 + askedCost(q);
    if (batch.length && (size + cost > BUDGET || batch.length >= MAX_QUESTIONS)) {
      requests.push(requestOf(batch));
      batch = []; size = stateTokens;
      cost = tokens(q.question) + 20 + askedCost(q);
    }
    batch.push(q);
    size += cost;
  }
  if (batch.length) requests.push(requestOf(batch));
  return requests;
}

// The filtered source: a typed user part stays whole; a user part with a paste keeps its typed lines and its kept
// pasted blocks; an agent part keeps only its kept blocks, in order, with a bracket line for a new heading. The parts get
// new indexes in order. A part with no text left goes.
export function filteredSource(source: Source, blocks: FilterBlock[], kept: Set<string>): Source {
  const paragraphs: Source["paragraphs"] = [];
  for (const part of source.paragraphs) {
    if (part.kind === "tool") continue;
    const own = blocks.filter((block) => block.part === part.index);
    if (part.kind === "user" && !own.some((block) => block.pasted)) { paragraphs.push({ ...part, index: paragraphs.length }); continue; }
    let text = "", heading = "", previous = "";
    for (const block of own) {
      if (!typedBlock(block) && !kept.has(block.id)) continue;
      if (block.heading && block.heading !== heading && !block.text.includes(block.heading) && !previous.includes(block.heading)) text += `${text ? "\n\n" : ""}[${block.heading}]`;
      heading = block.heading;
      const before = previous;
      previous = block.text;
      const first = block.text.split("\n")[0]!;
      const body = before && block.text.startsWith(`${before}\n`) ? block.text.slice(before.length + 1)
        : /^\s*\|/.test(first) && before.split("\n")[0] === first ? block.text.slice(first.length + 1) : block.text;
      text += `${text ? (body === block.text ? "\n\n" : "\n") : ""}${body}`;
    }
    if (text) paragraphs.push({ ...part, index: paragraphs.length, text });
  }
  return { ...source, paragraphs };
}

export type FilterOutcome = { source: Source; about: string; summary: string };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// The filter for one capture folder, in the step span "jev filter". The Jev calls go to jev-calls/ of the folder, the
// blocks to filter/blocks.json, the source to filter/source.json, and the counts to filter/summary.json.
// about: the about of the adapter; the answer adds the text of filter-about.md.
export async function filterSource(input: { dir: string; source: Source; rulesText: string; about: string; signal?: AbortSignal }): Promise<FilterOutcome> {
  return step("jev filter", async () => {
    const folder = join(input.dir, "filter");
    mkdirSync(folder, { recursive: true });
    const save = (name: string, value: unknown) => writeFileSync(join(folder, name), `${JSON.stringify(value, null, 2)}\n`);
    const log = jevLog(input.dir, input.signal);
    const all = splitBlocks(input.source);
    // Exact repeats: the last one stays.
    const last = new Map<string, number>();
    all.forEach((block, index) => last.set(block.text.trim(), index));
    const repeat = (block: FilterBlock, index: number) => last.get(block.text.trim()) !== index;
    // The typed blocks of the person stay: they are not asked.
    const typed = typedBlock;
    const asked = all.filter((block, index) => !repeat(block, index) && !typed(block));
    const requests = packRequests(asked, input.rulesText);
    const before = sourceSize(input.source);
    const counts = { blocks: all.length, asked: asked.length, requests: requests.length, threshold: KEEP_THRESHOLD, source_characters_before: before };
    stepAttributes(counts);
    const rows = (answers: Map<string, { choice: string; probabilities?: number[] }>, kept: Set<string>) => all.map((block, index) => {
      const answer = answers.get(block.id);
      const decision = typed(block) ? "typed" : repeat(block, index) ? "repeat" : answer?.choice ?? "not asked";
      return { ...block, decision, ...(answer?.probabilities && { pKeep: answer.probabilities[0] }), kept: typed(block) || kept.has(block.id) };
    });
    let saved = false;
    try {
      const answers = await askEach(log, "filter blocks", requests);
      const kept = new Set<string>();
      for (const block of asked) {
        const pKeep = answers.get(block.id)?.probabilities?.[0];
        if (typeof pKeep !== "number" || !Number.isFinite(pKeep)) throw new Error(`The Jev answer for block ${block.id} has no probabilities.`);
        if (pKeep >= KEEP_THRESHOLD) kept.add(block.id);
      }
      const source = filteredSource(input.source, all, kept);
      save("blocks.json", rows(answers, kept));
      save("source.json", source);
      saved = true;
      if (!source.paragraphs.length) throw new Error("The filter left no part of the session.");
      const after = sourceSize(source);
      const jev = jevTotals(log);
      const summary = { ...counts, kept_blocks: kept.size, source_characters_after: after, jev };
      save("summary.json", summary);
      stepAttributes({ kept_blocks: kept.size, source_characters_after: after, jev_calls: jev.calls, jev_tokens: jev.tokens });
      return {
        source, about: `${input.about}\n\n${ABOUT}`,
        summary: `Jev filter: ${kept.size} of ${plural(asked.length, "block", "blocks")} kept (P(keep) ${KEEP_THRESHOLD} or more), ${before} to ${after} characters, ${plural(jev.calls, "Jev call", "Jev calls")}, ${jev.tokens} Jev tokens.`,
      };
    } catch (error) {
      const jev = jevTotals(log);
      stepAttributes({ jev_calls: jev.calls, jev_tokens: jev.tokens });
      if (!saved) save("blocks.json", rows(new Map(), new Set()));
      save("summary.json", { ...counts, jev, error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  });
}
