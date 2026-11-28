// Write, the step of the steps capture that one Claude call does:
// the prompt with the permitted targets, and the check of the answer before any file changes. Ported from
// expanded-write.ts of the private decisions bench with --complete-write, --complete-place, and --source-labels.
//
// The ways it can fail, written before the code:
//  1. A path escapes the handbook or goes through a symbolic link: safePath and resolveSafe refuse it.
//  2. An operation writes a file that is not a target, or a new file outside an allowed directory: the check throws.
//  3. A new file overwrites an existing file, or collides by case with a path: the check throws.
//  4. An update names an unknown, stale, or ambiguous fact, or a span that is not once in the file: the check throws.
//  5. Coverage is keyed by list position, misses a passage, or names a passage twice: the keys must be exactly s1 to sN,
//     each with one reference at least, and each operation must serve a passage. Else the check throws.
//  6. An empty replacement removes text: refused.
//  7. A requested directory gets no new file: the check throws.
//  8. A new Markdown link points at no file: the check throws.
//  9. A fact cannot be marked in its file (its span is not once in the file, or two spans overlap): that fact is left
//     out of the loaded facts, so the answer cannot name it. The experiment threw here; a real handbook has such facts.
// 10. The check passes and the staged copy is left half written: the check runs on texts in memory first. Only a
//     checked answer goes to applyOperations (proposal/operations.ts), which also updates the fact index.
// 11. A rule ID of rules.md leaks into the text ("- product-decision: The score is informative.", trial context-health,
//     run 6): the prompt forbids it, and the check removes a Keep or Drop ID of the handbook rules at the start of a line.
// 12. A heading that a session makes false ("Future plan (not built)" over built parts, trial run 6) cannot change: an
//     update may replace one complete heading line, and only with one heading line.
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join, posix } from "node:path";
import { headings, type Entry, type Ledger } from "../facts/ledger.js";
import { promptFile } from "../prompt.js";
import type { Operation } from "../proposal/operations.js";
import type { Passage, Rules } from "./decisions.js";

const WRITE = promptFile(new URL("./write.md", import.meta.url));

export type Targets = { files: string[]; directories: string[] };
export type PreparedWrite = { prompt: string; targets: Targets; files: Record<string, string>; occupied: Record<string, string[]>; facts: Entry[]; labels: string[]; ruleIds?: string[] };

