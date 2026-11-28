import { existsSync, readFileSync, realpathSync, lstatSync } from "node:fs";
import { readdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, relative, resolve } from "node:path";
import { createHash } from "node:crypto";
import { z } from "zod";
import { captureDir } from "../capture-flow.js";
import { Source } from "../contracts/source.js";
import { ExtractionOutput } from "../contracts/unit.js";
import { proposalLines } from "../proposal/proposal.js";
import { included, readSetup } from "../state/handbook.js";
import { existingInstance } from "../state/paths.js";
import { parseRules } from "../state/rules.js";
import type { BlockRef, ReviewContext, ReviewPassage, ReviewRule, ReviewSelection, RuleChange, RuleTarget } from "../review-contract.js";
import { blockKey, changesOf } from "../proposal/changes.js";
import { proposalFiles } from "../proposal/marks.js";

export const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
export const optional = <T>(path: string): T | undefined => existsSync(path) ? read<T>(path) : undefined;
export const Base = z.object({ instance: z.string().min(1), dir: z.string().min(1) });
const Passage = z.object({ passageId: z.string().min(1), start: z.number().int().nonnegative(), end: z.number().int().positive() }).strict();
const Blocks = z.object({ blocks: z.array(z.object({
  file: z.string().min(1), side: z.enum(["after", "before"]), first: z.number().int().positive(), last: z.number().int().positive(), hashes: z.array(z.string()).min(1),
}).strict()).min(1).max(2000) }).strict();
// Ask why takes a list of blocks of one file (a selection, a change, or a file), or a part of one saved passage.
export const Selection = z.union([Blocks, Passage]);
export const RequestId = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/);
export function directory(instance: string, raw: string) {
  const dir = captureDir(instance, raw);
  const root = realpathSync(existingInstance(instance).traces);
  const resolved = realpathSync(dir);
  const rel = relative(root, resolved);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) throw new Error("The capture is outside this handbook.");
  const trace = read<{ instance: string }>(resolve(resolved, "trace.json"));
  if (trace.instance !== instance) throw new Error("The capture belongs to another handbook.");
  return resolved;
}
export function assertOpen(dir: string) {
  if (existsSync(resolve(dir, "review/change.json"))) throw new Error("This is a previous proposal. Open the new capture or retry it.");
  const status = read<{ status: string }>(resolve(dir, "addition/status.json"));
  if (status.status !== "proposed") throw new Error("Only an open proposal can change its rules.");
}
export function targets(instance: string): Array<RuleTarget & { text: string; absolute: string }> {
  const setup = readSetup(instance);
  const rules = existingInstance(instance).rules;
  const root = realpathSync(setup.handbook);
  const folder = included(setup).filter((path) => basename(path) === "index.md").map((path) => {
    const absolute = resolve(setup.handbook, path);
    const rel = relative(root, realpathSync(absolute));
    if (rel.startsWith("..") || isAbsolute(rel) || lstatSync(absolute).isSymbolicLink()) throw new Error("A folder rule uses an unsafe path or link.");
    return { id: `folder:${path}`, title: `Folder rules / ${dirname(path) === "." ? "Handbook" : dirname(path)}`, path, text: readFileSync(absolute, "utf8"), absolute };
  });
  if (lstatSync(rules).isSymbolicLink()) throw new Error("The handbook rules use a symbolic link.");
  return [{ id: "handbook", title: "Handbook rules", path: "rules.md", text: readFileSync(rules, "utf8"), absolute: rules }, ...folder];
}
export function validateEdit(target: RuleTarget, before: string, after: string) {
  if (!after.trim() || after.length > 200_000 || after === before) throw new Error("The rule needs a valid change.");
  if (target.id !== "handbook") return;
  // The parser refuses the new text with its message: a line with the ID of a line of gcontext, the old form of
  // rules.md, or an ID that is there twice (state/rules.ts).
  const next = parseRules(after);
  if (next.keep.some((line) => !line.text) || next.ban.some((line) => !line.text)) throw new Error("The handbook rules need valid keep and drop lines.");
  const protectedLines = before.split(/\r?\n/).filter((line) => /(?:drop|ban).*wins.*keep|(?:no |not |never )copy.*data|data.*(?:another|other) system/i.test(line));
  for (const line of protectedLines) if (!after.split(/\r?\n/).includes(line)) throw new Error("A protected rule cannot change.");
}
export function passages(instance: string, dir: string): ReviewPassage[] {
  const list: ReviewPassage[] = [];
  for (const piece of proposalLines(instance, resolve(dir, "addition"))) for (const [index, op] of piece.operations.entries()) {
    if (!op.applied || !op.file || !op.lines.length) continue;
    const afterFile = resolve(dir, "addition/after", op.file);
    if (!existsSync(afterFile) || relative(resolve(dir, "addition/after"), afterFile).startsWith("..")) continue;
    const after = readFileSync(afterFile, "utf8");
    let text = op.op === "new_file" ? after : op.lines.join("\n");
    if (op.op !== "new_file" && !after.includes(text)) {
      const lines = after.split("\n");
      const starts = lines.flatMap((line, index) => line === op.lines[0] ? [index] : []);
      const candidates = starts.flatMap((start) => {
        let last = start;
        for (const line of op.lines.slice(1)) { const found = lines.indexOf(line, last + 1); if (found < 0) return []; last = found; }
        return [lines.slice(start, last + 1).join("\n")];
      });
      if (candidates.length !== 1) continue;
      text = candidates[0]!;
    }
    const found = list.find((item) => item.file === op.file && item.text === text);
    if (found) { if (!found.pieceIds.includes(piece.id)) found.pieceIds.push(piece.id); }
    else list.push({ id: `${piece.id}:${index}`, file: op.file, text, pieceIds: [piece.id] });
  }
  return list;
}
export function savedRules(dir: string): ReviewRule[] {
  const file = resolve(dir, "before/rules.md");
  const list: ReviewRule[] = [{ id: "handbook", title: "Handbook rules", path: "rules.md", text: existsSync(file) ? readFileSync(file, "utf8") : "", ...(!existsSync(file) && { missing: true }) }];
  const snapshots = optional<Array<{ path: string; text: string }>>(resolve(dir, "before/guides.json"));
  if (snapshots) list.push(...snapshots.map(({ path, text }) => ({ id: `folder:${path}`, title: `Folder rules / ${dirname(path) === "." ? "Handbook" : dirname(path)}`, path, text })));
  else {
    // The staged before files are the exact folder guides read by the addition.
    const root = resolve(dir, "addition/before");
    if (existsSync(root)) {
      const walk = (folder: string): void => {
        for (const entry of requireEntries(folder, { withFileTypes: true })) {
          const file = resolve(folder, entry.name);
          if (entry.isDirectory()) walk(file);
          else if (entry.name === "index.md") {
            const path = relative(root, file);
            list.push({ id: `folder:${path}`, title: `Folder rules / ${dirname(path)}`, path, text: readFileSync(file, "utf8") });
          }
        }
      };
      walk(root);
    }
    if (list.length === 1) list.push({ id: "missing-guides", title: "Folder rules", path: "", text: "The folder rules used by this capture were not saved.", missing: true });
  }
  return list;
}
import { readdirSync as requireEntries } from "node:fs";
const bare = (line: string) => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/, "").trim();
// The blocks of Ask why, checked against the saved files of the proposal, with the pieces whose operations wrote them.
// Removed text has its own path: its blocks are in before/, and the pieces are those whose old lines held them. When no
// operation names a line of the blocks, every piece with an operation on the file.
function blockPassage(instance: string, dir: string, refs: BlockRef[]): ReviewPassage & { side: "after" | "before"; removed?: true } {
  const file = refs[0]!.file;
  if (refs.some((ref) => ref.file !== file || ref.side !== refs[0]!.side)) throw new Error("Ask why takes the blocks of one file. Select them again.");
  const known = proposalFiles(resolve(dir, "addition")).filter((item) => item.path === file).flatMap((item) => changesOf(item).flatMap((change) => change.blocks ?? []));
  const blocks = refs.map((ref) => known.find((block) => blockKey(block) === blockKey(ref) && block.last === ref.last && block.hashes.join() === ref.hashes.join()));
  if (blocks.some((block) => !block)) throw new Error("Select a passage from this proposal again.");
  const text = blocks.map((block) => block!.text).join("\n\n");
  const side = refs[0]!.side;
  const lines = blocks.flatMap((block) => block!.text.split("\n")).map(bare).filter((line) => line.length > 2);
  const touched = proposalLines(instance, resolve(dir, "addition")).filter((piece) => piece.operations.some((op) => op.applied && op.file === file));
  const own = touched.filter((piece) => piece.operations.some((op) => op.applied && op.file === file
    && (side === "before" ? (op.old ?? "").split("\n") : [...op.lines, ...(op.text ?? "").split("\n")]).map(bare).some((line) => line.length > 2 && lines.some((wanted) => wanted.includes(line) || line.includes(wanted)))));
  const pieceIds = (own.length ? own : touched).map((piece) => piece.id);
  if (!pieceIds.length) throw new Error("No saved piece wrote these blocks.");
  return { id: `blocks:${file}:${side}:${refs.map((ref) => ref.first).join(",")}`, file, text, pieceIds, side, ...(side === "before" && { removed: true as const }) };
}
export function selectedEvidence(instance: string, dir: string, selection: ReviewSelection) {
  let passage: ReviewPassage, selectedText: string;
  if ("blocks" in selection) { passage = blockPassage(instance, dir, selection.blocks); selectedText = passage.text; }
  else {
    const found = passages(instance, dir).find((item) => item.id === selection.passageId);
    if (!found || selection.start >= selection.end || selection.end > found.text.length || !found.text.slice(selection.start, selection.end).trim()) throw new Error("Select a passage from this proposal again.");
    passage = found; selectedText = found.text.slice(selection.start, selection.end);
  }
  const units = ExtractionOutput.parse(read(resolve(dir, "units.json")));
  const source = Source.parse(read(resolve(dir, "source.json")));
  const pieces = units.pieces.filter((piece) => passage.pieceIds.includes(piece.id));
  if (pieces.length !== passage.pieceIds.length) throw new Error("The saved pieces for this passage are missing.");
  // The keep lines that the extraction of this capture got, saved in units.json. An old capture keeps its before/rules.md
  // in a form that the parser refuses now, so no parse of that file.
  const rules = [...new Set(pieces.map((piece) => piece.line).filter((id): id is string => !!id))].map((id) => {
    const line = units.lines.keep.find((line) => line.id === id);
    if (!line) throw new Error("A matched rule is missing from the saved capture.");
    return { id: `rule:${id}`, title: "Matched handbook rule", path: "rules.md", text: line.text };
  });
  const evidence = [
    ...pieces.map((piece) => ({ id: `piece:${piece.id}`, text: piece.text, keepLine: piece.line ?? null, quotes: piece.from ?? [] })),
    ...rules.map((rule) => ({ id: rule.id, text: rule.text })),
    ...source.paragraphs.filter((part) => pieces.some((piece) => piece.from?.some((quote) => part.text.replace(/\s+/g, " ").toLowerCase().includes(quote.replace(/\s+/g, " ").toLowerCase())))).map((part) => ({ id: `source:${part.index}`, text: part.text })),
  ];
  return { selection, passage, selectedText, pieces, rules, evidence };
}
export async function history(instance: string): Promise<RuleChange[]> {
  const root = resolve(existingInstance(instance).root, "rule-changes");
  if (!existsSync(root)) return [];
  return (await readdir(root)).filter((file) => file.endsWith(".json")).map((file) => read<RuleChange>(resolve(root, file))).sort((a, b) => b.date.localeCompare(a.date));
}
export async function context(instance: string, raw: string): Promise<ReviewContext> {
  const dir = directory(instance, raw);
  const previous = optional<{ previous: string }>(resolve(dir, "review/lineage.json"))?.previous;
  const ownMarker = optional<RuleChange & {pid?: number}>(resolve(dir, "review/change.json"));
  const parent = previous ? optional<RuleChange & {pid?: number}>(resolve(directory(instance, previous), "review/change.json")) : undefined;
  const own = ownMarker ?? (parent?.rerun && realpathSync(parent.rerun) === realpathSync(dir) ? parent : undefined);
  if (own?.status === "running") {
    let running = false;
    try { if (own.pid) { process.kill(own.pid, 0); running = true; } } catch { /* The saved run no longer has a worker. */ }
    if (!running) { own.status = "failed"; own.error = "The capture was interrupted. Retry capture."; }
  }
  return { passages: passages(instance, dir), rules: savedRules(dir), changes: await history(instance), superseded: !!ownMarker, ...(previous && { previous }), ...(own && own.status !== "done" && { pending: own }) };
}
