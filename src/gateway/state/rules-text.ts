import type { Line, Lines } from "../contracts/unit.js";

// The text of rules.md: the one parser and the line edits of the Rules page. Pure
// functions with no file access, so the viewer runs them in the browser too. parseRules of state/rules.ts is readRules
// with the IDs of the lines of gcontext, and it throws where readRules gives a note that stops a capture.
//
// The form of rules.md. It is the only form since 2026-11-08 (the maintainer: "no backwards compatibility").
// - The free text at the top, before the first section, is the purpose and the agents of the handbook.
// - A section starts at a heading whose text is Keep, Drop, Writing, or Folders, at any level, in any case. It ends at the next
//   heading. Keep: the keep lines. Drop: the drop lines; a drop line wins over a keep line. Writing: how the proposal
//   writes into the handbook files. The text under another heading after the top text is not a section.
// - A line of Keep and Drop is "- <id>: <text>". The ID is lowercase words with hyphens. A rule of Writing is a list
//   item "- <text>".
// - A line indented by two spaces or more, directly under a line or a rule, joins its text with one space.
// - Folders has one child heading for each folder path. The path ends in /. Its list items are only
//   "- keep: <text>" and "- drop: <text>". Other nonempty text stops a capture.
// - Any other line of Keep and Drop is prose. The parser skips it, and gives a note.
// - These give a note that stops a capture: a heading Rules, Handling rules, or Ban of the old form; a line with the ID
//   of a line of gcontext (extraction/gcontext-rules.md); a text of Writing that is not a list item; and an ID that is
//   there twice across Keep and Drop. Such a line is not a keep line or a drop line.
// The drop lines keep the internal name ban: the extraction prompt names them so.
//
// brief: the text that the extraction gets: the whole file without its Writing section. A file with no Writing section
// gives its text unchanged. writing: the text of the Writing section. writingLines: its rules, one for each list item.

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const ITEM = /^\s*-\s+([a-z0-9]+(?:-[a-z0-9]+)*):\s*(.*)$/;
const CONTINUATION = /^ {2,}\S/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+\.)\s+(.*)$/;
const LIST_MARK = /^\s*(?:[-*+]|\d+\.)\s+/;

type Section = "keep" | "ban" | "writing" | "folders";
const SECTIONS: Record<string, Section> = { keep: "keep", drop: "ban", writing: "writing", folders: "folders" };
// The headings of the old form. The parser refuses them.
const OLD_SECTIONS = new Set(["rules", "handling rules", "ban"]);

export type FolderRule = { folder: string; keep?: string; drop?: string };
export type Rules = Lines & { purpose: string; writing: string; writingLines: string[]; folders: FolderRule[]; brief: string };
// What the parser says about one line of the file, by its line number from 1. skipped: a line of Keep or Drop that is
// not read as a line; list is true when it starts with a list mark, as a line does. twice: an ID that is there twice.
// gcontext: a line with the ID of a line of gcontext. section: a heading of the old form, as written; id is its name in
// small letters. writing: the first line of a text of Writing that is not a list item.
export type RulesNote = { line: number; kind: "skipped" | "twice" | "gcontext" | "section" | "writing" | "folders"; text: string; id?: string; list?: boolean };

// One line of the file as the parser reads it: its offsets with its line end, its section (null: the top text, other:
// under a heading that is not a section), and in Keep, Drop, and Writing its item (a line or a rule), or the item that
// it continues. old: a heading of the old form, as written, with id its name in small letters.
type Row = {
  start: number; end: number; raw: string; section: Section | "other" | null; kind: "heading" | "item" | "continuation" | "text";
  id?: string; text?: string; item?: Row; old?: string; folder?: string; folderField?: "keep" | "drop";
};

