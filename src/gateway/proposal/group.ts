// The grouped addition (overnight-task/iteration-1.md): code puts the pieces of a proposal into groups, and one
// fact-embeddings call adds a whole group. The view of a group is the union of the facts that each of its pieces selects.
// Each operation of the answer names the pieces that it serves, and each piece gets one sentence, so operations.json
// keeps one record for each piece, as in the path of one call for each piece.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fullText } from "./full-text.js";
import { ANCHORS, INTRO, selectMany, selectionView } from "../facts/embeddings.js";
import { applyOperations, askedView, groupPrompt, notJson, parse, sentencesOf, sentencesPrompt, type Answer, type Operation, type Piece, type Verdict } from "./operations.js";
import { wordsOf, type Entry, type Ledger } from "../facts/ledger.js";
import type { CallFunction } from "../../models/types.js";
import { step, stepAttributes } from "../timings.js";

// The largest view of one group, in characters. On Taskpad XL (dry run of 2026-10-26, no model call): every index.md
// alone was 50k, one piece had a view of 62k to 93k, the 3 pieces of x5 together 104k, all 10 pieces of the six flow
// cases together 177k, and the whole handbook 312k. 150k characters is about 40k tokens, below a quarter of the context
// of the model: the pieces of one session about a few subjects stay one group, and only a long session (such as the 59
// pieces of the first real run) splits. A larger union is split by the files and the new names that the pieces share.
// Since C8 the view holds only the index.md files on the path
// of its files and of the reads of the session, and one line for each other folder. Before, every index.md was in full:
// 181k on a personal handbook, above this cap alone, so every proposal of 2 or more pieces split.
export const VIEW_CAP = 150_000;

// The most pieces of one group when the pieces of a proposal do not fit in one view (overnight-task iteration 3). The size
// cap alone did not act on a copy of the instance third-iteration: 22 of 59 pieces have a view above 150k alone, the link
// rule chains all 59 into one part, and that part stayed one call of 257k characters with 59 pieces to answer (dry run of
// 2026-10-26, overnight-task/results/ti-59-before/).
// 12 is about the output: iteration 2 measured 5,144 output tokens for 10 pieces (about 500 for each piece), so 12
// pieces are about 6k, and three times that still stays well under the 31.6k output tokens of the largest whole answer
// seen (a build call on the server). 59 pieces become 5 calls, not 59. It is a choice from these numbers, not a test.
// It acts also under the size cap (iteration 4): pieces of one proposal stay one group only when they are at most 12.
export const PIECES_CAP = 12;

// The facts with the highest score of one piece name the files that it likely touches.
const LIKELY = 5;

// The new names of a piece: words that no fact of the handbook has, and that the piece writes with a capital letter
// inside a sentence, or with a digit or a dot (net45, alpenwerk.example). Two pieces with the same new name are about
// one new subject, so they stay in one group: in x5 the profile of the reseller has other likely files than its support
// and its billing, but the three pieces share "alpenwerk" (dry run of 2026-10-26). A word count of 1 % joined pieces by
// plain words such as "clients" and "rule", and a count of 0 by "erases" and "continue".
function newNames(text: string, counts: Map<string, number>): string[] {
  const named = new Set<string>();
  for (const sentence of text.split(/(?<=[.!?])\s+|\n+/)) {
    const words = sentence.match(/[A-Za-z0-9_][A-Za-z0-9_.:@-]*[A-Za-z0-9_]/g) ?? [];
    words.forEach((word, index) => {
      const code = /[a-z]/i.test(word) && /[0-9._@]/.test(word);
      if ((index > 0 && /^[A-Z]/.test(word)) || code) for (const part of wordsOf(word)) if (!counts.has(part)) named.add(part);
    });
  }
  return [...named];
}

// seconds: the time of the selection of the piece (the embedding of its sentences and the scores), for the cost of a
// long session (overnight-task iteration 2).
// anchors: the ids of the best facts of the piece by meaning. The view shows their whole sections (selectionView).
export type Selected = Piece & { top: Set<string>; likely: string[]; rare: string[]; queries: number; by_meaning?: number; by_words: number; embedded: number; seconds: number; anchors?: string[] };
// anchors: the anchors of its pieces. A group with no anchors shows the section of each selected fact.
export type Group = { pieces: Selected[]; top: Set<string>; anchors?: Set<string>; view_characters: number; note?: string };

