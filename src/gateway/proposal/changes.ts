// The changes of a proposal, and the marks of a review on them. The viewer (viewer/src/handbook-review.tsx) and Accept
// (marks.ts, addition.ts) use this one file, so both split a proposal in the same way. No import: the browser loads it too.
//
// A change is one run of the saved diff (changes.diff): the removed lines and the added lines at one place of a file. A
// new file is one change with all its lines. A block is one Markdown block of a change: a heading, a list item, a
// paragraph, a code block, a table, or a quote. The block of an added or a replaced text is in after/<path>. The block of
// a removed text is in before/<path>.
// A mark is Good or Bad on one block. It holds the place of the block (first and last line, from 1) and the hash of each
// of its lines, never the ID of the viewer. Accept writes the proposal without the Bad blocks (markResult).

// ---------- the diff ----------

// The part of changes.diff of one file: the lines from "diff --git a/before/<path> b/after/<path>" to the next, and the
// count of the added and the removed lines. git names a new file a/after/<path> b/after/<path>, and a removed file
// a/before/<path> b/before/<path>.
export type DiffFile = { path: string; diff: string; added: number; removed: number };
export function splitDiff(diff: string): DiffFile[] {
  const files: DiffFile[] = [];
  let current: DiffFile | null = null;
  for (const line of diff.split("\n")) {
    const head = /^diff --git a\/(?:before\/|after\/)?(.+?) b\/(?:after\/|before\/)?(.+)$/.exec(line);
    if (head) { current = { path: head[2] ?? head[1] ?? "?", diff: "", added: 0, removed: 0 }; files.push(current); continue; }
    if (!current) continue;
    if (line.startsWith("+") && !line.startsWith("+++")) current.added += 1;
    else if (line.startsWith("-") && !line.startsWith("---")) current.removed += 1;
    current.diff += (current.diff ? "\n" : "") + line;
  }
  return files;
}

// One run of the diff of a file: the place of its first removed line in before/ and of its first added line in after/,
// from 0, and its lines.
export type Run = { beforeAt: number; afterAt: number; removed: string[]; added: string[] };
// The saved diff supplies positions. The snapshots supply all text, including text outside the diff hunks.
export function diffRuns(diff: string): Run[] {
  const runs: Run[] = [];
  let beforeAt = -1, afterAt = -1, run: Run | null = null;
  for (const line of diff.split("\n")) {
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) { beforeAt = Math.max(0, Number(hunk[1]) - 1); afterAt = Math.max(0, Number(hunk[2]) - 1); run = null; continue; }
    if (beforeAt < 0 || afterAt < 0) continue;
    if (line.startsWith(" ")) { beforeAt++; afterAt++; run = null; }
    else if (line.startsWith("-") || line.startsWith("+")) {
      if (!run) { run = { beforeAt, afterAt, removed: [], added: [] }; runs.push(run); }
      if (line[0] === "-") { run.removed.push(line.slice(1)); beforeAt++; }
      else { run.added.push(line.slice(1)); afterAt++; }
    }
  }
  return runs;
}

// ---------- the blocks ----------

// The hash of the text of one line: 53 bits as hex. The same in node and in the browser.
export function textHash(text: string): string {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, "0");
}

export type Side = "after" | "before";
export type BlockKind = "heading" | "item" | "paragraph" | "code" | "table" | "quote";
// One Markdown block. first and last: its lines in after/<path> or before/<path>, from 1. level: the level of a heading.
export type Block = { file: string; side: Side; first: number; last: number; text: string; kind: BlockKind; level?: number; hashes: string[] };
export const blockKey = (block: Pick<Block, "file" | "side" | "first">) => `${block.file}\n${block.side}\n${block.first}`;

const ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.+)$/;
const BLOCK_START = /^(?:\s*$|#{1,6}\s|\s*(?:[-*+] |\d+[.)] )|\s*```|\s*~~~|>\s?|\|)/;
// The blocks of some lines of a file, as the viewer shows them: offset is the place of the first line in the file, from 0.
// Blank lines are in no block. An indented line under a list item, that is not an item, belongs to the item.
export function markdownBlocks(lines: string[], offset: number, file: string, side: Side): Block[] {
  const blocks: Block[] = [];
  const add = (from: number, to: number, kind: BlockKind, level?: number) => {
    const part = lines.slice(from, to + 1);
    blocks.push({ file, side, first: offset + from + 1, last: offset + to + 1, text: part.join("\n"), kind, ...(level !== undefined && { level }), hashes: part.map(textHash) });
  };
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const fence = /^\s*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      const from = i++;
      while (i < lines.length && !lines[i]!.trimStart().startsWith(fence[1]!)) i++;
      add(from, Math.min(i, lines.length - 1), "code");
      i++; continue;
    }
    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) { add(i, i, "heading", heading[1]!.length); i++; continue; }
    if (ITEM.test(line)) {
      const from = i++;
      while (i < lines.length && lines[i]!.trim() && /^\s+/.test(lines[i]!) && !ITEM.test(lines[i]!) && !/^\s*(`{3,}|~{3,})/.test(lines[i]!)) i++;
      add(from, i - 1, "item"); continue;
    }
    if (line.startsWith("|")) { const from = i++; while (i < lines.length && lines[i]!.startsWith("|")) i++; add(from, i - 1, "table"); continue; }
    if (/^>\s?/.test(line)) { const from = i++; while (i < lines.length && /^>\s?/.test(lines[i]!)) i++; add(from, i - 1, "quote"); continue; }
    const from = i++;
    while (i < lines.length && !BLOCK_START.test(lines[i]!)) i++;
    add(from, i - 1, "paragraph");
  }
  return blocks;
}

// ---------- the changes of a file ----------

// One file of a proposal, as its folder holds it: its part of the diff, and its text in before/ and after/ (null when
// it is not there). created: the file is new.
export type ProposalFile = { path: string; diff: string; before?: string | null; after?: string | null; created: boolean };
// A file that the proposal removes (remove_file): its text is in before/ and not in after/. The diff of git says
// "deleted file".
export const isRemoved = (file: ProposalFile) => !file.created && file.before != null && file.after == null && /^deleted file mode/m.test(file.diff);
export type ChangeKind = "addition" | "replacement" | "removal";
// A passage of a file: unchanged text, or one change. A change has its run and its blocks. index: its place among the
// changes of the file, from 0.
export type Passage = {
  kind: "context" | "change"; text: string; old: string | null;
  index?: number; change?: ChangeKind; run?: Run; blocks?: Block[];
};
const sameLines = (a: string[], b: string[]) => a.length === b.length && a.every((line, index) => line === b[index]);
const changeOf = (path: string, run: Run, index: number): Passage => {
  const text = run.added.join("\n"), old = run.removed.length ? run.removed.join("\n") : null;
  const kind: ChangeKind = !text.trim() ? "removal" : old === null ? "addition" : "replacement";
  const blocks = kind === "removal" ? markdownBlocks(run.removed, run.beforeAt, path, "before") : markdownBlocks(run.added, run.afterAt, path, "after");
  return { kind: "change", text, old, index, change: kind, run, blocks };
};
// The runs of a file: one run with every line for a new file, and one run with every old line for a removed file.
function fileRuns(file: ProposalFile): Run[] {
  if (file.created && file.after != null) {
    const lines = file.after.split("\n");
    if (lines.at(-1) === "") lines.pop();
    return [{ beforeAt: 0, afterAt: 0, removed: [], added: lines }];
  }
  if (isRemoved(file)) {
    const lines = file.before!.split("\n");
    if (lines.at(-1) === "") lines.pop();
    return [{ beforeAt: 0, afterAt: 0, removed: lines, added: [] }];
  }
  return diffRuns(file.diff);
}
// The passages of a file. complete: false when the snapshots are missing or do not agree with the diff; then only the
// changes of the diff show, and problem says why.
export function filePassages(file: ProposalFile): { passages: Passage[]; complete: boolean; problem: string | null } {
  const runs = fileRuns(file);
  if (file.created && file.after != null) return { passages: [{ ...changeOf(file.path, runs[0]!, 0), text: file.after }], complete: true, problem: null };
  // A removed file is one removal with all its old text.
  if (isRemoved(file)) return { passages: [{ ...changeOf(file.path, runs[0]!, 0), old: file.before! }], complete: true, problem: null };
  const fallback = (problem: string) => ({ passages: runs.map((run, index) => changeOf(file.path, run, index)), complete: false, problem });
  if (file.before == null || file.after == null) return fallback("The full saved file is missing. Only the recorded changes are available.");
  if (!runs.length) return fallback("The saved diff has no readable changes for this file.");
  const before = file.before.split("\n"), after = file.after.split("\n"), passages: Passage[] = [];
  let oldCursor = 0, newCursor = 0;
  for (const [index, run] of runs.entries()) {
    if (run.beforeAt < oldCursor || run.afterAt < newCursor
      || !sameLines(before.slice(oldCursor, run.beforeAt), after.slice(newCursor, run.afterAt))
      || !sameLines(before.slice(run.beforeAt, run.beforeAt + run.removed.length), run.removed)
      || !sameLines(after.slice(run.afterAt, run.afterAt + run.added.length), run.added)) {
      return fallback("The saved file and diff do not agree. Only the recorded changes are available.");
    }
    const context = after.slice(newCursor, run.afterAt).join("\n");
    if (context.trim()) passages.push({ kind: "context", text: context, old: null });
    passages.push(changeOf(file.path, run, index));
    oldCursor = run.beforeAt + run.removed.length;
    newCursor = run.afterAt + run.added.length;
  }
  if (!sameLines(before.slice(oldCursor), after.slice(newCursor))) return fallback("The saved file and diff do not agree. Only the recorded changes are available.");
  const tail = after.slice(newCursor).join("\n");
  if (tail.trim()) passages.push({ kind: "context", text: tail, old: null });
  return { passages, complete: true, problem: null };
}
export const changesOf = (file: ProposalFile) => filePassages(file).passages.filter((passage) => passage.kind === "change");

// ---------- the marks ----------

export type MarkValue = "good" | "bad";
// One mark of a review: the place of one block, the hash of each of its lines, Good or Bad, and the comment of a Bad mark.
export type Mark = { file: string; side: Side; first: number; last: number; hashes: string[]; mark: MarkValue; comment?: string };
export const markOf = (block: Block, mark: MarkValue, comment?: string): Mark => ({ file: block.file, side: block.side, first: block.first, last: block.last, hashes: block.hashes, mark, ...(comment?.trim() && { comment: comment.trim() }) });

// The problems of a list of marks on a proposal: a mark that is not on one block of a change, a hash that does not match
// the saved file, and a block with two marks. An empty list: the marks are valid.
export function markProblems(files: ProposalFile[], marks: Mark[]): string[] {
  const blocks = new Map(files.flatMap((file) => changesOf(file).flatMap((change) => change.blocks ?? [])).map((block) => [blockKey(block), block]));
  const seen = new Set<string>(), problems: string[] = [];
  for (const mark of marks) {
    const key = blockKey(mark), block = blocks.get(key);
    const where = `${mark.file}, lines ${mark.first} to ${mark.last}`;
    if (!block || block.last !== mark.last) { problems.push(`The mark on ${where} is not on one block of this proposal.`); continue; }
    if (!sameLines(block.hashes, mark.hashes)) { problems.push(`The mark on ${where} does not match the text of the proposal.`); continue; }
    if (seen.has(key)) problems.push(`The block of ${where} has two marks.`);
    seen.add(key);
  }
  return problems;
}

// ---------- the result of the marks ----------

export type ChangeOutcome = "written" | "trimmed" | "not written";
// One change: its file, its place, its kind, what Accept does with it, its count of blocks, of Bad blocks, and of Good
// blocks, and the first line of its text for a label. removedFile: the change removes the whole file.
export type ChangeResult = { file: string; index: number; kind: ChangeKind; outcome: ChangeOutcome; blocks: number; bad: number; good: number; label: string; removedFile?: true };
// One file: what Accept does with it. text: the text that Accept writes; null when Accept writes nothing to it.
// restored: the lines of text, from 1, that come back from before/ (a Bad replacement or removal).
export type FileResult = { path: string; created: boolean; outcome: ChangeOutcome | "unchanged"; text: string | null; restored: { first: number; last: number }[] };
// One part that Accept leaves out: a Bad block, with its comment.
export type LeftOut = { file: string; side: Side; first: number; last: number; text: string; comment?: string };
export type Warning = { kind: "link-missing" | "link-dropped" | "empty"; file: string; text: string; target?: string; fix?: Mark[] };
export type MarksResult = {
  files: FileResult[]; changes: ChangeResult[]; leftOut: LeftOut[]; warnings: Warning[];
  // nothing: every change is Bad, so Accept has nothing to write. out, trimmed: the changes not written and trimmed.
  // good: the blocks with a Good mark.
  nothing: boolean; out: number; trimmed: number; good: number;
};

type Line = { text: string; blank?: boolean; old?: boolean };
// The text of a file after Accept, without its Bad blocks. A change with no Bad block stays as it is. A Bad replacement
// in full brings back the old lines. A Bad removed block stays. A blank line of a trimmed change goes when it would
// make two blank lines, or a blank line at the start or the end of the file.
function writtenText(file: ProposalFile, bad: Set<string>): { text: string; restored: { first: number; last: number }[] } {
  const runs = fileRuns(file);
  const created = file.created && file.after != null;
  const before = (file.before ?? "").split("\n"), after = (file.after ?? "").split("\n");
  const out: Line[] = [];
  let cursor = 0;
  const changes = runs.map((run, index) => changeOf(file.path, run, index));
  for (const change of changes) {
    const run = change.run!, blocks = change.blocks ?? [];
    if (!created) out.push(...after.slice(cursor, run.afterAt).map((text) => ({ text })));
    const isBad = (block: Block) => bad.has(blockKey(block));
    const badBlocks = blocks.filter(isBad);
    const inBlocks = (list: Block[], line: number) => list.some((block) => line >= block.first && line <= block.last);
    if (!badBlocks.length) out.push(...run.added.map((text) => ({ text })));
    else if (badBlocks.length === blocks.length) out.push(...run.removed.map((text) => ({ text, old: true })), ...(change.change === "removal" ? run.added.map((text) => ({ text })) : []));
    else if (change.change === "removal") {
      run.removed.forEach((text, i) => { const line = run.beforeAt + i + 1; if (!text.trim()) out.push({ text, blank: true, old: true }); else if (inBlocks(badBlocks, line)) out.push({ text, old: true }); });
      run.added.forEach((text) => out.push({ text, blank: !text.trim() }));
    } else run.added.forEach((text, i) => { const line = run.afterAt + i + 1; if (!text.trim()) out.push({ text, blank: true }); else if (!inBlocks(badBlocks, line)) out.push({ text }); });
    cursor = run.afterAt + run.added.length;
  }
  if (!created) out.push(...after.slice(cursor).map((text) => ({ text })));
  // The blank lines of a trimmed change: none at an end, none next to another blank line.
  const kept: Line[] = [];
  out.forEach((line, i) => {
    if (line.blank) {
      const previous = kept.at(-1), next = out[i + 1];
      if (!previous || !previous.text.trim() || !next || !next.text.trim()) return;
    }
    kept.push(line);
  });
  const restored: { first: number; last: number }[] = [];
  kept.forEach((line, i) => {
    if (!line.old || !line.text.trim()) return;
    const last = restored.at(-1);
    if (last && last.last === i) last.last = i + 1; else restored.push({ first: i + 1, last: i + 1 });
  });
  const text = kept.map((line) => line.text).join("\n");
  return { text: created && file.after!.endsWith("\n") ? `${text}\n` : text, restored };
}

// The paths that a text links to: the targets of Markdown links and the bare paths that end with .md. A path is
// relative to the folder of the file, else to the top of the handbook. known: the paths that count.
export function linksOf(text: string, from: string, known: Set<string>): Set<string> {
  const folder = from.includes("/") ? from.slice(0, from.lastIndexOf("/")) : "";
  const found = new Set<string>();
  const add = (raw: string) => {
    const path = raw.replace(/^\.\//, "").replace(/[#?].*$/, "");
    const parts: string[] = [];
    for (const part of (folder ? `${folder}/${path}` : path).split("/")) { if (part === "..") parts.pop(); else if (part && part !== ".") parts.push(part); }
    const relative = parts.join("/");
    if (known.has(relative)) found.add(relative); else if (known.has(path)) found.add(path);
  };
  for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) add(match[1]!);
  for (const match of text.matchAll(/(?:^|[\s(`'"<])((?:\.{1,2}\/)?[\w.-]+(?:\/[\w.-]+)*\.md)\b/g)) add(match[1]!);
  return found;
}
// The headings and the list intros of a text that have no text under them.
function emptyParts(text: string, file: string): string[] {
  const blocks = markdownBlocks(text.split("\n"), 0, file, "after");
  return blocks.flatMap((block, i) => {
    const next = blocks[i + 1];
    if (block.kind === "heading" && (!next || (next.kind === "heading" && next.level! <= block.level!))) return [block.text.trim()];
    if (block.kind === "paragraph" && block.text.trimEnd().endsWith(":") && next?.kind !== "item") return [block.text.trim()];
    return [];
  });
}

// What Accept does with the marks of a proposal: the text of each file, the outcome of each change, the parts left out,
// and the warnings. Accept writes this result, and the Accept panel of the viewer shows it. The marks must be valid
// (markProblems). A Good mark changes nothing here.
export function markResult(files: ProposalFile[], marks: Mark[]): MarksResult {
  const bad = new Set(marks.filter((mark) => mark.mark === "bad").map(blockKey));
  const good = marks.filter((mark) => mark.mark === "good").length;
  const comments = new Map(marks.filter((mark) => mark.comment).map((mark) => [blockKey(mark), mark.comment!]));
  const changes: ChangeResult[] = [], results: FileResult[] = [], leftOut: LeftOut[] = [];
  for (const file of files) {
    const own = changesOf(file).map((change): ChangeResult => {
      const blocks = change.blocks ?? [];
      const badCount = blocks.filter((block) => bad.has(blockKey(block))).length;
      for (const block of blocks) if (bad.has(blockKey(block))) leftOut.push({ file: file.path, side: block.side, first: block.first, last: block.last, text: block.text, ...(comments.has(blockKey(block)) && { comment: comments.get(blockKey(block))! }) });
      return {
        file: file.path, index: change.index!, kind: change.change!, blocks: blocks.length, bad: badCount, good: blocks.filter((block) => marks.some((mark) => mark.mark === "good" && blockKey(mark) === blockKey(block))).length,
        outcome: !badCount ? "written" : badCount === blocks.length ? "not written" : "trimmed",
        label: isRemoved(file) ? "The whole file" : (blocks[0]?.text ?? change.text).split("\n")[0]!.trim().slice(0, 120),
        ...(isRemoved(file) && { removedFile: true as const }),
      };
    });
    changes.push(...own);
    const touched = own.some((change) => change.bad > 0);
    if (!touched) { results.push({ path: file.path, created: file.created, outcome: "written", text: file.after ?? null, restored: [] }); continue; }
    if ((file.after == null && !isRemoved(file)) || (!file.created && (file.before == null || !filePassages(file).complete))) throw new Error(`${file.path} cannot be trimmed: its saved files do not agree with the diff. Remove its marks, or reject the proposal.`);
    const allOut = own.every((change) => change.outcome === "not written");
    const written = writtenText(file, bad);
    if (file.created && allOut) results.push({ path: file.path, created: true, outcome: "not written", text: null, restored: [] });
    else if (!file.created && written.text === file.before) results.push({ path: file.path, created: false, outcome: "not written", text: null, restored: [] });
    else results.push({ path: file.path, created: file.created, outcome: allOut ? "not written" : "trimmed", text: written.text, restored: written.restored });
  }
  // The warnings: a link to a new file that is not written, a link to a new file that is not written any more, and a
  // heading or a list intro with no text under it.
  const known = new Set(files.map((file) => file.path));
  const textNow = (result: FileResult) => result.text ?? files.find((file) => file.path === result.path)!.before ?? null;
  const warnings: Warning[] = [];
  for (const target of results.filter((result) => result.created && result.text === null)) {
    for (const result of results) {
      const text = result.text;
      if (!text || result.path === target.path || !linksOf(text, result.path, known).has(target.path)) continue;
      const file = files.find((item) => item.path === result.path)!;
      const fix = changesOf(file).flatMap((change) => change.blocks ?? []).filter((block) => !bad.has(blockKey(block)) && linksOf(block.text, file.path, known).has(target.path)).map((block) => markOf(block, "bad"));
      warnings.push({ kind: "link-missing", file: result.path, target: target.path, text: `${result.path} links to ${target.path}, and that file will not be written.`, ...(fix.length && { fix }) });
    }
  }
  for (const target of results.filter((result) => result.created && result.text !== null)) {
    for (const file of files) {
      if (file.path === target.path || !file.after || !linksOf(file.after, file.path, known).has(target.path)) continue;
      const now = textNow(results.find((result) => result.path === file.path)!);
      if (now && linksOf(now, file.path, known).has(target.path)) continue;
      warnings.push({ kind: "link-dropped", file: file.path, target: target.path, text: `${target.path} is written, but its link in ${file.path} is not written.` });
    }
  }
  for (const result of results.filter((item) => item.text !== null && item.outcome === "trimmed")) {
    const file = files.find((item) => item.path === result.path)!;
    const before = emptyParts(file.after ?? "", file.path);
    for (const part of emptyParts(result.text!, file.path)) {
      const at = before.indexOf(part);
      if (at >= 0) { before.splice(at, 1); continue; }
      warnings.push({ kind: "empty", file: file.path, text: `${file.path}: "${part.slice(0, 80)}" is written with no text under it.` });
    }
  }
  return {
    files: results, changes, leftOut, warnings, good,
    nothing: changes.length > 0 && changes.every((change) => change.outcome === "not written"),
    out: changes.filter((change) => change.outcome === "not written").length, trimmed: changes.filter((change) => change.outcome === "trimmed").length,
  };
}