function rowsOf(text: string): Row[] {
  const rows: Row[] = [];
  let section: Section | "other" | null = null;
  let item: Row | null = null;
  let sectionLevel = 0;
  let folder: string | undefined;
  let at = 0;
  for (const part of text.split(/(?<=\n)/)) {
    const raw = part.replace(/\r?\n$/, "");
    const row: Row = { start: at, end: at + part.length, raw, section, kind: "text" };
    at += part.length;
    const heading = HEADING.exec(raw);
    if (heading) {
      const name = heading[2]!.trim().toLowerCase();
      const level = heading[1]!.length;
      const found = SECTIONS[name] ?? null, old = OLD_SECTIONS.has(name);
      if (section === "folders" && level > sectionLevel) {
        section = "folders";
        folder = level === sectionLevel + 1 && heading[2]!.trim().endsWith("/") ? heading[2]!.trim().replace(/^\/+/, "") : undefined;
        Object.assign(row, { section, kind: "heading", ...(folder && { folder }) });
      } else {
        if (found || old || section !== null) section = found ?? "other";
        sectionLevel = found ? level : 0;
        folder = undefined;
        Object.assign(row, { section, kind: "heading" });
      }
      if (old) Object.assign(row, { old: `${heading[1]} ${heading[2]!.trim()}`, id: name });
      item = null;
    } else if (section === "folders") {
      const rule = /^\s*-\s+(keep|drop):\s*(.+?)\s*$/.exec(raw);
      if (rule && folder) Object.assign(row, { kind: "item", folder, folderField: rule[1] as "keep" | "drop", text: rule[2]!.trim() });
    } else if (section === "keep" || section === "ban" || section === "writing") {
      const line = section === "writing" ? null : ITEM.exec(raw), rule = section === "writing" ? LIST_ITEM.exec(raw) : null;
      if (line) { Object.assign(row, { kind: "item", id: line[1]!, text: line[2]!.trim() }); item = row; }
      else if (rule) { Object.assign(row, { kind: "item", text: rule[1]!.trim() }); item = row; }
      else if (item && CONTINUATION.test(raw)) Object.assign(row, { kind: "continuation", item });
      // Prose, or an empty line: the item above ends here.
      else item = null;
    }
    rows.push(row);
  }
  return rows;
}

// The parser. builtIn: the IDs of the lines of gcontext. It throws nothing: a problem is a note.
export function readRules(text: string, builtIn: ReadonlySet<string>): Rules & { notes: RulesNote[] } {
  const lines: Lines = { keep: [], ban: [] };
  const notes: RulesNote[] = [];
  const seen = new Set<string>();
  const purpose: string[] = [], writing: string[] = [];
  const folders: FolderRule[] = [];
  const byFolder = new Map<string, FolderRule>();
  // The rules of Writing, and the text of each item row that its continuation rows join. A line with a note has none.
  const rules: { text: string }[] = [];
  const texts = new Map<Row, { text: string }>();
  // The parts of brief, with their line ends as they are.
  const brief: string[] = [];
  const rows = rowsOf(text);
  rows.forEach((row, index) => {
    const line = index + 1, trimmed = row.raw.trim();
    if (row.section !== "writing" && row.section !== "folders") brief.push(text.slice(row.start, row.end));
    if (row.section === null) purpose.push(row.raw);
    else if (row.section === "writing" && row.kind !== "heading") writing.push(row.raw);
    if (row.kind === "heading") {
      if (row.old) notes.push({ line, kind: "section", text: row.old, id: row.id! });
      if (row.section === "folders" && row.raw.trim().toLowerCase() !== "## folders" && !row.folder) notes.push({ line, kind: "folders", text: trimmed });
      if (row.folder) {
        if (byFolder.has(row.folder)) notes.push({ line, kind: "folders", text: trimmed });
        else { const value = { folder: row.folder }; byFolder.set(row.folder, value); folders.push(value); }
      }
      return;
    }
    if (row.kind === "continuation") {
      const owner = texts.get(row.item!);
      if (owner) owner.text = [owner.text, trimmed].filter(Boolean).join(" ");
      return;
    }
    if (row.kind === "item" && row.section === "writing") {
      const rule = { text: row.text! };
      rules.push(rule);
      texts.set(row, rule);
      return;
    }
    if (row.kind === "item") {
      if (row.section === "folders") {
        const owner = byFolder.get(row.folder!);
        if (!owner || owner[row.folderField!] !== undefined) notes.push({ line, kind: "folders", text: trimmed });
        else owner[row.folderField!] = row.text!;
        return;
      }
      const id = row.id!;
      if (builtIn.has(id)) notes.push({ line, kind: "gcontext", id, text: trimmed });
      else if (seen.has(id)) notes.push({ line, kind: "twice", id, text: trimmed });
      else { const entry: Line = { id, text: row.text! }; lines[row.section as "keep" | "ban"].push(entry); texts.set(row, entry); }
      seen.add(id);
      return;
    }
    if (!trimmed) return;
    if (row.section === "folders") notes.push({ line, kind: "folders", text: trimmed });
    if (row.section === "keep" || row.section === "ban") notes.push({ line, kind: "skipped", text: trimmed, list: LIST_MARK.test(row.raw) });
    // A text of Writing that is not a list item: one note, at its first line.
    else if (row.section === "writing") {
      const above = rows[index - 1];
      if (!(above && above.section === "writing" && above.kind === "text" && above.raw.trim())) notes.push({ line, kind: "writing", text: trimmed });
    }
  });
  const join = (part: string[]) => part.join("\n").trim();
  return { ...lines, purpose: join(purpose), writing: join(writing), writingLines: rules.map((rule) => rule.text).filter(Boolean), folders, brief: brief.join(""), notes };
}