// The selection of all pieces, with one request to the embedding server (selectMany). seconds: the time of that request
// and of the word hits, shared equally by the pieces.
export async function selectPieces(ledger: Ledger, handbook: string, pieces: Piece[], cache: string, save: boolean): Promise<Selected[]> {
  const byId = new Map(ledger.entries.map((entry) => [entry.id, entry] as const));
  const current = ledger.entries.filter((entry) => entry.status === "current");
  const counts = new Map<string, number>();
  for (const entry of current) for (const word of wordsOf(entry.fact)) counts.set(word, (counts.get(word) ?? 0) + 1);
  const started = Date.now();
  const picks = await selectMany(ledger, handbook, pieces.map((piece) => piece.text), cache, save);
  const seconds = (Date.now() - started) / 1000 / Math.max(1, pieces.length);
  return pieces.map((piece, position) => {
    const picked = picks[position]!;
    const best = [...picked.best.entries()].sort((a, b) => b[1] - a[1]);
    const likely = best.slice(0, LIKELY).map(([id]) => byId.get(id)?.file).filter((file): file is string => !!file);
    return { ...piece, top: picked.top, likely: [...new Set(likely)], rare: newNames(piece.text, counts), queries: picked.queries, by_meaning: picked.by_meaning, by_words: picked.by_words, embedded: picked.embedded, seconds, anchors: best.slice(0, ANCHORS).map(([id]) => id) };
  });
}

const union = (sets: Set<string>[]) => new Set(sets.flatMap((set) => [...set]));
// The anchors of some pieces. undefined when a piece has none (a group made by hand): the view then shows every section.
const anchorsOf = (pieces: Selected[]) => (pieces.every((piece) => piece.anchors) ? new Set(pieces.flatMap((piece) => piece.anchors!)) : undefined);

// The groups: one group for all pieces when its view is at most cap characters and they are at most pieceCap. Else the pieces that must be in the same
// call are one part, and each part goes into the first group where the view stays at most cap and the pieces stay at most
// pieceCap (in the order of the session inside each group). A part of more than pieceCap pieces splits first into
// runs of the session, of equal size and at most pieceCap each. A part that alone is larger than cap stays one group,
// with a note.
// Two pieces must be in the same call when they share a new name, or when the best file of one (the file of its fact
// with the highest score) is a likely file of the other. Iteration 2 (dry run of 2026-10-26 on the 10 XL pieces at cap
// 150k): a link by any shared likely file chained 8 of 10 pieces into one part of 162k characters (x2 joined x6 by
// support/discount-requests.md, the 4th file of x2; the x5 billing joined x6 by product/plans/discounts.md, the 4th file
// of both), and a part that only tried the last group left x4 alone in a third group.
// reads: the handbook files that the session read (selectionView). whole_characters: the view of all pieces together,
// for the timings.
export function groupPieces(handbook: string, ledger: Ledger, selected: Selected[], cap = VIEW_CAP, pieceCap = PIECES_CAP, reads: string[] = []): Group[] & { whole_characters: number } {
  const size = (top: Set<string>, anchors: Set<string> | undefined) => selectionView(handbook, ledger, top, { anchors, reads }).view.length;
  const all = union(selected.map((piece) => piece.top));
  const whole = size(all, anchorsOf(selected));
  const made = (groups: Group[]) => Object.assign(groups, { whole_characters: whole });
  // The piece cap acts also under the size cap (overnight-task iteration 4): 40 short pieces with a union view under the
  // cap were one call of 40 pieces, near the output limit of one call.
  if ((whole <= cap && selected.length <= pieceCap) || selected.length < 2) return made([{ pieces: selected, top: all, anchors: anchorsOf(selected), view_characters: whole }]);

  // The parts (union-find).
  const root = selected.map((_, index) => index);
  const find = (index: number): number => (root[index] === index ? index : (root[index] = find(root[index]!)));
  const join = (a: number, b: number) => { root[find(a)] = find(b); };
  // A new name of one piece links every piece that has the word, also at the start of a sentence ("Alpenwerk Digital
  // GmbH is a reseller").
  const names = new Set(selected.flatMap((piece) => piece.rare));
  const owner = new Map<string, number>();
  selected.forEach((piece, index) => wordsOf(piece.text).filter((word) => names.has(word)).forEach((word) => {
    const other = owner.get(word);
    if (other === undefined) owner.set(word, index); else join(index, other);
  }));
  selected.forEach((a, i) => selected.forEach((b, j) => {
    if (i < j && ((a.likely[0] && b.likely.includes(a.likely[0])) || (b.likely[0] && a.likely.includes(b.likely[0])))) join(i, j);
  }));
  const linked = new Map<number, number[]>();
  selected.forEach((_, index) => linked.set(find(index), [...(linked.get(find(index)) ?? []), index]));
  // A part of more than pieceCap pieces: runs of the session of equal size (59 pieces at 12: 12, 12, 12, 12, 11).
  const split = new Map<number[], number>();
  const parts = [...linked.values()].flatMap((part) => {
    if (part.length <= pieceCap) return [part];
    const runs = Math.ceil(part.length / pieceCap);
    const out = Array.from({ length: runs }, (_, run) => part.slice(Math.round((run * part.length) / runs), Math.round(((run + 1) * part.length) / runs)));
    out.forEach((run) => split.set(run, part.length));
    return out;
  });

  const groups: (Group & { order: number[] })[] = [];
  for (const part of parts) {
    const tops = part.map((index) => selected[index]!.top);
    const fit = groups.filter((group) => group.order.length + part.length <= pieceCap)
      .map((group) => {
        const order = [...group.order, ...part].sort((a, b) => a - b);
        return { group, order, top: union([group.top, ...tops]), anchors: anchorsOf(order.map((index) => selected[index]!)) };
      }).map((found) => ({ ...found, characters: size(found.top, found.anchors) }))
      .find((found) => found.characters <= cap);
    if (fit) {
      fit.group.order = fit.order;
      Object.assign(fit.group, { pieces: fit.group.order.map((index) => selected[index]!), top: fit.top, anchors: fit.anchors, view_characters: fit.characters });
    } else {
      const top = union(tops);
      const anchors = anchorsOf(part.map((index) => selected[index]!));
      const characters = size(top, anchors);
      const note = split.has(part) ? `a part of ${split.get(part)} linked pieces split at ${pieceCap} pieces; this run of the session stays one group above the cap (${characters} characters)`
        : part.length > 1 ? `the pieces share files or names, so they stay one group above the cap (${characters} characters)` : `one piece alone has a view above the cap (${characters} characters)`;
      groups.push({ pieces: part.map((index) => selected[index]!), order: part, top, anchors, view_characters: characters, ...(characters > cap ? { note } : {}) });
    }
  }
  return made(groups.map(({ order: _, ...group }) => group));
}

