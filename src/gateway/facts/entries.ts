// The prompts of the build of the fact index, and the answer of one call into the ledger. build.ts makes one model call
// with no tools for each part of a group (a folder with its index.md, see ledger.ts). The model writes the entries. Code drops an entry whose span is not in its file, gives the ids, and keeps the hash of each file.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Call } from "../../models/types.js";
import { fileRecord, sectionAt, type Entry, type Group, type Ledger, type ReadLine } from "./ledger.js";
import { promptFile } from "../prompt.js";

// The two prompt texts of the build, with the blanks {{index}} (the index.md of the folder) and {{files}}: build.md for
// whole files, build-lines.md for the lines to read of a diff.
const BUILD = promptFile(new URL("./build.md", import.meta.url));
const BUILD_LINES = promptFile(new URL("./build-lines.md", import.meta.url));

// parts: the text to show for each file, when a file is too large for one call and the gateway gives one part of it.
export function buildPrompt(handbook: string, group: Group, parts?: Record<string, string>): string {
  const file = (path: string) => `<file path="${path}">\n${(parts?.[path] ?? readFileSync(join(handbook, path), "utf8")).trim()}\n</file>`;
  return BUILD({ index: file(group.index), files: group.files.map(file).join("\n\n") });
}

// The prompt of the ledger update by a diff (overnight-task iteration 3): for each file, only the lines that no kept entry
// covers, each under its heading path. The other lines of the file have their entries already.
export function linesPrompt(handbook: string, group: Group, lines: Record<string, ReadLine[]>): string {
  const file = (path: string) => {
    const body: string[] = [];
    let section: string | undefined;
    for (const line of lines[path] ?? []) {
      if (line.section !== section) body.push(`[${(section = line.section) || "(no heading)"}]`);
      body.push(line.code ? `${line.text}    <- a line of a code block` : line.text);
    }
    return `<file path="${path}">\n${body.join("\n")}\n</file>`;
  };
  const index = `<file path="${group.index}">\n${readFileSync(join(handbook, group.index), "utf8").trim()}\n</file>`;
  return BUILD_LINES({ index, files: group.files.map(file).join("\n\n") });
}

export type Built = { folder: string; files: number; seconds: number; entries: number; dropped: { file: string; span: string; why?: string }[] };

// A model can turn a source clause into a sentence by replacing its comma with a period.
// Recover only that final punctuation, with one exact occurrence of all source words.
// The stored span is always an exact source substring. No word or case matching is approximate.
export function sourceSpan(text: string, raw: string): string | undefined {
  const span = raw.trim();
  if (!span) return undefined;
  if (text.includes(span)) return span;
  if (!span.endsWith(".") || span.includes("\n")) return undefined;
  const clause = span.slice(0, -1);
  if (!clause) return undefined;
  const at = text.indexOf(clause);
  if (at < 0 || text.indexOf(clause, at + 1) >= 0) return undefined;
  if (at > 0 && /[\p{L}\p{N}_]/u.test(text[at - 1]!)) return undefined;
  const tail = text.slice(at + clause.length);
  return /^[,;:](?:\s|$)/.test(tail) ? clause : undefined;
}

// Puts the answer of one build call into the ledger. The build command makes the calls at the same time, then applies them in order.
// clear: false keeps the old entries of the files, when the gateway applies the parts of one file one after the other.
// lines: the call read only these lines of the file (linesPrompt). A span must then be in one of them, and the section of
// the entry is the heading path of its line, from code, not from the model.
export function applyBuild(call: Call, handbook: string, group: Group, ledger: Ledger, clear = true, lines?: Record<string, ReadLine[]>): Built {
  let answer: { entries?: Omit<Entry, "id" | "status">[] } = {};
  try {
    answer = JSON.parse(call.answer.slice(call.answer.indexOf("{"), call.answer.lastIndexOf("}") + 1));
  } catch {
    // An answer that is not JSON gives no entries. The report shows 0 entries for the group.
  }
  const texts = Object.fromEntries(group.files.map((path) => [path, readFileSync(join(handbook, path), "utf8")]));
  if (clear) ledger.entries = ledger.entries.filter((entry) => !group.files.includes(entry.file));
  const dropped: Built["dropped"] = [];
  let kept = 0;
  for (const entry of answer.entries ?? []) {
    const span = String(entry.span ?? "").trim();
    if (!span || !texts[entry.file]?.includes(span)) {
      dropped.push({ file: entry.file, span });
      continue;
    }
    const read = lines?.[entry.file];
    const line = read?.find((item) => item.text.includes(span));
    if (read && !line) {
      dropped.push({ file: entry.file, span, why: "not in the lines of the call" });
      continue;
    }
    const section = line ? sectionAt(texts[entry.file]!, line.at) : entry.section;
    ledger.entries.push({ ...entry, section, span, words: entry.words ?? [], id: `e${ledger.next++}`, status: "current" });
    kept += 1;
  }
  for (const path of group.files) ledger.files[path] = fileRecord(texts[path] ?? "");
  return { folder: group.folder, files: group.files.length, seconds: call.seconds, entries: kept, dropped };
}
