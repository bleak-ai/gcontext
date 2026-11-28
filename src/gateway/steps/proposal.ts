// The proposal of the steps capture: Search, then for each
// group of kept passages Compare and Place by Jev, and Write by one Claude call, on the one staged copy of the
// proposal (proposal/addition.ts calls it). A later group selects again, so it sees what an earlier group changed.
//
// The ways it can fail, written before the code:
//  1. A passage disappears in silence: each passage of a group ends with operations, with the facts that already hold
//     it, with "the handbook already holds it" from Compare, or in the pending list with its text and why.
//  2. Write gets a passage that Compare or Place could not decide: need-context after the full-guide retry, no
//     destination, or too many folders make the whole group pending. No Write call for it.
//  3. A wrong coverage key or an invalid operation is saved as a proposal: checkWrite throws before any file of the staged
//     copy changes, and the proposal fails with the reason.
//  4. Search finds more than one group: each group runs on the same staged copy, in order, as the grouped proposal does.
//  5. The smaller Search view is empty: the whole view of the group is used, with a note.
//  6. The fact index does not follow the new text: the checked operations go through applyOperations, which updates it.
//  7. A Write answer that is not JSON, or a call with no answer: it throws, and the proposal fails with the reason.
//  8. The chosen folder of the shortlist does not exist yet (a new handbook), so Place has no folder: Place offers it as a
//     new folder, and code makes it in the staged copy before Write.
//  9. A correction outside the chosen folder is lost: Compare marks a file outside it "change" (product/mvp.md listed
//     built parts as "not built" while the session went to scoring/, trial context-health, run 4), and the folder filter
//     removed it. When the overall answer is update-existing, the files that Compare marks change pass from any folder.
//     A new file, and a file that Place may allow, stay inside the chosen folder.
// 10. The shortlist keeps passages for several folders (folders of select.json), and one run for all of them writes
//     into one folder only: each folder runs as its own proposal step, in order, on the one staged copy, with its
//     records in folders/<n>-<folder>/. A later folder sees what an earlier folder changed.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ledger } from "../facts/ledger.js";
import { selectionView } from "../facts/embeddings.js";
import { groupPieces, PIECES_CAP, selectPieces, VIEW_CAP } from "../proposal/group.js";
import { applyOperations, type Applied, type Operation } from "../proposal/operations.js";
import type { CallFunction } from "../../models/types.js";
import { step, stepAttributes } from "../timings.js";
import { ask, choiceOf, compareQuestions, placeQuestions, type JevLog, type Passage, type Rules } from "./decisions.js";
import { smallerSearch } from "./search.js";
import { checkWrite, inventory, parseWrite, prepareWrite } from "./write.js";

export type StepsPiece = { label: string; summary?: string; errors: string[]; operations: Applied[]; notes: string[] };
export type Pending = { label: string; text: string; reason: string };
export type StepsResult = { pieces: StepsPiece[]; pending: Pending[]; notes: string[]; groups: unknown[] };

// What Select saved in the capture folder (select.json): the kept passages with their kind and time, and the user
// question before each kept agent answer.
// pending: the passages that Select left pending, with why, so the result of the proposal lists them too.
// chosenFolder: the folder of the shortlist, the only one that Place may choose. chosenFolderKeep: its keep line in
// ## Folders, the start of its description in Place.
// folders: the per-folder shortlist, one run for each folder with its own kept passages (failure 10).
export type FolderRun = { chosenFolder: string; chosenFolderKeep?: string; run: string; kept: Passage[] };
export type SavedSelection = { kept: Passage[]; questions: Record<string, string>; pending?: { passage: Passage; reason: string }[]; chosenFolder?: string; chosenFolderKeep?: string; folders?: FolderRun[] };

const write = (file: string, value: unknown) => { mkdirSync(join(file, ".."), { recursive: true }); writeFileSync(file, typeof value === "string" ? value : `${JSON.stringify(value, null, 2)}\n`); };