export const twiceError = (id: string) => `rules.md: the line ID ${id} is there twice. Each keep line and each drop line needs its own ID.`;
export const WRITING_TEXT = "## Writing has text that is not a list item. Write each rule as - <text>.";
const RULES_FIX = "Move each sentence into a line under ## Keep, ## Drop, or ## Writing.";
// The words of a note that stops a capture: the problem and its fix. null: a skipped line, which does not stop it.
export function noteProblem(note: RulesNote): string | null {
  switch (note.kind) {
    case "section": return `rules.md has a ${note.text} section. ${note.id === "ban" ? "Rename it to ## Drop." : RULES_FIX}`;
    case "gcontext": return `${note.id} is a line of gcontext. Remove it from rules.md.`;
    case "writing": return WRITING_TEXT;
    case "folders": return `rules.md line ${note.line} is not valid in ## Folders: "${note.text}". Use ### <folder path>/, then - keep: <text> or - drop: <text>.`;
    case "twice": return twiceError(note.id!);
    case "skipped": return null;
  }
}
// The first problem of the file, from the top, that stops a capture, or null. parseRules throws it.
export function rulesProblem(notes: RulesNote[]): string | null {
  for (const note of notes) { const problem = noteProblem(note); if (problem) return problem; }
  return null;
}
// The refusals of a save of the Rules page (viewer/server/rules.ts), here so the page says the same words.
export const CAPTURE_RUNNING = "A capture is running. Save after it ends.";
export const CHANGED_ELSEWHERE = "The rules changed in another place. Reload.";
// The old refusal of rules with no keep line. Since 2026-11-16 (the maintainer: "Purpose is enough") no code refuses them; an
// old proof (viewer-inspection.ts) still imports the words.
export const NO_KEEP_LINE = "rules.md has no keep line. Add one under ## Keep.";
// A list line of Keep or Drop that the parser skips: a line that is lost in silence. The Rules page saves no such text.
export const notALine = (note: RulesNote) => `Line ${note.line} is not read as a line: "${note.text}". A line is "- name: text", and a name is small words with hyphens.`;

// Why the Rules page cannot save this text, or null. The text must read with no problem that stops a capture, and have
// no list line of Keep or Drop that the parser skips. Rules with no keep line save (the maintainer, 2026-11-16: "Purpose is
// enough"). base: unused, kept so the callers stay the same.
export function saveProblem(text: string, builtIn: ReadonlySet<string>, _base?: string): string | null {
  const read = readRules(text, builtIn);
  const problem = rulesProblem(read.notes);
  if (problem) return problem;
  const lost = read.notes.find((note) => note.kind === "skipped" && note.list);
  return lost ? notALine(lost) : null;
}