// The IDs of the Keep and Drop lines of the handbook rules ("- product-decision: ..." gives product-decision).
export function ruleIdsOf(rulesText: string): string[] {
  const sections = rulesText.split(/^## /m).filter((section) => /^(?:Keep|Drop)\s*\n/.test(section));
  return [...new Set(sections.flatMap((section) => [...section.matchAll(/^- ([a-z][a-z0-9-]*):/gm)].map((match) => match[1]!)))];
}
// A text with a rule ID removed at the start of each line, after a list mark or not.
export function withoutRuleIds(text: string, ids: string[]): string {
  if (!ids.length) return text;
  const names = ids.map((id) => id.replace(/[-]/g, "\\-")).join("|");
  return text.replace(new RegExp(`^(\\s*(?:[-*+]|\\d+\\.)\\s+|)(?:${names}):\\s+`, "gm"), "$1");
}

function safePath(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 1024 && !value.startsWith("/") && !value.includes("\\") && !/[\x00-\x1f\x7f]/.test(value) && value.split("/").every((part) => part !== "" && part !== "." && part !== ".." && !part.startsWith(".")) && posix.normalize(value) === value;
}
const validList = (value: unknown): value is string[] => Array.isArray(value) && value.every(safePath) && new Set(value).size === value.length;
const record = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const allowedKeys = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((key) => keys.includes(key));
const nonempty = (value: unknown): value is string => typeof value === "string" && !!value.trim() && value.length <= 1_000_000;

// The text files of a folder, by path. Symbolic links and hidden files are left out: they are never a target.
export function inventory(root: string, prefix = ""): Record<string, string> {
  const out: Record<string, string> = {};
  for (const name of readdirSync(join(root, prefix)).sort()) {
    if (name.startsWith(".")) continue;
    const path = prefix ? `${prefix}/${name}` : name, stat = lstatSync(join(root, path));
    if (stat.isSymbolicLink()) continue;
    if (stat.isDirectory()) Object.assign(out, inventory(root, path));
    else out[path] = readFileSync(join(root, path), "utf8");
  }
  return out;
}

export function prepareWrite(input: { selected: Passage[]; targets: Targets; handbook: string; ledger: Ledger; rules: Rules; templates: string[] }): PreparedWrite {
  if (!validList(input.targets.files) || !validList(input.targets.directories) || (!input.targets.files.length && !input.targets.directories.length) || !validList(input.templates) || input.targets.files.some((file) => /^_template\.md$/i.test(posix.basename(file)))) throw new Error("Invalid or empty target list.");
  if (!input.selected.length || input.selected.some((part) => !nonempty(part.text) || !nonempty(part.kind)) || !nonempty(input.rules.handbookRules) || !nonempty(input.rules.globalRules)) throw new Error("Invalid Write evidence.");
  const root = realpathSync(input.handbook);
  const resolveSafe = (path: string) => {
    let current = root;
    for (const part of path.split("/")) {
      current = join(current, part);
      if (lstatSync(current).isSymbolicLink()) throw new Error(`Symbolic link in target: ${path}`);
    }
    return current;
  };
  const readFile = (path: string) => {
    const absolute = resolveSafe(path);
    if (!lstatSync(absolute).isFile()) throw new Error(`Not a file: ${path}`);
    return readFileSync(absolute, "utf8");
  };
  const files = Object.fromEntries(input.targets.files.map((file) => [file, readFile(file)]));
  const occupied = Object.fromEntries(input.targets.directories.map((directory) => {
    const absolute = resolveSafe(directory);
    if (!lstatSync(absolute).isDirectory()) throw new Error(`Not a directory: ${directory}`);
    return [directory, readdirSync(absolute)];
  }));
  const guides: Record<string, string> = Object.create(null);
  for (const target of [...input.targets.files, ...input.targets.directories]) {
    const parts = target.split("/");
    const dirs = input.targets.directories.includes(target) ? parts : parts.slice(0, -1);
    for (let i = 0; i <= dirs.length; i++) {
      const path = [...dirs.slice(0, i), "index.md"].join("/");
      if (Object.hasOwn(guides, path)) continue;
      try { lstatSync(join(root, path)); }
      catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; throw error; }
      guides[path] = readFile(path);
    }
  }
  const templates = Object.fromEntries(input.templates.map((path) => {
    if (!input.targets.directories.some((directory) => posix.dirname(path) === directory)) throw new Error(`Template outside a target directory: ${path}`);
    return [path, readFile(path)];
  }));
  const loaded = input.ledger.entries.filter((entry) => entry.status === "current" && input.targets.files.includes(entry.file));
  if (new Set(loaded.map((fact) => fact.id)).size !== loaded.length) throw new Error("Fact IDs repeat.");
  // Each file with its facts marked. A fact whose span cannot be marked once, without an overlap, is left out.
  const facts: Entry[] = [];
  const annotated: Record<string, string> = Object.create(null);
  for (const [file, text] of Object.entries(files)) {
    if (/<\/?fact(?:\s|>)/i.test(text)) { annotated[file] = text; continue; }
    const spans = loaded.filter((fact) => fact.file === file).map((fact) => ({ fact, start: fact.span ? text.indexOf(fact.span) : -1 }))
      .filter((item) => /^[a-zA-Z0-9._-]+$/.test(item.fact.id) && item.start >= 0 && text.indexOf(item.fact.span, item.start + 1) < 0)
      .sort((a, b) => a.start - b.start);
    let cursor = 0, result = "";
    for (const { fact, start } of spans) {
      if (start < cursor) continue;
      result += text.slice(cursor, start) + `<fact id="${fact.id}">${fact.span}</fact>`;
      cursor = start + fact.span.length;
      facts.push(fact);
    }
    annotated[file] = result + text.slice(cursor);
  }
  const labels = input.selected.map((_, at) => `s${at + 1}`);
  const selected = input.selected.map((part, at) => ({ id: labels[at], kind: part.kind, text: part.text, ...(part.at !== undefined ? { at: part.at } : {}), ...(part.before ? { before: part.before } : {}) }));
  const body = { selected, targets: input.targets, existing: occupied, files: annotated, guides, templates, facts: facts.map(({ id, file, section }) => ({ id, file, section })), rules: input.rules };
  return { prompt: WRITE({ input: JSON.stringify(body) }), targets: { files: [...input.targets.files], directories: [...input.targets.directories] }, files, occupied, facts: structuredClone(facts), labels, ruleIds: ruleIdsOf(input.rules.handbookRules) };
}