// What the grouped call did for one piece, in the form of the path of one call for each piece.
export type PieceRecord = { label: string; summary?: string; errors: string[]; operations: Operation[]; notes: string[] };

type Raw = Operation & { pieces?: unknown };

// The label of the group that a word of the answer names: the same label, or the same label in another case or with
// other separators, or the one label that starts with it. null when it names no piece of the group.
function labelOf(word: unknown, labels: string[]): string | null {
  if (typeof word !== "string") return null;
  const plain = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const wanted = plain(word);
  const same = labels.find((label) => label === word) ?? labels.find((label) => plain(label) === wanted);
  if (same) return same;
  const starts = labels.filter((label) => wanted.length >= 6 && plain(label).startsWith(wanted));
  return starts.length === 1 ? starts[0]! : null;
}

// The verdicts of one answer for the numbered sentences of the pieces (overnight-task iteration 7). asked: for each
// label, the sentence numbers that the prompt showed, in order. pieces: the labels of each operation of the answer, by
// its index. A sentence with no verdict, or with 0, is open: it gets one more call. A number that names no operation of
// the piece, or an id that is not a current fact, is a note, not a call.
function checkVerdicts(answer: Answer, asked: Map<string, number[]>, labels: string[], pieces: string[][], ids: Set<string>) {
  const open = new Map<string, number[]>();
  const notes = new Map<string, string[]>(labels.map((label) => [label, []]));
  const placed = new Map<string, Verdict[]>();
  const map = answer.sentences && typeof answer.sentences === "object" && !Array.isArray(answer.sentences) ? answer.sentences : null;
  if (!map) return { map: false, open, notes, placed, group: ["the answer has no \"sentences\" map, so code checks no sentence"] };
  const group = Object.keys(map).filter((key) => !labelOf(key, labels)).map((key) => `a verdict list names a piece that is not in the group: ${key}`);
  for (const [label, numbers] of asked) {
    const key = Object.keys(map).find((word) => labelOf(word, labels) === label);
    const list = key !== undefined && Array.isArray(map[key]) ? map[key]! : [];
    if (key !== undefined && !Array.isArray(map[key])) notes.get(label)!.push(`the verdicts are not a list: ${JSON.stringify(map[key]).slice(0, 80)}`);
    if (list.length > numbers.length) notes.get(label)!.push(`${list.length} verdicts for ${numbers.length} sentences; the extra ones count for nothing`);
    const good: Verdict[] = [];
    numbers.forEach((number, index) => {
      const verdict = list[index];
      const value = typeof verdict === "string" && /^\s*\d+\s*$/.test(verdict) ? Number(verdict) : verdict;
      if (value === undefined || value === null || value === 0) open.set(label, [...(open.get(label) ?? []), number]);
      else if (typeof value === "number") {
        if (Number.isInteger(value) && value >= 1 && value <= pieces.length && pieces[value - 1]!.includes(label)) good.push(value);
        else notes.get(label)!.push(`sentence ${number}: the verdict ${value} names no operation of this piece`);
      } else if (typeof value === "string" && ids.has(value.trim())) good.push(value.trim());
      else notes.get(label)!.push(`sentence ${number}: the verdict ${JSON.stringify(value).slice(0, 60)} is not an operation number and not the id of a current fact`);
    });
    placed.set(label, good);
  }
  return { map: true, open, notes, placed, group };
}