export async function stepsProposal(input: {
  dir: string; handbook: string; ledger: Ledger; contributions: { label: string; text: string }[]; selection: SavedSelection; vectors: string;
  reads: string[]; rules: Rules; call: CallFunction; log: JevLog; protect?: (line: string) => boolean; exclude?: (path: string) => boolean | "rules";
}): Promise<StepsResult> {
  if (input.selection.folders?.length) return eachFolder(input, input.selection.folders);
  const { dir, handbook, ledger, rules, log } = input;
  const chosenFolder = input.selection.chosenFolder?.replace(/^\/+|\/+$/g, "");
  const inChosenFolder = (path: string) => chosenFolder === undefined || chosenFolder === "" || path.startsWith(`${chosenFolder}/`);
  const byId = new Map(input.selection.kept.map((passage) => [passage.id, passage]));
  // A piece of units.json with no saved passage (an older capture folder) gets the kind unknown.
  const passages = input.contributions.map((piece, position): Passage => byId.get(piece.label) ?? { id: piece.label, index: position, kind: "unknown", text: piece.text, origin: "" });
  const records = new Map<string, StepsPiece>(passages.map((passage) => [passage.id, { label: passage.id, errors: [], operations: [], notes: [] }]));
  const pending: Pending[] = (input.selection.pending ?? []).map(({ passage, reason }) => ({ label: passage.id, text: passage.text, reason }));
  const notes: string[] = [];
  const groups: unknown[] = [];
  if (!passages.length) return { pieces: [], pending, notes, groups };
  // The Search text of a passage: the user question before an agent answer, then the answer.
  const queryOf = (passage: Passage) => ({ label: passage.id, text: input.selection.questions[passage.id] ? `${input.selection.questions[passage.id]}\n${passage.text}` : passage.text });
  const first = await step("select facts", () => selectPieces(ledger, handbook, passages.map(queryOf), input.vectors, true), { pieces: passages.length });
  const planned = step("grouping", () => groupPieces(handbook, ledger, first, VIEW_CAP, PIECES_CAP, input.reads));
  stepAttributes({ groups: planned.length });
  for (const [position, plannedGroup] of planned.entries()) {
    const number = position + 1, folder = join(dir, "groups", String(number).padStart(2, "0"));
    const labels = plannedGroup.pieces.map((piece) => piece.label);
    const members = labels.map((label) => passages.find((passage) => passage.id === label)!);
    const record: Record<string, unknown> = { pieces: labels };
    groups.push(record);
    const hold = (reason: string) => {
      record.pending = reason;
      for (const passage of members) {
        pending.push({ label: passage.id, text: passage.text, reason });
        records.get(passage.id)!.summary = `Pending: ${reason}`;
      }
    };
    await step(`group ${number}`, async () => {
      // A later group selects again on the changed copy.
      const matches = position === 0 ? plannedGroup.pieces : await selectPieces(ledger, handbook, members.map(queryOf), input.vectors, true);
      const group = position === 0 ? plannedGroup : groupPieces(handbook, ledger, matches, Infinity, PIECES_CAP, input.reads)[0]!;
      const raw = selectionView(handbook, ledger, group.top, { anchors: group.anchors, reads: input.reads }).view;
      const contexts = members.flatMap((passage) => input.selection.questions[passage.id] ? [{ text: input.selection.questions[passage.id]! }] : []);
      const smaller = smallerSearch({ text: raw, reads: input.reads, anchors: matches.flatMap((match) => match.anchors ?? []), selected: [...members, ...contexts] });
      if (!smaller) notes.push(`group ${number}: the smaller Search view was empty, so Compare got the whole view`);
      const search = smaller?.text ?? raw;
      write(join(folder, "search.md"), search);
      record.search_characters = search.length;

      // Compare, with the reduced guides, then once with the full guides when an answer needs context.
      let compare = compareQuestions(members, search, rules, false);
      let answers = await ask(log, `compare group ${number}`, compare.state, compare.questions);
      if ([...answers.values()].some((answer) => answer.choice === "need-context")) {
        compare = compareQuestions(members, search, rules, true);
        answers = await ask(log, `compare group ${number} full guides`, compare.state, compare.questions);
        record.full_guides = true;
      }
      const overall = choiceOf(answers, "overall");
      const marked = compare.files.filter((file) => choiceOf(answers, file.id) === "change");
      const changeFiles = overall === "update-existing" ? marked : marked.filter((file) => inChosenFolder(file.path));
      const outside = changeFiles.filter((file) => !inChosenFolder(file.path)).map((file) => file.path);
      record.compare = { overall, change: changeFiles.map((file) => file.path), ...(outside.length && { outsideChosenFolder: outside }) };
      if ([...answers.values()].some((answer) => answer.choice === "need-context")) return hold("Compare needs context that the handbook view does not give.");
      if (overall === "no-change") {
        if (changeFiles.length) return hold("Compare says no change overall, but a file needs a change.");
        for (const passage of members) records.get(passage.id)!.summary = "The handbook already holds it (Compare: no change).";
        return;
      }

      // Place: code keeps a correction in the files of Compare. Else Jev chooses the files and a folder for a new file.
      let files: string[] = [], directories: string[] = [];
      if (overall === "update-existing") {
        files = changeFiles.map((file) => file.path);
        record.place = { method: "code: the files that Compare marks change", files };
      } else {
        const place = placeQuestions(members, search, changeFiles, rules, chosenFolder, input.selection.chosenFolderKeep);
        if (!place) return hold("Place has more folders than one question can hold.");
        const placed = await ask(log, `place group ${number}`, place.state, place.questions);
        if ([...placed.values()].some((answer) => answer.choice === "need-context")) return hold("Place needs context to choose the destination.");
        files = changeFiles.filter((file) => choiceOf(placed, file.id) === "allow").map((file) => file.path);
        const chosen = place.folders.find((item) => item.id === choiceOf(placed, "new-file"));
        directories = chosen ? [chosen.path] : [];
        // A new folder of ## Folders: code makes it in the staged copy, so Write can put its new file there. Write makes
        // no index file (write.md), and the parent guides go to Write as for any folder.
        const created = !!chosen && "new" in chosen && !existsSync(join(handbook, chosen.path));
        if (created) mkdirSync(join(handbook, chosen.path), { recursive: true });
        if (chosen && existsSync(join(handbook, chosen.path, "index.md"))) files.push(`${chosen.path}/index.md`);
        record.place = { files, directories, ...(created && { newFolder: chosen.path }) };
      }
      files = [...new Set(files)];
      if (!files.length && !directories.length) return hold("Place found no destination file or folder.");

      // Write: one Claude call. Its answer is checked on texts in memory before the staged copy changes.
      const templates = directories.filter((folderPath) => existsSync(join(handbook, folderPath, "_template.md"))).map((folderPath) => `${folderPath}/_template.md`);
      const prepared = prepareWrite({ selected: members, targets: { files, directories }, handbook, ledger, rules, templates });
      write(join(folder, "write-request.md"), prepared.prompt);
      const made = input.call(prepared.prompt, { label: `write group ${number}`, tools: [] });
      write(join(folder, "write-answer.txt"), made.answer);
      let checked;
      try { checked = checkWrite(inventory(handbook), prepared, parseWrite(made.answer)); }
      catch (error) { throw new Error(`Write of group ${number} was rejected: ${(error as Error).message}`); }
      const applied = applyOperations(handbook, ledger, checked.operations as Operation[], input.protect, input.exclude);
      write(join(folder, "operations.json"), { operations: applied.operations, coverage: checked.coverage, errors: applied.errors });
      if (applied.lost.length) notes.push(`group ${number}: ${applied.lost.length} facts lost their span: ${applied.lost.map((entry) => entry.id).join(", ")}`);
      prepared.labels.forEach((label, at) => {
        const passage = members[at]!, cover = checked.coverage[label]!, own = records.get(passage.id)!;
        own.operations.push(...cover.operations.map((index) => applied.operations[index]!));
        own.errors.push(...cover.operations.map((index) => applied.operations[index]!.refused).filter((reason): reason is string => !!reason));
        if (!cover.operations.length) own.summary = `The handbook already holds it: ${cover.facts.join(", ")}.`;
        else if (cover.facts.length) own.notes.push(`also held by ${cover.facts.join(", ")}`);
      });
    }, { pieces: labels.length });
  }
  return { pieces: passages.map((passage) => records.get(passage.id)!), pending, notes, groups };
}

