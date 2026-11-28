// The marks of the review of one proposal: review/marks.json of the capture folder. The proposal files stay as the AI
// made them; the marks are a separate file. Accept (addition.ts) writes the proposal without its Bad blocks, and the
// Accept panel of the viewer reads the same result first (markResult in changes.ts). No model call here.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, isAbsolute } from "node:path";
import { z } from "zod";
import { writeJson } from "../state/files.js";
import { fileRecord, isIndex, sectionAt, type Entry, type Ledger } from "../facts/ledger.js";
import { markProblems, markResult, splitDiff, textHash, type Mark, type MarksResult, type ProposalFile } from "./changes.js";

// The hash of marks.json as the viewer last read it. "none" when the capture has no marks.
export const NO_MARKS = "none";
const digest = (text: string) => createHash("sha256").update(text).digest("hex");
export const marksFile = (captureDir: string) => join(captureDir, "review", "marks.json");
// The lock of the decision on one proposal: Accept and Reject hold it while they decide, and a save of the marks takes
// it for its write. So a mark never changes under its own Accept, and a mark on any other proposal saves at once. Its
// trace names the decision ("Accept" or "Reject"), so a refused mark can say what runs.
export const decisionLock = (captureDir: string) => join(captureDir, "review", "decision.lock");
// The fingerprint of the proposal that the marks are on: the hash of its saved diff. A rerun has another proposal.
const proposalPrint = (additionDir: string) => textHash(existsSync(join(additionDir, "changes.diff")) ? readFileSync(join(additionDir, "changes.diff"), "utf8") : "");

const MarkSchema = z.object({
  file: z.string().min(1).max(1000), side: z.enum(["after", "before"]), first: z.number().int().positive(), last: z.number().int().positive(),
  hashes: z.array(z.string().regex(/^[0-9a-f]{1,20}$/)).min(1).max(5000), mark: z.enum(["good", "bad"]), comment: z.string().trim().max(500).optional(),
}).strict();
export const MarkList = z.array(MarkSchema).max(5000);
type MarksSaved = { version: 1; proposal: string; marks: Mark[] };

const safePath = (path: string) => !isAbsolute(path) && !path.includes("\\") && path.split("/").every((part) => part && part !== "." && part !== "..");
const readText = (file: string) => (existsSync(file) ? readFileSync(file, "utf8") : null);

// The files of a proposal from its folder (addition/ of a capture): the changed files of status.json and of the diff,
// each with its text in before/ and after/. A file with no hash in status.json is new.
export function proposalFiles(additionDir: string): ProposalFile[] {
  const status = JSON.parse(readFileSync(join(additionDir, "status.json"), "utf8")) as { changed?: string[]; before?: Record<string, string | null> };
  const split = splitDiff(readText(join(additionDir, "changes.diff")) ?? "");
  const paths = [...new Set([...(status.changed ?? []), ...split.map((file) => file.path)])];
  return paths.map((path) => {
    const own = split.find((file) => file.path === path);
    const created = status.before?.[path] === null;
    if (!safePath(path)) return { path, diff: own?.diff ?? "", before: null, after: null, created };
    return { path, diff: own?.diff ?? "", before: readText(join(additionDir, "before", path)), after: readText(join(additionDir, "after", path)), created };
  });
}

// The saved marks of a capture and the hash of their file. A marks file of another proposal, or with marks that do not
// match the saved files, is refused with its reason.
export function readMarks(captureDir: string): { marks: Mark[]; hash: string } {
  const file = marksFile(captureDir);
  if (!existsSync(file)) return { marks: [], hash: NO_MARKS };
  const text = readFileSync(file, "utf8");
  let saved: MarksSaved;
  try { saved = JSON.parse(text) as MarksSaved; } catch { throw new Error("The marks file of this capture is not valid JSON. Move review/marks.json aside to start the marks again."); }
  if (saved.proposal !== proposalPrint(join(captureDir, "addition"))) throw new Error("The marks file belongs to another proposal. Move review/marks.json aside to start the marks again.");
  const marks = MarkList.parse(saved.marks) as Mark[];
  const problems = markProblems(proposalFiles(join(captureDir, "addition")), marks);
  if (problems.length) throw new Error(`The saved marks do not match this proposal: ${problems.join(" ")}`);
  return { marks, hash: digest(text) };
}