// The labels of each operation of an answer. An operation with no known label goes to every piece of the group, with a
// note. The same operation twice (two pieces with one fact) is one operation that serves both. known: the operations of
// an earlier answer on the same copy: an operation of the second call that repeats one of them does not apply again.
function labelled(answer: Answer, labels: string[], notes: string[], namedLabels: Set<string>, known: Raw[] = []) {
  const operations: Raw[] = [];
  const pieces: string[][] = [];
  const bodyOf = (operation: Raw) => { const { pieces: _, ...rest } = operation; return JSON.stringify(rest); };
  for (const raw of (Array.isArray(answer.operations) ? answer.operations : []) as Raw[]) {
    const named = (Array.isArray(raw.pieces) ? raw.pieces : raw.pieces === undefined ? [] : [raw.pieces]);
    const found = [...new Set(named.map((word) => labelOf(word, labels)).filter((label): label is string => !!label))];
    const unknown = named.filter((word) => !labelOf(word, labels));
    if (unknown.length) notes.push(`an operation names a piece that is not in the group: ${JSON.stringify(unknown)}`);
    found.forEach((label) => namedLabels.add(label));
    const own = found.length ? found : [...labels];
    pieces.push(own);
    if (!found.length && labels.length > 1) notes.push(`an operation names no piece of the group, so every piece of the group shows it: ${JSON.stringify(raw).slice(0, 120)}`);
    const { pieces: _, ...body } = raw;
    if (known.some((other) => bodyOf(other) === JSON.stringify(body))) {
      notes.push(`the second call repeats an operation of the first answer; it does not apply again: ${JSON.stringify(body).slice(0, 120)}`);
      continue;
    }
    const twin = operations.find((other) => bodyOf(other) === JSON.stringify(body));
    if (twin) {
      twin.pieces = [...new Set([...(twin.pieces as string[]), ...own])];
      notes.push(`the same operation came twice; it applies once: ${JSON.stringify(body).slice(0, 120)}`);
    } else operations.push({ ...body, pieces: own } as Raw);
  }
  return { operations, pieces };
}

// An add of the second call whose line the file already has: the first answer wrote it. It does not apply again.
function repeatsLine(handbook: string, operation: Raw): boolean {
  if (operation.op !== "add" || typeof operation.text !== "string" || typeof operation.file !== "string") return false;
  const path = join(handbook, operation.file);
  const line = operation.text.trim().replace(/^\s*(?:[-*]|\d+\.)\s+/, "");
  return !!line && existsSync(path) && readFileSync(path, "utf8").includes(line);
}

