// gcontext relocate <name> [--dry]: after a move of a handbook to another machine, or of its session folder, the saved
// data of the sessions follows the reader. The Preanalyses (maps/v2/<input id>/), the discard and delete marks
// (capture-inputs.json), and the source edits (source-edits/) are kept under the input ID: a hash of the reader, its
// location, and its layout (src/readers/inputs.ts). A new location gives a new ID, and the old data does not show.
// It moves the data of exactly one old ID with data to the current ID, and only when the current ID has none. Else it
// changes nothing and says why. --dry says what it would move. It reads and writes files only. No model call.
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, realpath, rename, writeFile } from "node:fs/promises";
import { basename, extname, resolve } from "node:path";
import { editPath, sourceFingerprint } from "../readers/capture-selection.js";
import { inputsFile, readInputs, readMarks, type SavedInput } from "../readers/inputs.js";
import type { Source } from "./contracts/source.js";
import { editedSource } from "./extraction/capture.js";
import { MAP_VERSION, type SavedMap } from "./preanalyse/contract.js";
import { takeLock } from "./state/lock.js";
import { existingInstance } from "./state/paths.js";

type SavedEdit = { fingerprint: string; source: Source; revision: string };
type EditMove = { from: string; to: string; session: string; value: SavedEdit };
export type Relocation = { ok: boolean; changed: boolean; text: string };

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const folders = async (path: string) => existsSync(path) ? (await readdir(path, { withFileTypes: true })).filter((item) => item.isDirectory()).map((item) => item.name).sort() : [];
const jsonFiles = async (path: string) => existsSync(path) ? (await readdir(path)).filter((item) => item.endsWith(".json") && !item.startsWith(".")).sort() : [];
async function writeJson(file: string, value: unknown) {
  await writeFile(`${file}.next`, `${JSON.stringify(value, null, 2)}\n`);
  await rename(`${file}.next`, file);
}

// The session paths of the location of the reader: the files of a session folder, or the one record.
async function sessionPaths(input: SavedInput): Promise<string[]> {
  if (input.layout === "record") return existsSync(input.location) ? [input.location] : [];
  if (!existsSync(input.location)) return [];
  return (await readdir(input.location)).filter((item) => !item.startsWith(".")).sort().map((item) => resolve(input.location, item));
}

