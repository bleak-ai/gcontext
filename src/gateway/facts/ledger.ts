// The fact index (the ledger in the code): one entry for each fact or step of a file, with its exact span.
// The ledger lives outside the handbook (a file in the handbook is part of the output). This file holds its shape,
// the hash of a file, the groups of files that one build call reads, and the selection of entries for one addition.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { dirname, join } from "node:path";

// Every file under a folder, as sorted paths relative to it.
export const allFiles = (handbook: string, folder = ""): string[] => readdirSync(join(handbook, folder), { withFileTypes: true })
  .sort((a, b) => a.name.localeCompare(b.name))
  .flatMap((entry) => {
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    return entry.isDirectory() ? allFiles(handbook, path) : [path];
  });

export type Entry = {
  id: string;
  file: string;
  section: string; // the heading path, for example "Limits" or "Rate limit"
  fact: string; // one self-contained sentence
  span: string; // the exact text in the file
  words: string[]; // 3 to 6 search words, from the model
  status: "current" | "superseded";
  subjects?: string[]; // the subjects of the fact, from the list of the ledger (fact-subjects only)
};
// A subject is what a reader looks up, for example "refund window". Facts in different files that change together share one.
export type Subject = { name: string; about: string };
// lines: the keys of the lines of the file that the ledger saw (lineKey), so a later build knows which lines are new
// (overnight-task iteration 3). A ledger from before has no lines.
export type FileRecord = { hash: string; lines?: string[] };
// firstBuild: "open" while the first build of the handbook has not finished: the build saves each group that passes, so
// a ledger can hold only a part of the files. "done" once one build read every content file.
// A ledger from before 2026-11-14 has no firstBuild: the build
// saved it only at its end, so it is done.
export type Ledger = { preparation?: import("./preparation.js").IndexMetadata; next: number; files: Record<string, FileRecord>; entries: Entry[]; subjects?: Subject[]; firstBuild?: "open" | "done" };
export const firstBuildDone = (ledger: Ledger | undefined): boolean => !!ledger && ledger.firstBuild !== "open";

export const empty = (): Ledger => ({ next: 1, files: {}, entries: [] });
export const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);
export const isIndex = (path: string) => path === "index.md" || path.endsWith("/index.md");

// The key of one line: the hash of its text without the spaces at its ends. 10 hex characters are enough inside one file.
export const lineKey = (line: string) => hash(line.trim()).slice(0, 10);
// The record of a file that the ledger has seen: its hash, and the key of each line that is not blank, in order. A line
// that is in the file two times has its key two times, so a third copy is a new line.
export const fileRecord = (text: string): FileRecord => ({
  hash: hash(text), lines: text.split("\n").filter((line) => line.trim()).map(lineKey),
});

// The headings of a file: level, title, and position. A line that starts with # inside a code block is not a heading.
// title: true keeps the title line (#); a heading path does not hold it.
export function headings(text: string, title = false): { level: number; title: string; at: number }[] {
  const out: { level: number; title: string; at: number }[] = [];
  let code = false;
  let at = 0;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) code = !code;
    else if (!code) {
      const found = line.match(title ? /^(#{1,6}) (.+)$/ : /^(#{2,6}) (.+)$/);
      if (found) out.push({ level: found[1]!.length, title: found[2]!.trim(), at });
    }
    at += line.length + 1;
  }
  return out;
}

// The heading path at a position, for the section of an entry.
export function sectionAt(text: string, at: number): string {
  const path: { level: number; title: string }[] = [];
  for (const heading of headings(text).filter((heading) => heading.at < at)) {
    while (path.length && path[path.length - 1]!.level >= heading.level) path.pop();
    path.push(heading);
  }
  return path.map((heading) => heading.title).join(" > ");
}