// One call for one group, on the staged copy of the handbook: the view, the answer (and one more call if the model asks
// for full files), the operations applied in order, and the record of each piece. Iteration 7: the answer gives a verdict
// for each numbered sentence of each piece. The sentences with no verdict or with 0 get one more call on the same staged
// copy, after the first operations applied; a sentence that stays at 0 becomes the note "dropped: <sentence>".
// Iteration 8: the verdicts did not stop the loss on the 10 XL pieces and cost 14 s, so they run only with sentences:
// true (off by default). With it off, the prompt has no numbers, and code checks no verdict and makes no second call.
export function groupAddition(input: {
  handbook: string; ledger: Ledger; group: Group; call: CallFunction; protect?: (line: string) => boolean; exclude?: (path: string) => boolean | "rules"; writing?: string; sentences?: boolean;
  reads?: string[];
}) {
  const { handbook, ledger, group, call } = input;
  const verdictsOn = input.sentences ?? false;
  const labels = group.pieces.map((piece) => piece.label);
  const sum = (value: (piece: Selected) => number | undefined) => group.pieces.reduce((total, piece) => total + (value(piece) ?? 0), 0);
  const picked = { by_meaning: sum((piece) => piece.by_meaning), by_words: sum((piece) => piece.by_words) };
  const { view, facts, of, counts } = step("group view", () => {
    const made = selectionView(handbook, ledger, group.top, { anchors: group.anchors, reads: input.reads });
    stepAttributes({ ...made.counts, facts: made.facts, of: made.of, ...picked });
    return made;
  });
  const selection = {
    pieces: labels, queries: sum((piece) => piece.queries), ...picked, top: group.top.size, facts, of,
    ...counts, likely: Object.fromEntries(group.pieces.map((piece) => [piece.label, piece.likely])),
    rare: Object.fromEntries(group.pieces.map((piece) => [piece.label, piece.rare])),
    seconds: Object.fromEntries(group.pieces.map((piece) => [piece.label, piece.seconds])),
  };

  // The steps of the timings of the capture (gateway/timings.ts).
  let answer = step("group call", () => parse(call(groupPrompt(group.pieces, view, true, INTRO, input.writing, verdictsOn), { label: "group operations", tools: [] }).answer), { view_characters: view.length });
  const asked = answer.need?.length && !answer.operations ? answer.need : [];
  if (asked.length) {
    answer = step("group need", () => parse(call(groupPrompt(group.pieces, askedView(view, fullText(handbook, asked)), false, INTRO, input.writing, verdictsOn), { label: "group operations after need", tools: [] }).answer), { reason: `the answer asked for the full files: ${asked.join(", ")}` });
  }

  const notes: string[] = [];
  // The labels that each operation names itself, before an operation with no known label goes to every piece.
  const namedLabels = new Set<string>();
  const first = labelled(answer, labels, notes, namedLabels);
  const operations = first.operations;
  // An answer that is not JSON applied nothing: the caller gives each piece of the group one call of its own.
  const broken = notJson(answer);

  // The verdicts, checked against the operations and the facts before they apply.
  const sentences = new Map(group.pieces.map((piece) => [piece.label, sentencesOf(piece.text)] as const));
  const all = new Map(labels.map((label) => [label, sentences.get(label)!.map((_, index) => index + 1)] as const));
  const before = new Map(ledger.entries.filter((entry) => entry.status === "current").map((entry) => [entry.id, entry.span] as const));
  const checked = verdictsOn ? checkVerdicts(answer, all, labels, first.pieces, new Set(before.keys()))
    : { map: false, open: new Map<string, number[]>(), notes: new Map<string, string[]>(labels.map((label) => [label, []])), placed: new Map<string, Verdict[]>(), group: [] as string[] };
  if (!broken) notes.push(...checked.group);
  const pieceNotes = checked.notes;
  const verdicts = Object.fromEntries(labels.map((label) => [label, [...(checked.placed.get(label) ?? [])]]));

  const applied = step("apply", () => applyOperations(handbook, ledger, operations, input.protect, input.exclude), { operations: operations.length });
  // Each operation as it applied: with the file that code found for it, and the reason of a refusal. Its pieces stay.
  operations.splice(0, operations.length, ...(applied.operations as Raw[]));
  const errors = applied.errors;
  const lost = [...applied.lost];
  if (answer.error) errors.push(answer.error);

  // The second call for the open sentences (one time only), on the same staged copy. Its view adds the facts that the
  // first answer wrote or changed, so the model sees where the first operations went.
  let again: Record<string, unknown> | undefined;
  const open = broken || !checked.map ? new Map<string, number[]>() : checked.open;
  if (open.size) {
    const changed = ledger.entries.filter((entry) => entry.status === "current" && before.get(entry.id) !== entry.span).map((entry) => entry.id);
    const top = new Set([...group.top, ...changed]);
    const second = selectionView(handbook, ledger, top, { anchors: group.anchors, reads: input.reads }).view;
    const reply = step("group sentences again", () => parse(call(sentencesPrompt(group.pieces, open, second, INTRO, input.writing), { label: "group sentences again", tools: [] }).answer));
    const more = labelled(reply, labels, notes, namedLabels, operations);
    const kept = more.operations.filter((operation) => {
      if (!repeatsLine(handbook, operation)) return true;
      notes.push(`the second call adds a line that the file already has; it does not apply again: ${JSON.stringify(operation).slice(0, 120)}`);
      return false;
    });
    const ids = new Set(ledger.entries.filter((entry) => entry.status === "current").map((entry) => entry.id));
    // The verdict numbers of the second answer count its own operations, in its order (before a repeat is left out).
    const recheck = notJson(reply) ? null : checkVerdicts(reply, open, labels, more.pieces, ids);
    const result = applyOperations(handbook, ledger, kept, input.protect, input.exclude);
    errors.push(...result.errors);
    lost.push(...result.lost);
    if (reply.error) errors.push(`the second call for the sentences: ${reply.error}`);
    operations.push(...(result.operations as Raw[]));
    const reasons = reply.reasons && typeof reply.reasons === "object" ? reply.reasons : {};
    const reasonOf = (label: string, number: number) => {
      const key = Object.keys(reasons).find((word) => labelOf(word, labels) === label);
      const found = key ? (reasons[key] as Record<string, unknown>)?.[String(number)] : undefined;
      return typeof found === "string" ? found : undefined;
    };
    for (const [label, numbers] of open) {
      const still = recheck ? recheck.open.get(label) ?? [] : numbers;
      for (const number of numbers) {
        if (!still.includes(number)) continue;
        const reason = reasonOf(label, number);
        pieceNotes.get(label)!.push(`dropped: ${sentences.get(label)![number - 1]}${reason ? ` (reason: ${reason})` : ""}`);
      }
      if (recheck) { pieceNotes.get(label)!.push(...recheck.notes.get(label)!.map((note) => `second call: ${note}`)); verdicts[label]!.push(...(recheck.placed.get(label) ?? [])); }
    }
    if (recheck) notes.push(...recheck.group.map((note) => `second call: ${note}`));
    again = { asked: Object.fromEntries(open), ...reply, operations: kept, view_characters: second.length };
  }

  // Each error goes to the pieces of its operation: a refused operation keeps its reason (proposal.ts reads it the same
  // way). The span error of a new file names the file. Other errors go to all.
  const ownersOf = (error: string): string[] => {
    const operation = operations.find((item) => (item as { refused?: string }).refused === error)
      ?? operations.find((item) => item.op === "new_file" && error.startsWith(`${item.file}: `));
    return operation ? operation.pieces as string[] : labels;
  };
  const summaries = answer.pieces && typeof answer.pieces === "object" ? answer.pieces : {};
  const summaryOf = (label: string) => {
    const key = Object.keys(summaries).find((word) => labelOf(word, labels) === label);
    if (key && typeof summaries[key] === "string") return summaries[key];
    // A piece with no summary whose verdicts name facts: the ids are its summary, so the review shows the lines.
    const held = (verdicts[label] ?? []).filter((verdict) => typeof verdict === "string");
    return held.length ? `The handbook already holds it: ${[...new Set(held)].join(", ")} (the verdicts of its sentences).` : undefined;
  };
  for (const key of Object.keys(summaries).filter((word) => !labelOf(word, labels))) notes.push(`a summary names a piece that is not in the group: ${key}`);
  const records: PieceRecord[] = labels.map((label) => ({
    label,
    summary: summaryOf(label),
    errors: errors.filter((error) => ownersOf(error).includes(label)),
    operations: operations.filter((operation) => (operation.pieces as string[]).includes(label)),
    notes: pieceNotes.get(label) ?? [],
  }));
  // A lost piece: no operation names it, it has no summary, and no verdict places a sentence of it. The caller can give
  // it one more call. With one piece in the group, an operation with no label is its own.
  const missing = labels.length === 1 && operations.length ? [] : records.filter((record) => !namedLabels.has(record.label) && !record.summary && !verdicts[record.label]?.length && !open.has(record.label)).map((record) => record.label);
  return { selection, view, answer: { need: asked, ...answer, operations, errors, lost: lost as Entry[], notes, ...(verdictsOn ? { verdicts } : {}), ...(again ? { again } : {}) }, records, missing, broken };
}