// The result of the marks of a proposal, with the hash of the marks that it reads.
export function marksState(additionDir: string): { files: ProposalFile[]; marks: Mark[]; hash: string; result: MarksResult } {
  const { marks, hash } = readMarks(dirname(additionDir));
  const files = proposalFiles(additionDir);
  return { files, marks, hash, result: markResult(files, marks) };
}

// Save the marks of an open proposal. base: the hash of the marks that the viewer showed; a save over newer marks is
// refused. Each mark must be on one block of the proposal, with the hashes of its saved lines.
export async function saveMarks(captureDir: string, raw: unknown, base?: string): Promise<{ marks: Mark[]; hash: string }> {
  if (existsSync(join(captureDir, "review", "change.json"))) throw new Error("This is a previous proposal. Its marks are read only.");
  const status = JSON.parse(readFileSync(join(captureDir, "addition", "status.json"), "utf8")) as { status: string };
  if (status.status !== "proposed") throw new Error(`The proposal is ${status.status}. Its marks are read only.`);
  const marks = MarkList.parse(raw) as Mark[];
  const current = readMarks(captureDir);
  if (base !== undefined && base !== current.hash) throw new Error("The marks changed in another window. Read them again.");
  const problems = markProblems(proposalFiles(join(captureDir, "addition")), marks);
  if (problems.length) throw new Error(problems.join(" "));
  const saved: MarksSaved = { version: 1, proposal: proposalPrint(join(captureDir, "addition")), marks };
  await writeJson(marksFile(captureDir), saved);
  return { marks, hash: digest(readFileSync(marksFile(captureDir), "utf8")) };
}

// The fact index after a trimmed Accept, with no model call. For each file that the marks change:
// - a new file that is not written loses its facts and its record;
// - a file that stays as it was gets its facts and its record of the live fact index back;
// - else the facts of the proposal stay when their span is in the written text, the facts of a restored text come back
//   from the live fact index, the section of a fact follows the written headings, and the record (hash and line keys)
//   is made from the written text.
export function trimmedFacts(proposal: Ledger, live: Ledger | undefined, files: ProposalFile[], result: MarksResult): Ledger {
  const ledger: Ledger = { ...proposal, files: { ...proposal.files }, entries: [...proposal.entries] };
  for (const outcome of result.files) {
    const file = files.find((item) => item.path === outcome.path)!;
    // A file that Accept writes as the proposal made it keeps the facts of the proposal: also a removed file, whose
    // facts the proposal already took out.
    if (outcome.outcome === "written" || (outcome.text !== null && outcome.text === file.after)) continue;
    const path = outcome.path;
    const others = ledger.entries.filter((entry) => entry.file !== path);
    const own = ledger.entries.filter((entry) => entry.file === path);
    if (outcome.text === null) {
      delete ledger.files[path];
      const back = file.created ? [] : (live?.entries ?? []).filter((entry) => entry.file === path);
      if (!file.created && live?.files[path]) ledger.files[path] = live.files[path]!;
      ledger.entries = [...others, ...back];
      continue;
    }
    const text = outcome.text, lines = text.split("\n");
    const restoredText = outcome.restored.map((range) => lines.slice(range.first - 1, range.last).join("\n")).join("\n");
    const back = new Map((live?.entries ?? []).filter((entry) => entry.file === path && entry.status === "current" && !!entry.span && restoredText.includes(entry.span)).map((entry) => [entry.id, entry]));
    // A span that is in the written text fewer times than the facts that hold it keeps only as many facts.
    const room = new Map<string, number>();
    const fits = (entry: Entry) => {
      if (!room.has(entry.span)) room.set(entry.span, text.split(entry.span).length - 1);
      const left = room.get(entry.span)!;
      if (left <= 0) return false;
      room.set(entry.span, left - 1);
      return true;
    };
    const kept: Entry[] = [];
    for (const entry of own) {
      if (back.has(entry.id)) continue;
      if (entry.status === "superseded") { kept.push(entry); continue; }
      if (!entry.span || !fits(entry)) continue;
      // The section follows the written headings when they differ from the headings of the proposal at this span.
      const at = text.indexOf(entry.span), was = (file.after ?? "").indexOf(entry.span);
      const section = sectionAt(text, at);
      kept.push(was >= 0 && sectionAt(file.after ?? "", was) === section ? entry : { ...entry, section });
    }
    for (const entry of back.values()) if (fits(entry)) kept.push(entry);
    ledger.entries = [...others, ...kept];
    if (!isIndex(path)) ledger.files[path] = fileRecord(text);
  }
  return ledger;
}
