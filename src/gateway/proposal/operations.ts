// One addition with the fact index: the prompt, the fact operations of the answer, and the code that applies them.
// Code applies each operation to the file through the span of a fact, then updates the ledger from the same answer.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { fileRecord, headings, isIndex, lineRows, sectionAt, type Entry, type Ledger } from "../facts/ledger.js";
import { promptFile } from "../prompt.js";
import { sentencesOf } from "./sentences.js";

export type Operation =
  | { op: "update"; id?: string; file?: string; span?: string; new_text: string; fact?: string }
  | { op: "supersede"; id: string; file?: string }
  | { op: "add"; file: string; after?: string; after_span?: string; section?: string; text: string; fact?: string }
  | { op: "new_file"; file: string; text: string; facts?: { fact: string; span: string }[] }
  // remove_file: the whole file goes, also a guide (index.md).
  | { op: "remove_file"; file: string };
// sentences (overnight-task iteration 7): for each label of a group, one verdict for each numbered sentence of the piece.
// reasons: in the second call for the sentences, the reason of a verdict 0, by label and sentence number.
export type Verdict = number | string;
// An operation as applyOperations gives it back: with the file that code found for it, and the reason when it did not apply.
export type Applied = Operation & { refused?: string };
export type Answer = {
  operations?: Operation[]; need?: string[]; summary?: string; error?: string; pieces?: Record<string, string>;
  sentences?: Record<string, Verdict[]>; reasons?: Record<string, Record<string, string>>;
};

// The prompt texts of the addition: one .md file each in this folder (addition-*.md), with {{...}} blanks that the code
// below fills. The text that a builder returns is the text of its file with the blanks filled.
const prompt = (name: string) => promptFile(new URL(`./${name}`, import.meta.url));
const CONTRIBUTION = prompt("addition-contribution.md");
const REQUEST = prompt("addition-request.md");
const GROUP = prompt("addition-group.md");
const GROUP_ANSWER = prompt("addition-group-answer.md");
const GROUP_ANSWER_SENTENCES = prompt("addition-group-answer-sentences.md");
const SENTENCES = prompt("addition-sentences.md");
const OPERATIONS = prompt("addition-operations.md");
const OPERATION_FACT = prompt("addition-operation-fact.md")();
const OPERATION_FILE_FACTS = prompt("addition-operation-file-facts.md")();
const ASKED_FILES = prompt("addition-asked-files.md");
// The rule of the verdicts, shared by the group prompt and the prompt of the second call.
const VERDICTS = prompt("addition-verdicts.md")();

// The intro of the view: the default of the builders. The calls pass the intro of the view of selected facts
// (src/gateway/facts/addition-intro.md).
export const INTRO = prompt("addition-intro-whole.md")();

// The list of the operations, shared by the prompt of one contribution and the prompt of a group of pieces.
// facts: the answer gives a fact sentence beside each new line, and the facts of a new file (the prompt of one
// contribution). Without them (the group prompt since overnight-task iteration 8), code makes the fact of each written
// line from the line itself, so the model writes each text once.
export function operations(facts: boolean): string {
  return OPERATIONS({ fact: facts ? OPERATION_FACT : "", "file-facts": facts ? OPERATION_FILE_FACTS : "" });
}

// The line of a need, when the call may ask for files. The line end after it is part of the blank.
const ASK = `${prompt("addition-ask.md")()}\n`;
// The blank of the writing rules of one handbook: a space and the rules, or nothing.
const writingOf = (writing: string) => (writing ? ` ${writing}` : "");

// The view with the full text of the files that a need asked for.
export const askedView = (view: string, files: string) => ASKED_FILES({ view, files });

// writing: the writing rules of one handbook (## Writing of rules.md), after the general rules. The tests give none.
export function operationsPrompt(contribution: string, view: string, canAsk: boolean, intro = INTRO, writing = ""): string {
  return CONTRIBUTION({ intro, writing: writingOf(writing), operations: operations(true), ask: canAsk ? ASK : "", view, contribution });
}