// The answer of Write, parsed: the JSON object, with one Markdown fence around it at most.
export function parseWrite(answer: string): unknown {
  try { return JSON.parse(answer.trim().replace(/^```(?:json)?\s*/, "").replace(/\s*```$/, "")); }
  catch { throw new Error(`Write: the answer is not one JSON object: ${answer.trim().slice(0, 200)}`); }
}

// The check of an answer on the texts in memory. before: every file of the staged copy. It throws on the first problem
// and changes nothing. It answers the operations as applyOperations takes them, and the coverage of each label.
export function checkWrite(before: Record<string, string>, prepared: PreparedWrite, answer: unknown): { operations: Operation[]; coverage: Record<string, { operations: number[]; facts: string[] }> } {
  if (!record(answer) || !allowedKeys(answer, ["operations", "coverage"]) || !Array.isArray(answer.operations) || answer.operations.length > 100) throw new Error("Invalid operations response.");
  const operations = answer.operations;
  // Failure 11: no rule ID at the start of a written line.
  for (const operation of operations) if (record(operation)) for (const key of ["text", "new_text"] as const) if (typeof operation[key] === "string") operation[key] = withoutRuleIds(operation[key], prepared.ruleIds ?? []);
  if (!record(answer.coverage)) throw new Error("Coverage is missing.");
  const keys = Object.keys(answer.coverage);
  if (keys.length !== prepared.labels.length || keys.some((key) => !prepared.labels.includes(key))) throw new Error("Coverage does not match selected passages.");
  const referenced = new Set<number>();
  for (const key of keys) {
    const item = answer.coverage[key];
    if (!record(item) || !allowedKeys(item, ["operations", "facts"]) || !Array.isArray(item.operations) || !Array.isArray(item.facts) || (!item.operations.length && !item.facts.length) || item.operations.some((index) => !Number.isInteger(index) || index < 0 || index >= operations.length) || item.facts.some((id) => typeof id !== "string" || !prepared.facts.some((fact) => fact.id === id && fact.status === "current")) || new Set(item.operations).size !== item.operations.length || new Set(item.facts).size !== item.facts.length) throw new Error(`Invalid coverage for passage ${key}.`);
    for (const index of item.operations as number[]) referenced.add(index);
  }
  if (referenced.size !== operations.length) throw new Error("An operation has no source passage.");
  for (const file of prepared.targets.files) if (!Object.hasOwn(before, file) || before[file] !== prepared.files[file]) throw new Error(`Target changed since preparation: ${file}`);
  const after = { ...before };
  const pathKey = (path: string) => path.normalize("NFC").toLowerCase();
  const usedPaths = new Set(Object.keys(after).map(pathKey));
  const createdFolders = new Map<string, string>();
  const createdIn = new Set<string>();
  const ranges = new Map<string, { start: number; end: number }[]>();
  const out: Operation[] = [];
  const updatedFacts = new Map<string, string>();
  const findFact = (id: unknown) => {
    if (!nonempty(id)) throw new Error("A fact ID is required.");
    const entries = prepared.facts.filter((entry) => entry.id === id && entry.status === "current" && prepared.targets.files.includes(entry.file));
    if (entries.length !== 1) throw new Error("Unknown or ambiguous fact ID.");
    return entries[0]!;
  };
  const once = (text: string, span: unknown) => {
    if (!nonempty(span)) throw new Error("A nonempty span is required.");
    const index = text.indexOf(span);
    if (index < 0 || text.indexOf(span, index + 1) >= 0) throw new Error("Span is absent or ambiguous.");
    return index;
  };
  const existing = (file: unknown) => {
    if (!safePath(file) || !prepared.targets.files.includes(file) || typeof after[file] !== "string") throw new Error("File is not an allowed existing target.");
    return file;
  };
  for (const operation of operations) {
    if (!record(operation) || typeof operation.op !== "string") throw new Error("Invalid operation.");
    if (operation.op === "update") {
      if (!allowedKeys(operation, ["op", "id", "file", "span", "new_text"]) || !nonempty(operation.new_text)) throw new Error("Invalid update.");
      let file: string, span: string, id: string | undefined;
      if (operation.id !== undefined) {
        if (operation.file !== undefined || operation.span !== undefined) throw new Error("Choose one update reference.");
        const fact = findFact(operation.id); file = existing(fact.file); span = fact.span; id = fact.id;
      } else {
        file = existing(operation.file);
        const original = prepared.files[file]!;
        const line = typeof operation.span === "string" && !/[\r\n]/.test(operation.span) && original.split("\n").includes(operation.span) && /^(?:\s*[-*]\s+\[[ xX]\]\s+|\s*\||#{1,6}\s)/.test(operation.span);
        const fact = prepared.facts.find((item) => item.file === file && item.span === operation.span && item.status === "current");
        if (!nonempty(operation.span) || (!line && !fact)) throw new Error("Update span is not a known current fact or a complete checkbox, table row, or heading line.");
        if (line && !fact && /^#{1,6}\s/.test(operation.span) && !/^#{1,6}\s[^\r\n]+$/.test(operation.new_text)) throw new Error("A heading update must give one heading line.");
        span = operation.span;
        id = fact?.id;
      }
      const originalIndex = once(prepared.files[file]!, span), originalEnd = originalIndex + span.length;
      const used = ranges.get(file) ?? [];
      if (used.some((range) => originalIndex < range.end && originalEnd > range.start)) throw new Error("Updates overlap in the original file.");
      used.push({ start: originalIndex, end: originalEnd });
      ranges.set(file, used);
      const text = after[file]!, index = once(text, span);
      if (span === operation.new_text) throw new Error("Update does not change the text.");
      after[file] = text.slice(0, index) + operation.new_text + text.slice(index + span.length);
      // A span of a fact becomes an update by its ID, so the fact index follows the new text.
      if (id) updatedFacts.set(id, operation.new_text.trim());
      out.push(id ? { op: "update", id, new_text: operation.new_text } : { op: "update", file, span, new_text: operation.new_text });
    } else if (operation.op === "add") {
      if (!allowedKeys(operation, ["op", "file", "after", "after_span", "section", "text"]) || !nonempty(operation.text)) throw new Error("Invalid addition.");
      const file = existing(operation.file), text = after[file]!;
      const references = [operation.after, operation.after_span, operation.section].filter((value) => value !== undefined);
      if (references.length > 1 || references.some((value) => !nonempty(value))) throw new Error("Addition needs at most one valid position.");
      if (operation.after !== undefined || operation.after_span !== undefined) {
        const fact = operation.after !== undefined ? findFact(operation.after) : undefined;
        if (fact && fact.file !== file) throw new Error("Anchor is in another file.");
        const span = fact ? fact.span : operation.after_span as string;
        once(prepared.files[file]!, span);
        // An addition after a fact that this answer updated goes after its new text, as the apply of operations.ts does.
        once(text, fact && updatedFacts.has(fact.id) ? updatedFacts.get(fact.id)! : span);
      } else if (operation.section !== undefined) {
        // The last part of a heading path, as sectionEnd of operations.ts reads it: a fact of the code index has the
        // section "Title > Limits", and the model may copy it.
        const title = (operation.section as string).split(/>|\//).pop()!.replace(/^#+\s*/, "").trim().toLowerCase();
        if (headings(prepared.files[file]!, true).filter((heading) => heading.title.toLowerCase() === title).length !== 1) throw new Error("Section was absent or ambiguous in the original file.");
        if (headings(text, true).filter((heading) => heading.title.toLowerCase() === title).length !== 1) throw new Error("Section is absent or ambiguous.");
      }
      after[file] = `${text.trimEnd()}\n${operation.text.trim()}\n`;
      out.push({ op: "add", file, text: operation.text, ...(operation.after !== undefined && { after: operation.after as string }), ...(operation.after_span !== undefined && { after_span: operation.after_span as string }), ...(operation.section !== undefined && { section: operation.section as string }) });
    } else if (operation.op === "new_file") {
      if (!allowedKeys(operation, ["op", "file", "text"]) || !safePath(operation.file) || !nonempty(operation.text)) throw new Error("Invalid new file.");
      const directory = posix.dirname(operation.file), name = posix.basename(operation.file);
      const direct = prepared.targets.directories.includes(directory);
      const parent = posix.dirname(directory);
      const nested = !direct && prepared.targets.directories.includes(parent);
      if (!direct && !nested) throw new Error("New file is outside the allowed directory.");
      if (nested) {
        const folder = posix.basename(directory), folderKey = pathKey(directory), known = createdFolders.get(folderKey);
        const original = prepared.occupied[parent];
        if (!original || original.some((item) => item.normalize("NFC").toLowerCase() === folder.normalize("NFC").toLowerCase()) || usedPaths.has(folderKey) || (known !== undefined && known !== directory)) throw new Error("New subfolder collides with an existing path.");
        createdFolders.set(folderKey, directory);
      }
      const occupied = direct ? prepared.occupied[directory] : [];
      const folded = name.normalize("NFC").toLowerCase();
      if (!name.endsWith(".md") || name === ".md" || /^(?:_template|index)\.md$/i.test(name) || usedPaths.has(pathKey(operation.file)) || createdFolders.has(pathKey(operation.file)) || !occupied || occupied.some((item) => item.normalize("NFC").toLowerCase() === folded)) throw new Error("New file is forbidden or already exists.");
      after[operation.file] = operation.text.trim() + "\n";
      usedPaths.add(pathKey(operation.file));
      createdIn.add(direct ? directory : parent);
      out.push({ op: "new_file", file: operation.file, text: operation.text });
    } else throw new Error("Unsupported operation.");
  }
  // A directory with an existing target file permits a new file but does not require one (run 7, 2026-11-23): Write can
  // put the whole contribution in the existing file. A directory with no target file still needs its new file.
  const hasFile = (directory: string) => prepared.targets.files.some((file) => posix.dirname(file) === directory);
  if (prepared.targets.directories.some((directory) => !createdIn.has(directory) && !hasFile(directory))) throw new Error("A requested directory has no new file.");
  // A new Markdown link in a changed line must point at a file of the handbook or of this answer.
  for (const file of Object.keys(after).filter((path) => before[path] !== after[path])) {
    const references = (text: string) => [
      ...[...text.matchAll(/\]\(\s*(?:<([^>]+)>|([^\s)]+))(?:\s+[^)]*)?\s*\)/g)].map((match) => match[1] ?? match[2]!),
      ...[...text.matchAll(/^\s*\[[^\]]+\]:\s*(?:<([^>]+)>|([^\s]+))/gm)].map((match) => match[1] ?? match[2]!),
      ...[...text.matchAll(/`([^`\r\n]+)`/g)].map((match) => match[1]!),
    ];
    const originalLinks = new Set(references(before[file] ?? ""));
    const originalLines = new Map<string, number>();
    for (const line of (before[file] ?? "").split("\n")) originalLines.set(line, (originalLines.get(line) ?? 0) + 1);
    for (const line of after[file]!.split("\n")) {
      const count = originalLines.get(line) ?? 0;
      if (count) { originalLines.set(line, count - 1); continue; }
      for (const link of references(line)) {
        if (originalLinks.has(link) || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(link)) continue;
        const raw = link.split("#")[0]!.split("?")[0]!;
        let path: string;
        try { path = decodeURIComponent(raw); } catch { throw new Error("Invalid encoded file link."); }
        if (!/\.md$/i.test(path)) continue;
        if (path.startsWith("/") || path.includes("\\")) throw new Error("Unsafe new Markdown link.");
        const target = posix.normalize(posix.join(posix.dirname(file), path));
        if (!safePath(target) || !Object.hasOwn(after, target)) throw new Error(`New Markdown link has no file: ${file} -> ${path}`);
      }
    }
  }
  return { operations: out, coverage: answer.coverage as Record<string, { operations: number[]; facts: string[] }> };
}