// select.json of a capture folder, or no saved passages for an older folder.
export function savedSelection(captureDir: string): SavedSelection {
  const file = join(captureDir, "select.json");
  if (!existsSync(file)) return { kept: [], questions: {} };
  const value = JSON.parse(readFileSync(file, "utf8")) as Partial<SavedSelection>;
  return { kept: value.kept ?? [], questions: value.questions ?? {}, pending: value.pending ?? [], ...(typeof value.chosenFolder === "string" && { chosenFolder: value.chosenFolder }), ...(typeof value.chosenFolderKeep === "string" && { chosenFolderKeep: value.chosenFolderKeep }), ...(Array.isArray(value.folders) && { folders: value.folders }) };
}

// The per-folder shortlist (failure 10): one proposal step for each folder, in order, on the same staged copy. The
// pending passages of Select come once, before the folders.
async function eachFolder(input: Parameters<typeof stepsProposal>[0], folders: FolderRun[]): Promise<StepsResult> {
  const result: StepsResult = { pieces: [], pending: (input.selection.pending ?? []).map(({ passage, reason }) => ({ label: passage.id, text: passage.text, reason })), notes: [], groups: [] };
  for (const folder of folders) {
    const ids = new Set(folder.kept.map((passage) => passage.id));
    const made = await step(`folder ${folder.chosenFolder}`, () => stepsProposal({ ...input, dir: join(input.dir, "folders", folder.run),
      contributions: input.contributions.filter((piece) => ids.has(piece.label)),
      selection: { kept: folder.kept, questions: input.selection.questions, chosenFolder: folder.chosenFolder, ...(folder.chosenFolderKeep && { chosenFolderKeep: folder.chosenFolderKeep }) } }));
    result.pieces.push(...made.pieces);
    result.pending.push(...made.pending);
    result.notes.push(...made.notes.map((note) => `${folder.chosenFolder} ${note}`));
    result.groups.push({ folder: folder.chosenFolder, records: `folders/${folder.run}`, groups: made.groups });
  }
  return result;
}
