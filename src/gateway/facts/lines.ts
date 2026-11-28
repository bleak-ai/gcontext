// The fact index by code: one entry for each line of
// information of a content file, with no model call. It is version C of the report of the private fact entries bench, built
// exactly as compare.ts built it there:
// - a line of information is a row of lineRows (ledger.ts) with information: not blank, not a heading, not a code
//   fence, not a table separator. keep() of the Claude build and the new files of an addition use the same rule;
// - span and fact: the line without the spaces at its ends and without its list marker ("- ", "* ", "1. ");
// - section: the last # title of the file above the line, then the heading path of sectionAt, joined with " > ";
// - words: none. The word hits of selectMany (embeddings.ts) read the fact and the words, so the words of the line are
//   in the fact already: the test ran selectPieces on these same entries with no words.
// The embedded text stays factText of embeddings.ts: `file > section: fact`.
//
// The ways it can fail, written before the code:
// 1. An index.md gets entries. It must get none, as in the Claude build: the caller gives only the content files, and
//    codeUpdate skips every index.md that it gets.
// 2. A line gives an empty span (a list marker alone, "- "): no entry for it, as compare.ts did.
// 3. A # title inside a code block counts as the title. headings() of ledger.ts skips code blocks, so it does not.
// 4. A change of the code rule (this file) leaves old entries in the index. CODE_VERSION is in the version of the index
//    metadata (preparation.ts): a new value makes the next update read every file.
// 5. An id changes for a line that did not change, so a capture that runs on the index sees other ids. An unchanged
//    file keeps its entries. A changed file gives each new entry the id of an old current entry of the same file with
//    the same section and span, else with the same span, else a new id from ledger.next.
// 6. The entries of a file differ from the code rule although its text did not change: an operation of a capture wrote
//    an entry with the section of sectionAt (no title) or with a fact sentence from the model. codeUpdate compares the
//    entries of each file with the code entries, so the next update makes them equal, with no call.
// 7. The order of entries in the ledger differs from the order of the lines: the view (factsParts) lists the entries of
//    a section in ledger order. A changed file gets its entries in line order, at the end of the ledger.
// 8. A file that is gone keeps its entries. A gone file loses its entries and its record.
// 9. A superseded entry is lost or comes back as current. Superseded entries stay as they are, as in the diff of the
//    Claude build; only current entries are compared and replaced.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileRecord, hash, headings, isIndex, lineRows, type Entry, type Ledger } from "./ledger.js";

// The version of the code rule, part of the index metadata. Change it when the construction below changes.
export const CODE_VERSION = "lines/1";

// The list marker of a line: the same rule as lineFact of proposal/operations.ts.
const MARKER = /^\s*(?:[-*]|\d+\.)\s+/;
export const lineFact = (text: string) => text.trim().replace(MARKER, "");

export type LineEntry = Pick<Entry, "section" | "fact" | "span">;

// The entries of one text, in line order. One walk over the headings: the title is the last # heading above the line,
// and the path is the heading path of sectionAt (## to ######, a # heading does not end it), so a codeDelta of every
// file at each capture stays linear. compare.ts of the bench checks it against its own copy with sectionAt.
export function lineEntries(text: string): LineEntry[] {
  const all = headings(text, true);
  const out: LineEntry[] = [];
  const path: { level: number; title: string }[] = [];
  let title: string | undefined;
  let next = 0;
  for (const row of lineRows(text)) {
    while (next < all.length && all[next]!.at < row.start) {
      const heading = all[next++]!;
      if (heading.level === 1) { title = heading.title; continue; }
      while (path.length && path[path.length - 1]!.level >= heading.level) path.pop();
      path.push(heading);
    }
    if (!row.information) continue;
    const span = lineFact(row.text);
    if (!span) continue;
    const section = [title, path.map((heading) => heading.title).join(" > ")].filter(Boolean).join(" > ");
    out.push({ section, fact: span, span });
  }
  return out;
}

const key = (entry: LineEntry) => JSON.stringify([entry.section, entry.fact, entry.span]);
const same = (a: LineEntry[], b: LineEntry[]) => a.length === b.length && JSON.stringify(a.map(key).sort()) === JSON.stringify(b.map(key).sort());

// The files whose index differs from the code entries: a new or changed text, entries that differ (failure 6), and the
// files that are gone. files: the content files of the handbook copy (no index.md).
export function codeDelta(handbook: string, files: string[], ledger: Ledger): { changed: string[]; gone: string[] } {
  const content = files.filter((file) => !isIndex(file));
  const changed = content.filter((file) => {
    const text = readFileSync(join(handbook, file), "utf8");
    if (ledger.files[file]?.hash !== hash(text) || !ledger.files[file]?.lines) return true;
    const current = ledger.entries.filter((entry) => entry.file === file && entry.status === "current");
    return !same(current, lineEntries(text));
  });
  return { changed, gone: Object.keys(ledger.files).filter((file) => !content.includes(file)) };
}

// The update of the ledger by code for the changed and gone files. It changes the ledger in place and answers the
// count of entries of each changed file and the ids that are new.
export function codeUpdate(handbook: string, ledger: Ledger, changed: string[], gone: string[]): { facts: Record<string, number>; fresh: string[] } {
  const facts: Record<string, number> = {};
  const fresh: string[] = [];
  ledger.entries = ledger.entries.filter((entry) => !gone.includes(entry.file));
  for (const file of gone) delete ledger.files[file];
  for (const file of changed.filter((path) => !isIndex(path))) {
    const text = readFileSync(join(handbook, file), "utf8");
    const old = ledger.entries.filter((entry) => entry.file === file && entry.status === "current");
    const taken = new Set<string>();
    const reuse = (match: (entry: Entry) => boolean) => {
      const found = old.find((entry) => !taken.has(entry.id) && match(entry));
      if (found) taken.add(found.id);
      return found?.id;
    };
    const made = lineEntries(text);
    // Two passes, so an exact match (section and span) takes its id before a match by span alone.
    const ids: (string | undefined)[] = made.map((entry) => reuse((item) => item.section === entry.section && item.span === entry.span));
    made.forEach((entry, position) => { ids[position] ??= reuse((item) => item.span === entry.span); });
    const entries: Entry[] = made.map((entry, position) => {
      const id = ids[position] ?? `e${ledger.next++}`;
      if (!ids[position]) fresh.push(id);
      return { id, file, ...entry, words: [], status: "current" };
    });
    ledger.entries = [...ledger.entries.filter((entry) => !(entry.file === file && entry.status === "current")), ...entries];
    ledger.files[file] = fileRecord(text);
    facts[file] = entries.length;
  }
  return { facts, fresh };
}