// The parts that the Rules page shows. purpose and agents: the text after "Purpose:" and "Agents:" of the first such
// line of the top text, else empty. writing: the rules of Writing.
export type RulesParts = { purpose: string; agents: string; keep: Line[]; ban: Line[]; writing: string[] };
export function rulesParts(rules: Rules): RulesParts {
  const top = rules.purpose.split("\n").map((line) => line.trim());
  const field = (name: string) => { const found = top.find((line) => line.toLowerCase().startsWith(`${name}:`)); return found ? found.slice(name.length + 1).trim() : ""; };
  return { purpose: field("purpose"), agents: field("agents"), keep: rules.keep, ban: rules.ban, writing: rules.writingLines };
}

// The name of a line on the page: its ID with spaces, first letter capital. The ID stays in the title.
export const lineName = (id: string) => id.replace(/-/g, " ").replace(/^./, (first) => first.toUpperCase());

// ---------- the line edits ----------
// Each edit changes only the lines of its line, and keeps every other byte. A line is matched by "- <id>:" exactly, as the
// parser reads it, so run never matches run-number. An edit throws with the words for the page when it cannot act.

export const LINE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const LINE_NAME = "A name is small words with hyphens, for example task-steps.";
export const BUILT_IN = "gcontext has this line.";
export const NO_TEXT = "Write what the line says.";
const NOT_THERE = "This line is not in rules.md any more. Reload.";
const TWO_WRITING = "rules.md has more than one Writing section. Change it with Edit the file.";

// The text of a line: one line, with single spaces.
export const lineText = (value: string) => value.replace(/\s+/g, " ").trim();

// Why a new name cannot be a line, or null.
export function nameProblem(text: string, name: string, builtIn: ReadonlySet<string>): string | null {
  if (!LINE_ID.test(name)) return LINE_NAME;
  if (builtIn.has(name)) return BUILT_IN;
  const read = readRules(text, builtIn);
  if ([...read.keep, ...read.ban].some((line) => line.id === name)) return `${name} is there already. Each line needs its own name.`;
  return null;
}

const lineEnd = (text: string, row: Row) => text.slice(row.start + row.raw.length, row.end);
const splice = (text: string, start: number, end: number, value: string) => text.slice(0, start) + value + text.slice(end);
const valueOf = (value: string) => { const clean = lineText(value); if (!clean) throw new Error(NO_TEXT); return clean; };
// The rows of one item: its item row, then its continuation rows.
const rowsOfItem = (rows: Row[], item: Row) => [item, ...rows.filter((row) => row.item === item)];

// The rows of the line with this ID.
function rowsOfLine(rows: Row[], id: string): Row[] {
  const item = rows.find((row) => row.kind === "item" && row.id === id);
  if (!item) throw new Error(NOT_THERE);
  return rowsOfItem(rows, item);
}

// A new text for the line with this ID. Its continuation lines go: the text is one line now.
export function setLine(text: string, id: string, value: string): string {
  const rows = rowsOfLine(rowsOf(text), id);
  const first = rows[0]!, last = rows.at(-1)!;
  const prefix = first.raw.slice(0, first.raw.indexOf(":", first.raw.indexOf(id)) + 1);
  return splice(text, first.start, last.end, `${prefix} ${valueOf(value)}${lineEnd(text, last)}`);
}

// The line with this ID goes, with its continuation lines.
export function removeLine(text: string, id: string): string {
  const rows = rowsOfLine(rowsOf(text), id);
  return splice(text, rows[0]!.start, rows.at(-1)!.end, "");
}