export async function relocate(name: string, dry: boolean): Promise<Relocation> {
  const root = existingInstance(name).root;
  const lock = dry ? undefined : await takeLock(existingInstance(name).lock, 0);
  try {
    // The text folder (POST /text) is in the state folder, not a source of the reader: relocate leaves it and its data.
    const all = await readInputs(name);
    const inputs = all.filter((input) => !input.text);
    if (inputs.length !== 1) return { ok: false, changed: false, text: `The reader of ${name} gives ${inputs.length} session sources. relocate needs exactly one.` };
    const current = inputs[0]!;
    const head = `The reader of ${name} reads ${current.location} (${current.adapter}). Its input ID is ${current.id}.`;
    const mapsRoot = resolve(root, "maps", MAP_VERSION.replace("map/", "v"));
    const marks = await readMarks(name);
    const marksOf = (id: string) => marks.find((item) => item.id === id);
    const markCount = (id: string) => (marksOf(id)?.discarded?.length ?? 0) + (marksOf(id)?.deleted?.length ?? 0);
    const mapKeys = async (id: string) => folders(resolve(mapsRoot, id));

    // The source edits of the current ID: the edit files of the sessions of the location now.
    const editsFolder = resolve(root, "source-edits");
    const edits = await jsonFiles(editsFolder);
    const paths = await sessionPaths(current);
    const currentEdits = new Set<string>();
    for (const path of paths) { try { currentEdits.add(basename(editPath(name, current.id, await realpath(path)))); } catch { /* A link that leads nowhere has no edit. */ } }
    const otherEdits = edits.filter((file) => !currentEdits.has(file));

    const currentData = [
      ...(markCount(current.id) ? [count(markCount(current.id), "mark")] : []),
      ...((await mapKeys(current.id)).length ? [`Preanalyses in maps/v2/${current.id}/`] : []),
      ...(edits.some((file) => currentEdits.has(file)) ? ["source edits"] : []),
    ];
    const ids = [...new Set([...marks.map((item) => item.id), ...await folders(mapsRoot)])].filter((id) => id !== current.id && !all.some((input) => input.text && input.id === id));
    const olds: string[] = [];
    for (const id of ids) if (markCount(id) || (await mapKeys(id)).length) olds.push(id);
    if (!olds.length) {
      const why = otherEdits.length ? ` ${count(otherEdits.length, "source edit")} of no known input stay in source-edits/.` : "";
      return { ok: true, changed: false, text: `${head}\nNothing to move: no other input ID has saved Preanalyses or marks.${why}` };
    }
    if (olds.length > 1) return { ok: false, changed: false, text: `${head}\nNothing moved: ${olds.length} old input IDs have saved data (${olds.join(", ")}). relocate moves only one.` };
    const old = olds[0]!;
    if (currentData.length) return { ok: false, changed: false, text: `${head}\nNothing moved: the old input ID ${old} has saved data, but the current input ID has saved data too (${currentData.join(", ")}).` };

    // The current input with the marks of the old ID, in the order of readInputs, so the fingerprint of a moved source
    // edit is the one that the preview computes after the move.
    const oldMarks = marksOf(old);
    const next: SavedInput = { ...current, ...(oldMarks?.discarded && { discarded: oldMarks.discarded }), ...(oldMarks?.deleted && { deleted: oldMarks.deleted }) };
    const keys = await mapKeys(old);
    const pathOf = (key: string) => current.layout === "record" && key === "record" ? current.location : resolve(current.location, key);

    // The source edits that follow: an edit whose session is in the location now, by the session ID, and whose
    // entries fit the source of the reader.
    const moves: EditMove[] = [];
    const stay: string[] = [];
    for (const file of otherEdits) {
      let value: SavedEdit;
      try { value = JSON.parse(await readFile(resolve(editsFolder, file), "utf8")) as SavedEdit; } catch (error) { stay.push(`${file}: ${message(error)}`); continue; }
      const session = value.source?.id;
      const candidates = paths.filter((path) => basename(path, extname(path)) === session);
      let found: EditMove | undefined;
      let reason = `no session ${session} in ${current.location}`;
      for (const path of candidates) {
        try {
          const now = await sourceFingerprint(name, next, path);
          editedSource(now.source, value.source);
          found = { from: file, to: basename(editPath(name, current.id, now.target)), session, value: { ...value, fingerprint: now.fingerprint } };
          break;
        } catch (error) { reason = `${session}: ${message(error)}`; }
      }
      if (found) moves.push(found); else stay.push(`${file}: ${reason}`);
    }

    const lines = [
      head,
      `The old input ID with saved data: ${old}.`,
      `${dry ? "Would move" : "Moved"} to ${current.id}:`,
      `  Preanalyses: ${count(keys.length, "session")}${keys.length ? ` (maps/v2/${old}/ to maps/v2/${current.id}/)` : ""}`,
      `  Discard marks: ${oldMarks?.discarded?.length ?? 0}. Delete marks: ${oldMarks?.deleted?.length ?? 0}.`,
      `  Source edits: ${moves.length}${moves.length ? ` (${moves.map((item) => item.session).join(", ")})` : ""}`,
      ...(stay.length ? [`Source edits that stay where they are: ${stay.length}`, ...stay.map((item) => `  ${item}`)] : []),
      ...(dry ? ["Nothing changed (--dry)."] : []),
    ];
    if (dry) return { ok: true, changed: false, text: lines.join("\n") };

    // The marks: the old entry becomes the entry of the current ID. The marks of other IDs stay.
    if (oldMarks) {
      const { id: _id, ...rest } = oldMarks;
      await writeJson(inputsFile(name), [...marks.filter((item) => item.id !== old && item.id !== current.id), { id: current.id, ...rest }]);
    }
    // The Preanalyses: the folder of the old ID becomes the folder of the current ID. Each saved file names its input
    // and its session path, so the list reads it only with the new ones.
    if (keys.length) {
      const target = resolve(mapsRoot, current.id);
      await rename(resolve(mapsRoot, old), target);
      for (const key of keys) {
        for (const file of await jsonFiles(resolve(target, key))) {
          const saved = JSON.parse(await readFile(resolve(target, key, file), "utf8")) as SavedMap;
          await writeJson(resolve(target, key, file), { ...saved, input: current.id, path: pathOf(key) });
        }
      }
    }
    // The source edits: the file under the new name, with the fingerprint of the session after the move.
    if (moves.length) await mkdir(editsFolder, { recursive: true });
    for (const item of moves) {
      await rename(resolve(editsFolder, item.from), resolve(editsFolder, item.to));
      await writeJson(resolve(editsFolder, item.to), item.value);
    }
    return { ok: true, changed: true, text: lines.join("\n") };
  } finally { await lock?.release(); }
}