// The prompt of a request: the owner asks for a change in the
// words of the request. The same operations and the same writing rules as a contribution. The keep and drop lines of
// rules.md are not in it: the owner decides.
export function requestPrompt(request: string, view: string, canAsk: boolean, intro = INTRO, writing = ""): string {
  return REQUEST({ intro, writing: writingOf(writing), operations: operations(true), ask: canAsk ? ASK : "", view, request });
}

// One piece of a group: its label (the piece ID of the extraction) and its text.
export type Piece = { label: string; text: string };

// sentencesOf: the sentences of a piece, in sentences.ts.
export { sentencesOf };

// The pieces block of a group prompt: the sentences of each piece with their numbers. only: the numbers to show (the
// second call for the sentences); with none, all.
function piecesBlock(pieces: Piece[], only?: Map<string, number[]>): string {
  return pieces.map((piece) => {
    const shown = sentencesOf(piece.text).map((sentence, index) => ({ number: index + 1, sentence }))
      .filter((item) => !only || (only.get(piece.label) ?? []).includes(item.number));
    return `<piece label="${piece.label}">\n${shown.map((item) => `${item.number}. ${item.sentence}`).join("\n")}\n</piece>`;
  }).join("\n");
}

// The prompt of a group of pieces of one session (the gateway, option grouped): one answer adds all of them. Each
// operation names the pieces that it serves, and each piece gets one sentence, so the record of each piece stays.
// Overnight-task iteration 5 tried a sentence only for a piece with no operation, and compact JSON: fewer visible
// tokens, but more thinking and one lost fact on the 10 XL pieces, so this form stays (iteration-5.md has the other).
// Iteration 8: the form of iteration 2, with no "fact" beside a line and no "facts" of a new file (operations(false)):
// code makes the fact of each written line (applyOperations).
// sentences (iteration 7, off by default since iteration 8): code numbers the sentences of each piece, and the answer
// starts with a verdict for each sentence (group.ts checks the verdicts).
export function groupPrompt(pieces: Piece[], view: string, canAsk: boolean, intro = INTRO, writing = "", sentences = false): string {
  const labels = pieces.map((piece) => `"${piece.label}"`).join(", ");
  // The answer form without the sentences ends with a line end, so a blank line comes before the next line.
  const answer = sentences ? GROUP_ANSWER_SENTENCES({ verdicts: VERDICTS }) : `${GROUP_ANSWER()}\n`;
  const block = sentences ? piecesBlock(pieces) : pieces.map((piece) => `<piece label="${piece.label}">\n${piece.text.trim()}\n</piece>`).join("\n");
  return GROUP({ intro, writing: writingOf(writing), answer, labels, operations: operations(false), ask: canAsk ? ASK : "", view, pieces: block });
}

// The prompt of the second call for the sentences (iteration 7): the operations of the first answer are applied, and the
// view shows the handbook after them. Only the sentences with no verdict or with 0 are in the pieces block, with their
// numbers. The answer writes each one that is new information, or gives the id that holds it, or keeps 0 with a reason.
export function sentencesPrompt(pieces: Piece[], only: Map<string, number[]>, view: string, intro = INTRO, writing = ""): string {
  const asked = pieces.filter((piece) => only.get(piece.label)?.length);
  return SENTENCES({ intro, writing: writingOf(writing), verdicts: VERDICTS, operations: operations(false), view, pieces: piecesBlock(asked, only) });
}

// The JSON object of the answer: the text from the first { to the last }.
const NOT_JSON = "the answer is not one JSON object";
export function parse(answer: string): Answer {
  try {
    return JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));
  } catch {
    return { error: `${NOT_JSON}: ${answer.slice(0, 300)}` };
  }
}

// An answer that could not be parsed: no operation of it applies (the gateway falls back to one call for each piece).
export const notJson = (answer: Answer) => !!answer.error?.startsWith(NOT_JSON);