// Inserts a list line after the anchor row: directly under a list line, else after a blank line. A file or a section with
// no section of this kind gets the section at the end.
function insertAfter(text: string, anchor: Row, line: string, list: boolean): string {
  const end = lineEnd(text, anchor);
  if (list) return splice(text, anchor.end, anchor.end, end ? `${line}${end}` : `\n${line}`);
  return splice(text, anchor.end, anchor.end, end ? `\n${line}\n` : `\n\n${line}\n`);
}
const appendSection = (text: string, heading: string, line: string) => `${text}${text && !text.endsWith("\n") ? "\n" : ""}${text ? "\n" : ""}## ${heading}\n\n${line}\n`;
// The last row with text of the last section of this kind, from its heading on.
function sectionEnd(rows: Row[], section: Section): Row | null {
  const heading = rows.findLastIndex((row) => row.kind === "heading" && row.section === section);
  if (heading < 0) return null;
  let last = rows[heading]!;
  for (const row of rows.slice(heading + 1)) { if (row.kind === "heading") break; if (row.raw.trim()) last = row; }
  return last;
}

// A new line at the end of Keep (keep) or Drop (ban). The name must be a new ID of the right form.
export function addLine(text: string, section: "keep" | "ban", id: string, value: string, builtIn: ReadonlySet<string>): string {
  const problem = nameProblem(text, id, builtIn);
  if (problem) throw new Error(problem);
  const line = `- ${id}: ${valueOf(value)}`;
  const rows = rowsOf(text);
  const last = rows.findLast((row) => row.section === section && (row.kind === "item" || row.kind === "continuation"));
  if (last) return insertAfter(text, last, line, true);
  const end = sectionEnd(rows, section);
  return end ? insertAfter(text, end, line, false) : appendSection(text, section === "keep" ? "Keep" : "Drop", line);
}

// A new purpose: the first "Purpose:" line of the top text gets the new text, as one line. A file with no such line gets
// one after the heading of its top text, else at the start. Every other byte stays.
export function setPurpose(text: string, value: string): string {
  const line = `Purpose: ${valueOf(value)}`;
  const top = rowsOf(text).filter((row) => row.section === null);
  const found = top.find((row) => row.kind !== "heading" && /^purpose:/i.test(row.raw.trim()));
  if (found) return splice(text, found.start, found.end, `${line}${lineEnd(text, found)}`);
  const heading = top.find((row) => row.kind === "heading");
  if (heading) return splice(text, heading.end, heading.end, `${lineEnd(text, heading) ? "" : "\n"}\n${line}\n`);
  return `${line}\n\n${text}`;
}

// The Writing section as the edits see it: its heading, and the rows of each rule, in order. A list item with no text is
// no rule, as in readRules, so the numbers of the rules are the same.
function writingOf(text: string) {
  const rows = rowsOf(text);
  const headings = rows.filter((row) => row.kind === "heading" && row.section === "writing");
  if (headings.length > 1) throw new Error(TWO_WRITING);
  const parts = rows.filter((row) => row.section === "writing" && row.kind === "item").map((item) => rowsOfItem(rows, item))
    .filter((part) => part.some((row) => row.kind === "item" ? row.text : row.raw.trim()));
  return { rows, heading: headings[0] ?? null, parts };
}
function writingPart(writing: ReturnType<typeof writingOf>, index: number) {
  const part = writing.parts[index];
  if (!part) throw new Error(NOT_THERE);
  return part;
}

// A new text for Writing rule number index, from 0. It keeps the list mark of the rule.
export function setWriting(text: string, index: number, value: string): string {
  const part = writingPart(writingOf(text), index);
  const first = part[0]!, last = part.at(-1)!;
  const mark = LIST_MARK.exec(first.raw)![0];
  return splice(text, first.start, last.end, `${mark}${valueOf(value)}${lineEnd(text, last)}`);
}

// Writing rule number index goes, with its continuation lines.
export function removeWriting(text: string, index: number): string {
  const part = writingPart(writingOf(text), index);
  return splice(text, part[0]!.start, part.at(-1)!.end, "");
}

// A new Writing rule at the end. A file with no Writing section gets one at the end.
export function addWriting(text: string, value: string): string {
  const writing = writingOf(text);
  const line = `- ${valueOf(value)}`;
  if (!writing.heading) return appendSection(text, "Writing", line);
  const last = writing.parts.at(-1)?.at(-1);
  if (last) return insertAfter(text, last, line, true);
  return insertAfter(text, sectionEnd(writing.rows, "writing")!, line, false);
}