// One line of a changed file that the build sends to the model: its text, its position, its heading path, and whether
// it is a line of a code block.
export type ReadLine = { text: string; at: number; section: string; code: boolean };
export type Kept = {
  kept: Entry[]; // the current entries that stay; an entry whose line moved under another heading gets its heading path now
  dropped: { entry: Entry; why: "gone" | "twice" | "in a line to read" | "whole" }[];
  lines: ReadLine[]; // the lines to read
  information: number; // the lines of the file that hold information
  whole: boolean; // the file goes whole to the model, as before iteration 3
  why?: string; // why it goes whole
};

// The lines of a text, each with its position, whether it is a line of a code block, and whether it holds information:
// not blank, not a heading, not a code fence, not a table separator (overnight-task iteration 3). The build (keep) and
// the addition (the entries of a new file, iteration 8) share this rule, so they agree on what a line of information is.
export type Row = { text: string; start: number; code: boolean; information: boolean };
export function lineRows(text: string): Row[] {
  const rows: Row[] = [];
  let code = false;
  let at = 0;
  for (const line of text.split("\n")) {
    const start = at;
    at += line.length + 1;
    const fence = /^\s*(```|~~~)/.test(line);
    const information = !fence && !!line.trim() && !(!code && /^#{1,6} /.test(line)) && !(!code && /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line));
    rows.push({ text: line, start, code: code && !fence, information });
    if (fence) code = !code;
  }
  return rows;
}

// A line without its list marker, its quote marker, and with one space between words, to compare it with its spans.
const plain = (line: string) => line.replace(/^\s*(>\s*)*([-*+]\s+|\d+\.\s+)?/, "").replace(/\s+/g, " ").trim();
const steps = (section: string) => section.split(" > ").map((part) => part.trim()).filter(Boolean);

// The ledger update by a diff, for one changed file (overnight-task iteration 3).
// 1. The old lines: each line of the new text is old when the old text had a line with the same key that no earlier line
//    took (seen: FileRecord.lines, with repeats). A copy of an old line is new. Without seen, no line is old.
// 2. The entries: a current entry stays when its span is in the new text one time. A span in more than one place stays
//    only when every line that holds it is old (the old text had the same doubt); it takes the place whose heading path
//    is its section, else the first. Else the entry is dropped: "gone" or "twice".
// 3. The lines to read: a line that holds information (not blank, not a heading, not a code fence, not a table
//    separator) is read when the kept spans in it, joined in order, are not the whole line, unless it is old and holds no
//    span that is now twice: an old line with no entry of its own had none in the build (a quote, a "Date:" line, a table
//    header). A line that is read goes whole, and the kept entries in it are dropped, so the model writes all the
//    entries of the line again: a line where one sentence changed does not keep the old facts of the other sentences.
// 4. The section of a kept entry: it stays when it is the heading path at its place, or the end of that path (the model
//    often wrote "Compare the IR method" for "Discussion record > Compare the IR method": 152 of 283 entries of
//    challenges.md, dry run of 2026-10-26; a new section would give them new vectors for no change). Above the first
//    heading it stays unless it names a heading of the file. Else it becomes the heading path at its place: the line or
//    its section moved.
// 5. The file goes whole when the ledger has no entry for it, or when more than half of its lines are to read.
export function keep(text: string, entries: Entry[], seen?: string[]): Kept {
  const current = entries.filter((entry) => entry.status === "current");
  const left = new Map<string, number>();
  for (const key of seen ?? []) left.set(key, (left.get(key) ?? 0) + 1);
  const rows = lineRows(text).map((row) => {
    const key = lineKey(row.text);
    const old = !!row.text.trim() && (left.get(key) ?? 0) > 0;
    if (old) left.set(key, left.get(key)! - 1);
    return { ...row, old };
  });
  const rowAt = (position: number) => rows.findLast((row) => row.start <= position)!;

  const dropped: Kept["dropped"] = [];
  const found: { entry: Entry; at: number }[] = [];
  for (const entry of current) {
    const places: number[] = [];
    for (let place = entry.span ? text.indexOf(entry.span) : -1; place >= 0; place = text.indexOf(entry.span, place + 1)) places.push(place);
    if (!places.length) dropped.push({ entry, why: "gone" });
    else if (places.length === 1) found.push({ entry, at: places[0]! });
    else if (places.every((place) => rowAt(place).old)) found.push({ entry, at: places.find((place) => sectionAt(text, place) === entry.section) ?? places[0]! });
    else dropped.push({ entry, why: "twice" });
  }

  const lines: ReadLine[] = [];
  const inRead = new Set<Entry>();
  for (const row of rows.filter((item) => item.information)) {
    const inside = found.filter((item) => item.at >= row.start && item.at < row.start + row.text.length).sort((a, b) => a.at - b.at);
    if (inside.length && plain(inside.map((item) => item.entry.span).join(" ")) === plain(row.text)) continue;
    const twice = dropped.some((item) => item.why === "twice" && row.text.includes(item.entry.span));
    if (row.old && !twice) continue;
    lines.push({ text: row.text, at: row.start, section: sectionAt(text, row.start), code: row.code });
    inside.forEach((item) => inRead.add(item.entry));
  }
  for (const entry of inRead) dropped.push({ entry, why: "in a line to read" });

  const titles = new Set(headings(text).map((heading) => heading.title));
  const fits = (section: string, path: string) => {
    const was = steps(section);
    const now = steps(path);
    if (!now.length) return !was.length || !titles.has(was[was.length - 1]!);
    return was.length > 0 && was.length <= now.length && was.every((step, index) => step === now[now.length - was.length + index]);
  };
  const kept = found.filter((item) => !inRead.has(item.entry)).map((item) => {
    const path = sectionAt(text, item.at);
    return fits(item.entry.section, path) ? item.entry : { ...item.entry, section: path };
  });

  const information = rows.filter((row) => row.information).length;
  const why = !current.length ? "the fact index has no entry for the file" : lines.length * 2 > information ? `${lines.length} of ${information} lines to read` : undefined;
  if (why) return { kept: [], dropped: current.map((entry) => ({ entry, why: "whole" as const })), lines: [], information, whole: true, why };
  return { kept, dropped, lines, information, whole: false };
}

export function load(file: string): Ledger | undefined {
  if (!existsSync(file)) return undefined;
  try {
    const value = JSON.parse(readFileSync(file, "utf8"));
    if (!value || !Number.isInteger(value.next) || value.next < 1 || !value.files || Array.isArray(value.files) || !Array.isArray(value.entries)
      || Object.values(value.files).some((record: any) => !record || typeof record.hash !== "string" || (record.lines !== undefined && (!Array.isArray(record.lines) || record.lines.some((line: unknown) => typeof line !== "string"))))
      || value.entries.some((entry: any) => !entry || !["id", "file", "section", "fact", "span"].every(key => typeof entry[key] === "string") || !Array.isArray(entry.words) || entry.words.some((word: unknown) => typeof word !== "string") || !["current", "superseded"].includes(entry.status))) throw new Error();
    if (value.firstBuild !== undefined && !["open", "done"].includes(value.firstBuild)) throw new Error();
    const metadata = value.preparation;
    if (metadata !== undefined && (!metadata || typeof metadata.version !== "string" || !metadata.guides || typeof metadata.guides !== "object" || Array.isArray(metadata.guides) || Object.values(metadata.guides).some(item => typeof item !== "string") || (metadata.vectors !== undefined && typeof metadata.vectors !== "string") || (metadata.vectorFacts !== undefined && typeof metadata.vectorFacts !== "string"))) throw new Error();
    return value as Ledger;
  } catch { throw new Error("The fact index is corrupt. Move facts.json aside for inspection, then retry to create a new index."); }
}
export function save(file: string, ledger: Ledger): void {
  mkdirSync(dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.next`;
  writeFileSync(temporary, JSON.stringify(ledger, null, 2) + "\n");
  renameSync(temporary, file);
}

// A group is a folder with its own index.md, and all non-index files under it, down to the next folder with an index.md.
// A playbook folder has no index.md, so all playbooks go to one group with playbooks/index.md, which holds their template.
// One build call reads one group.
export type Group = { folder: string; index: string; files: string[] };
export function groups(handbook: string): Group[] {
  const paths = allFiles(handbook);
  const folders = paths.filter(isIndex).map((path) => dirname(path)).map((folder) => (folder === "." ? "" : folder));
  const owner = (path: string) => folders.filter((folder) => !folder || path.startsWith(`${folder}/`)).sort((a, b) => b.length - a.length)[0] ?? "";
  return folders.map((folder) => ({
    folder,
    index: folder ? `${folder}/index.md` : "index.md",
    files: paths.filter((path) => !isIndex(path) && owner(path) === folder),
  })).filter((group) => group.files.length);
}

// The files whose text differs from the hash in the ledger, or that the ledger does not know, and the files that are gone.
export function stale(handbook: string, ledger: Ledger): { changed: string[]; gone: string[] } {
  const now = allFiles(handbook).filter((path) => !isIndex(path));
  return {
    changed: now.filter((path) => ledger.files[path]?.hash !== hash(readFileSync(join(handbook, path), "utf8"))),
    gone: Object.keys(ledger.files).filter((path) => !now.includes(path)),
  };
}

// English grammar words of 4 letters or more. They say nothing about a place. The list is about English, not about one handbook.
// The ledger has no other way to know them: "what" is in fewer entries than "refund".
const GRAMMAR = new Set(("about above after again also because been before being both could does done down each even from have here into just "
  + "more most much must only other over same some still such than that their them then there these they this those through under until very "
  + "were what when where which while will with within without would your").split(" "));

// The words of a text: lower case, letters and digits, 4 letters or more, and not grammar words. Shorter words are mostly grammar words too.
export const wordsOf = (text: string) => [...new Set((text.toLowerCase().match(/[a-z0-9_:.]+/g) ?? [])
  .map((word) => word.replace(/^[.:]+|[.:]+$/g, "")).filter((word) => word.length >= 4 && !GRAMMAR.has(word)))];

// Two words match when one starts with the other, so "refund" matches "refunds" and "refunded".
const match = (a: string, b: string) => a.startsWith(b) || b.startsWith(a);

// A word that is in more than this part of the entries does not point to a place, for example "customer" or "taskpad".
// The part scales with the ledger, so there is no fixed list of common words.
const COMMON = 0.1;

// The selection for one addition, by code. Not used since 2026-10-25: it missed a fact said in other words (l5); see factsView.
// 1. the entries that share a word with the contribution (in their fact or their search words), when the word is not common;
// 2. all entries of the files that hold a code span of the contribution (the text between backticks).
// common: the part of the entries above which a word is common. fact-embeddings uses a smaller part than the default.
export function select(ledger: Ledger, handbook: string, contribution: string, common = COMMON): { entries: Entry[]; words: string[]; spanFiles: string[] } {
  const current = ledger.entries.filter((entry) => entry.status === "current");
  const entryWords = new Map(current.map((entry) => [entry.id, wordsOf(`${entry.fact} ${entry.words.join(" ")}`)]));
  const frequency = (word: string) => current.filter((entry) => entryWords.get(entry.id)!.some((other) => match(word, other))).length;
  const words = wordsOf(contribution).filter((word) => frequency(word) > 0 && frequency(word) <= common * current.length);
  const spans = [...new Set([...contribution.matchAll(/`([^`\n]+)`/g)].map((found) => found[1] ?? ""))];
  const spanFiles = Object.keys(ledger.files).filter((path) => existsSync(join(handbook, path))
    && spans.some((span) => readFileSync(join(handbook, path), "utf8").includes(span)));
  const entries = current.filter((entry) => spanFiles.includes(entry.file)
    || entryWords.get(entry.id)!.some((word) => words.some((other) => match(word, other))));
  return { entries, words, spanFiles };
}

// The entries as lines for a prompt.
export const showEntries = (entries: Entry[]) => entries
  .map((entry) => JSON.stringify({ id: entry.id, file: entry.file, section: entry.section, fact: entry.fact, span: entry.span }))
  .join("\n");

// The coded view of the whole handbook: each index.md in full, then each other file as its heading lines, exactly as in the file,
// with its facts as "id: fact" under the heading of their section. It replaces the selection by words, which missed a fact
// said in other words (l5, 2026-10-25). On Taskpad L it is about 15k tokens against 14k for the text. A larger handbook needs
// a selection again. The headings are the real lines, so the model can quote one to change it.
// text: what the view shows for each fact; the fact sentence, or the real line of the file (its span).
// index: the index.md files that show in full. Each other index.md is one line of <folders>: its path, its title, and
// its first line, so the model can ask for it (C8). With no index filter, every index.md shows in full.
export function factsView(handbook: string, ledger: Ledger, show?: (entry: Entry) => boolean, text: (entry: Entry) => string = (entry) => entry.fact, index?: (path: string) => boolean): string {
  return joinParts(factsParts(handbook, ledger, show, text, index));
}

// The longest first line of an index.md in <folders>.
const FIRST_LINE = 200;

// One line of <folders>: the path of an index.md, its # title, and its first text line.
function folderLine(handbook: string, path: string): string {
  const lines = readFileSync(join(handbook, path), "utf8").split("\n").map((line) => line.trim());
  const title = lines.find((line) => /^# /.test(line))?.replace(/^# /, "") ?? "";
  const first = lines.find((line) => line && !/^#{1,6} /.test(line) && !/^-{3,}$/.test(line)) ?? "";
  return [path, title, first.length > FIRST_LINE ? `${first.slice(0, FIRST_LINE)}...` : first].filter(Boolean).join(" | ");
}

// The parts of the view: the index.md blocks in full, the <folders> block (empty when every index.md is in full), and
// the blocks of the other files, so a caller can count them.
export type ViewParts = { indexes: string[]; folders: string; files: string[] };
export const joinParts = (parts: ViewParts) => `${parts.indexes.join("\n\n")}\n\n${parts.folders ? `${parts.folders}\n\n` : ""}${parts.files.join("\n\n")}`;
export function factsParts(handbook: string, ledger: Ledger, show?: (entry: Entry) => boolean, text: (entry: Entry) => string = (entry) => entry.fact, index?: (path: string) => boolean): ViewParts {
  const paths = allFiles(handbook);
  const current = ledger.entries.filter((entry) => entry.status === "current" && (!show || show(entry)));
  const full = paths.filter((path) => isIndex(path) && (!index || index(path)));
  const listed = paths.filter((path) => isIndex(path) && !full.includes(path));
  const indexes = full.map((path) => `<file path="${path}">\n${readFileSync(join(handbook, path), "utf8").trim()}\n</file>`);
  const folders = listed.length ? `<folders>\n${listed.map((path) => folderLine(handbook, path)).join("\n")}\n</folders>` : "";
  // With a filter, a file with no fact to show is left out. Its index line still names it.
  const shown = paths.filter((path) => !isIndex(path) && (!show || current.some((entry) => entry.file === path)));
  const files = shown.map((path) => {
    const entries = current.filter((entry) => entry.file === path);
    const lines = readFileSync(join(handbook, path), "utf8").split("\n").filter((line) => /^#{1,6} /.test(line));
    // The last part of a section path ("Issue > Cause") is the title of its heading.
    const title = (entry: Entry) => entry.section.split(" > ").pop()!.trim();
    const under = (line: string) => entries.filter((entry) => title(entry) === line.replace(/^#+ /, "").trim());
    const placed = new Set(lines.flatMap(under));
    const body = [
      ...entries.filter((entry) => !placed.has(entry)).map((entry) => `${entry.id}: ${text(entry)}`),
      ...lines.flatMap((heading) => [heading, ...under(heading).map((entry) => `${entry.id}: ${text(entry)}`)]),
    ];
    return `<file path="${path}">\n${body.join("\n")}\n</file>`;
  });
  return { indexes, folders, files };
}