// A refusal of one operation, in plain words for the review. Code writes its message; no JSON of the answer is in it.
class Refused extends Error {}

// A path that stays inside the handbook.
function inside(handbook: string, path: string): string {
  if (typeof path !== "string" || !path.trim()) throw new Refused("The change names no file.");
  const clean = normalize(path).replace(/^(\.\/)+/, "");
  if (clean.startsWith("..") || clean.startsWith("/")) throw new Refused(`The path ${path.slice(0, 80)} is outside the handbook.`);
  return join(handbook, clean);
}

// The position of a text that must be in the file one time only.
function findOnce(text: string, part: string): number {
  const count = part ? text.split(part).length - 1 : 0;
  if (count !== 1) throw new Refused(`The text "${part.split("\n")[0]!.slice(0, 80)}" is in the file ${count} times, not 1 time.`);
  return text.indexOf(part);
}

const lineEnd = (text: string, at: number) => (text.indexOf("\n", at) === -1 ? text.length : text.indexOf("\n", at));
const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const marker = /^\s*(?:[-*]|\d+\.)\s+/;

// A text with nothing in it: empty, spaces, or only a list marker. An operation must not write it (overnight-task
// iteration 2: an empty add wrote two blank lines and a ledger entry with no fact and no span).
const blank = (text: unknown) => typeof text !== "string" || text.replace(marker, "").trim() === "";
// The fact of a new line: the fact of the answer, or the line itself when the answer gives none or an empty one.
const factOr = (fact: unknown, line: string) => (blank(fact) ? line : (fact as string).trim());
// The fact that code makes from a written line (iteration 8): the line without its list marker, as its span.
const lineFact = (text: string) => text.trim().replace(marker, "");

// The entries of a new file with no facts in the answer (iteration 8): one for each line of information (the rule of
// keep in ledger.ts), with the line without its list marker as its span and its fact, and the heading path at the line
// as its section. A line whose span is in the file more than one time gets no entry: a later update by its id could
// not find its place (findOnce).
function linesOf(text: string): { section: string; fact: string }[] {
  return lineRows(text).filter((row) => row.information).map((row) => ({ section: sectionAt(text, row.start), fact: lineFact(row.text) }))
    .filter((line) => !blank(line.fact) && text.split(line.fact).length === 2);
}

// A new line takes the form of the line before it. After a list item, one line of text becomes the next item of that
// list, with the same marker, also when the model left the marker out. A numbered list counts on, and the items after it
// move up by one. A list item goes right under the line before it. A paragraph, and a list after a paragraph, get a blank line.
function insertAt(text: string, at: number, add: string): string {
  let line = add.trim();
  const before = text.slice(lineStart(text, at), at);
  const previous = before.match(marker)?.[0];
  if (previous && !line.includes("\n")) {
    const number = previous.match(/(\d+)\./)?.[1];
    line = `${number ? previous.replace(number, String(Number(number) + 1)) : previous}${line.replace(marker, "")}`;
    const rest = number ? renumber(text.slice(at), Number(number) + 1, previous.match(/^\s*/)![0]) : text.slice(at);
    return `${text.slice(0, at)}\n${line}${rest}`;
  }
  return `${text.slice(0, at)}${previous && marker.test(line) ? "\n" : "\n\n"}${line}${text.slice(at)}`;
}

// The numbered items right after a new item: each one moves up by one, until the list ends.
function renumber(rest: string, from: number, indent: string): string {
  const lines = rest.split("\n");
  let next = from + 1;
  for (let index = 1; index < lines.length; index++) {
    const found = lines[index]!.match(new RegExp(`^${indent}(\\d+)\\.\\s`));
    if (!found) break;
    lines[index] = lines[index]!.replace(`${found[1]}.`, `${next++}.`);
  }
  return lines.join("\n");
}

// The form of a new file, as in the other files of a handbook: one blank line before and after each heading,
// and no more than one blank line in a row. Lines in a code block stay as they are.
function blankLines(text: string): string {
  const out: string[] = [];
  let code = false;
  for (const line of text.trim().split("\n")) {
    if (/^\s*```/.test(line)) code = !code;
    const heading = !code && /^#{1,6} /.test(line);
    if (heading && out.length && out[out.length - 1] !== "") out.push("");
    if (!code && out.length && out[out.length - 1] !== "" && /^#{1,6} /.test(out[out.length - 1]!) && line !== "") out.push("");
    if (!code && line.trim() === "" && out[out.length - 1] === "") continue;
    out.push(code ? line : line.trimEnd());
  }
  return `${out.join("\n")}\n`;
}


// The end of the last line with text in a section. The section is named by its heading, or by the last part of a heading path.
// The title of the file (its # heading) counts as a section: the line goes at the end of the file (a daily-use trial, 2026-10-31).
function sectionEnd(text: string, section: string): number {
  const title = section.split(/>|\//).pop()!.replace(/^#+\s*/, "").trim().toLowerCase();
  const all = headings(text, true);
  const start = all.find((heading) => heading.title.toLowerCase() === title);
  if (!start) throw new Refused(`The file has no heading "${section.slice(0, 80)}".`);
  const next = all.find((heading) => heading.at > start.at && heading.level <= start.level);
  return text.slice(0, next ? next.at : text.length).trimEnd().length;
}

// Removes a span. When the span is whole lines (a list item, a sentence alone, or lines with the line ends around
// them), the lines go too. A list marker in the span or not in it is the same line. Blank lines and spaces are tidied
// only at the place of the removal, so a code block in another part of the file stays as it is.
export function removeSpan(text: string, span: string): string {
  const at = findOnce(text, span);
  const from = at + (span.length - span.trimStart().length);
  const core = span.trim();
  const start = lineStart(text, from);
  const end = lineEnd(text, from + core.length);
  const line = text.slice(start, end);
  const bareLine = (value: string) => value.trim().replace(marker, "").trim();
  if (line.trim() === core || bareLine(line) === bareLine(core)) {
    const left = text.slice(0, start);
    let right = text.slice(end + 1);
    // No blank line at the top, none at the end, and no two blank lines in a row where the lines were.
    if (!left.trim() || left.endsWith("\n\n")) right = right.replace(/^\n+/, "");
    return !right.trim() ? `${left.replace(/\n+$/, "")}${left.trim() ? "\n" : ""}` : `${left}${right}`;
  }
  const left = text.slice(0, at), right = text.slice(at + span.length);
  return left.endsWith(" ") && right.startsWith(" ") ? `${left}${right.slice(1)}` : `${left}${right}`;
}

// A fact id that the model copied from the coded view into a new line ("e217: ...", "- e-new: ..."). The view shows each
// fact as "<id>: <sentence>", and a model can write that form back (a daily-use trial, 2026-10-31). Code removes the id.
const COPIED_ID = /^(\s*(?:[-*+]|\d+\.)?\s*)e(?:\d+|-new):\s+/gm;
function withoutCopiedIds(operation: Operation): Operation {
  if ((operation.op === "add" || operation.op === "new_file") && typeof operation.text === "string") return { ...operation, text: operation.text.replace(COPIED_ID, "$1") };
  if (operation.op === "update" && typeof operation.new_text === "string") return { ...operation, new_text: operation.new_text.replace(COPIED_ID, "$1") };
  return operation;
}

// The file of an operation that names a fact but no file (gtasks, 2026-11-11: the answer wrote {"op": "add", "id": "e32",
// "after": "e32", "text": ...} with no file, and the add failed on a path that was undefined). The "id" of an add with no
// "after", or with the same "after", is its "after". With no file, an add gets the file of its "after" fact from the
// ledger, and an update or a supersede the file of its "id" fact, so the record of the proposal names the file.
// Code guesses nothing else: a fact that is not current leaves the operation as it is, and the apply refuses it.
function resolved(operation: Operation, ledger: Ledger): Operation {
  const currentFile = (id: unknown) => (typeof id === "string" ? ledger.entries.find((found) => found.id === id && found.status === "current")?.file : undefined);
  if (operation.op === "update" || operation.op === "supersede") {
    const file = typeof operation.file === "string" && operation.file.trim() ? undefined : currentFile(operation.id);
    return file ? { ...operation, file } : operation;
  }
  if (operation.op !== "add") return operation;
  const { id, ...rest } = operation as Extract<Operation, { op: "add" }> & { id?: unknown };
  const named = typeof id === "string" && !!id.trim() && (rest.after === undefined || rest.after === id);
  const fixed: Extract<Operation, { op: "add" }> = named ? { ...rest, after: id as string } : operation;
  if (typeof fixed.file === "string" && fixed.file.trim()) return fixed;
  const file = currentFile(fixed.after);
  return file ? { ...fixed, file } : fixed;
}

// The short name of an operation in a reason: what it does and where. Each part is one line and cut, so no long text of
// the answer is in a reason.
function nameOf(operation: Operation): string {
  const raw = operation as Record<string, unknown>;
  const short = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().split("\n")[0]!.slice(0, 80) : null);
  const id = short(raw.id), file = short(raw.file), after = short(raw.after);
  if (raw.op === "update") return id ? `The update of ${id}` : file ? `The update in ${file}` : "An update";
  if (raw.op === "supersede") return id ? `The removal of ${id}` : "A removal";
  if (raw.op === "add") return file ? `The add to ${file}` : after ? `The add after ${after}` : "An add";
  if (raw.op === "new_file") return file ? `The new file ${file}` : "A new file";
  if (raw.op === "remove_file") return file ? `The removal of the file ${file}` : "A removal of a file";
  return "A change of an unknown kind";
}

// The reason of a refused operation: its name and the message. A message that code did not write (an error of the file
// system) keeps only its first line.
function reasonOf(operation: Operation, error: unknown): string {
  const message = error instanceof Refused ? error.message : `It could not be written: ${String((error as Error)?.message ?? error).split("\n")[0]!.slice(0, 160)}`;
  return `${nameOf(operation)}: ${message}`;
}

// Applies the operations in order, and updates the ledger from the same answer.
// An operation that cannot apply is refused alone, with a reason in plain words; the other operations still apply
// (gtasks, 2026-11-11). operations: each operation as it applied, with the file that code found for it, and with its
// reason when it was refused. errors: the reasons, and the notes of the facts of a new file.
// protect: a line that update, supersede, and remove_file must not change, by the rules of the handbook (the gateway
// gives it). exclude: a path that the settings of the handbook exclude (the gateway gives it); remove_file refuses it.
// "rules" of exclude: the rules file of the handbook; every operation on it is refused.
export function applyOperations(handbook: string, ledger: Ledger, operations: Operation[], protect?: (line: string) => boolean, exclude?: (path: string, newFile?: boolean) => boolean | "rules"): { errors: string[]; lost: Entry[]; operations: Applied[] } {
  const errors: string[] = [];
  const applied: Applied[] = [];
  const touched = new Set<string>();
  // The files that a remove_file of this answer removed: a later operation on one of them is refused.
  const removed = new Set<string>();
  const clean = (path: unknown) => (typeof path === "string" ? normalize(path).replace(/^(\.\/)+/, "") : "");
  const notRemoved = (path: unknown) => {
    if (removed.has(clean(path))) throw new Refused(`The file ${String(path).slice(0, 80)} is removed by an earlier change of this proposal.`);
  };
  const current = (id: unknown) => {
    if (typeof id !== "string" || !id.trim()) throw new Refused("The change names no fact id.");
    const entry = ledger.entries.find((found) => found.id === id && found.status === "current");
    if (!entry) throw new Refused(`The fact ${id.slice(0, 40)} is not in the handbook.`);
    return entry;
  };
  const read = (path: string) => readFileSync(inside(handbook, path), "utf8");
  const write = (path: string, text: string) => {
    writeFileSync(inside(handbook, path), text);
    touched.add(path);
  };
  // The whole line that holds a span. A protected line refuses the operation.
  const guard = (text: string, span: string) => {
    const at = findOnce(text, span);
    const line = text.slice(lineStart(text, at), lineEnd(text, at + span.length));
    if (protect?.(line)) throw new Refused(`The line is protected by the rules of the handbook: "${line.slice(0, 80)}".`);
    return at;
  };
  const newEntry = (file: string, section: string, fact: string, span: string) => {
    if (!isIndex(file)) ledger.entries.push({ id: `e${ledger.next++}`, file, section, fact, span, words: [], status: "current" });
  };

  for (const given of operations) {
    const fixed = resolved(given, ledger);
    const operation = withoutCopiedIds(fixed);
    try {
      if ("file" in operation) {
        const closed = exclude?.(clean(operation.file), operation.op === "new_file");
        if (closed === "rules") throw new Refused(`${String(operation.file).slice(0, 80)} holds the rules of the handbook. A proposal does not change it.`);
        if (closed) throw new Refused(`${String(operation.file).slice(0, 80)} is not a Markdown file that gcontext may change.`);
      }
      if (operation.op === "update" && !operation.id) {
        // Text with no fact id, for example a heading. The sections of the entries of the file follow a new heading.
        if (!operation.file) throw new Refused("The change names no fact id and no file.");
        if (!operation.span || blank(operation.span)) throw new Refused("The change names no fact id and no text of the file to replace.");
        notRemoved(operation.file);
        const text = read(operation.file);
        const at = guard(text, operation.span);
        if (blank(operation.new_text)) {
          // Empty new text removes the span (2026-11-14): for example the line of a guide that links to a removed file.
          // The sections of the entries of the file come from the headings that stay.
          const next = removeSpan(text, operation.span);
          write(operation.file, next);
          for (const entry of ledger.entries.filter((found) => found.file === operation.file && next.includes(found.span))) entry.section = sectionAt(next, next.indexOf(entry.span));
        } else {
          write(operation.file, `${text.slice(0, at)}${operation.new_text}${text.slice(at + operation.span.length)}`);
          for (const entry of ledger.entries.filter((found) => found.file === operation.file)) entry.section = entry.section.replace(operation.span, operation.new_text);
        }
      } else if (operation.op === "update") {
        // By fact id, empty text stays refused: supersede removes a fact, and an empty update may be a lost text.
        if (blank(operation.new_text)) throw new Refused("The change has no new text. A fact that goes is a supersede.");
        const entry = current(operation.id);
        const text = read(entry.file);
        const at = guard(text, entry.span);
        write(entry.file, `${text.slice(0, at)}${operation.new_text}${text.slice(at + entry.span.length)}`);
        entry.span = operation.new_text.trim();
        // With no fact in the answer, the new line is the fact (iteration 8). Before, an absent fact kept the old one.
        entry.fact = factOr(operation.fact, lineFact(operation.new_text));
      } else if (operation.op === "supersede") {
        const entry = current(operation.id);
        guard(read(entry.file), entry.span);
        write(entry.file, removeSpan(read(entry.file), entry.span));
        entry.status = "superseded";
      } else if (operation.op === "add") {
        if (blank(operation.text)) throw new Refused("The change has no text.");
        notRemoved(operation.file);
        // The fact first: an add after a fact that is not in the handbook gets that reason, not "no file".
        const after = operation.after ? current(operation.after) : undefined;
        if (!existsSync(inside(handbook, operation.file))) throw new Refused(`The file ${operation.file.slice(0, 80)} does not exist.`);
        const text = read(operation.file);
        if (after && after.file !== operation.file) throw new Refused(`The fact ${after.id} is in ${after.file}, not in ${operation.file}.`);
        const anchor = after?.span ?? operation.after_span;
        const at = anchor ? lineEnd(text, findOnce(text, anchor) + anchor.length)
          : operation.section ? sectionEnd(text, operation.section) : text.trimEnd().length;
        write(operation.file, insertAt(text, at, operation.text));
        newEntry(operation.file, sectionAt(text, at), factOr(operation.fact, lineFact(operation.text)), lineFact(operation.text));
      } else if (operation.op === "new_file") {
        if (blank(operation.text)) throw new Refused("The change has no text.");
        notRemoved(operation.file);
        const file = inside(handbook, operation.file);
        if (existsSync(file)) throw new Refused(`The file ${operation.file.slice(0, 80)} already exists.`);
        mkdirSync(dirname(file), { recursive: true });
        const text = blankLines(operation.text);
        write(operation.file, text);
        // With no facts in the answer (the group prompt since iteration 8), one entry for each line of information.
        if (!Array.isArray(operation.facts) || !operation.facts.length) linesOf(text).forEach((line) => newEntry(operation.file, line.section, line.fact, line.fact));
        for (const fact of Array.isArray(operation.facts) ? operation.facts : []) {
          if (blank(fact.span)) errors.push(`${operation.file}: the fact "${fact.fact}" has no span; no entry`);
          else if (text.includes(fact.span)) newEntry(operation.file, sectionAt(text, text.indexOf(fact.span)), factOr(fact.fact, fact.span), fact.span);
          else errors.push(`${operation.file}: the span of the fact "${fact.fact}" is not in the new file; no entry`);
        }
      } else if (operation.op === "remove_file") {
        // The whole file goes from the staged copy, and its facts leave the fact index, as a build does for a file that
        // is gone. A folder that holds no file after it goes too. Accept removes them from the handbook.
        const file = inside(handbook, operation.file);
        const path = clean(operation.file);
        if (path.split("/").some((part) => part.startsWith("."))) throw new Refused(`The file ${operation.file.slice(0, 80)} is a hidden file.`);
        if (path === "index.md") throw new Refused("The root index.md is the guide of the handbook. It cannot be removed.");
        if (exclude?.(path)) throw new Refused(`The settings of the handbook exclude ${operation.file.slice(0, 80)}.`);
        notRemoved(path);
        if (!existsSync(file)) throw new Refused(`The file ${operation.file.slice(0, 80)} does not exist.`);
        const kept = readFileSync(file, "utf8").split("\n").find((line) => protect?.(line));
        if (kept !== undefined) throw new Refused(`The file holds a line that the rules of the handbook protect: "${kept.slice(0, 80)}".`);
        unlinkSync(file);
        for (let folder = dirname(file); folder.startsWith(`${handbook}/`) && !readdirSync(folder).length; folder = dirname(folder)) rmdirSync(folder);
        ledger.entries = ledger.entries.filter((entry) => entry.file !== path);
        delete ledger.files[path];
        touched.delete(path);
        removed.add(path);
        applied.push({ ...fixed, file: path });
        continue;
      } else {
        throw new Refused("Code does not know this kind of change.");
      }
      applied.push(fixed);
    } catch (error) {
      const reason = reasonOf(fixed, error);
      errors.push(reason);
      applied.push({ ...fixed, refused: reason });
    }
  }

  // The ledger follows the files: a new hash for each touched file, and no entry whose span is gone.
  const lost: Entry[] = [];
  for (const path of [...touched].filter((path) => !isIndex(path))) {
    const text = read(path);
    ledger.files[path] = fileRecord(text);
    for (const entry of ledger.entries.filter((found) => found.file === path && found.status === "current" && !text.includes(found.span))) lost.push(entry);
  }
  ledger.entries = ledger.entries.filter((entry) => !lost.includes(entry));
  return { errors, lost, operations: applied };
}
