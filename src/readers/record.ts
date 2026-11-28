import { existsSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { basename, extname, relative, resolve, sep } from "node:path";
import type { AdapterInput, RecordLine } from "../gateway/contracts/connection.js";

// The record reader: one record into the lines that a reader gets.
// A record is a .json file, a .jsonl file, or a folder with exactly one of them at its top level.
// One JSON file gives one line. A JSONL file gives one line for each line that is not empty.
// The other files of a folder are the assets: their names only, relative to the folder, sorted.
// No model call, no write.

// A capture folder keeps these files in session/ next to the record. They are never the record.
const NOT_RECORD = new Set(["assets.json", "units.json", "restore.json"]);
const isRecordName = (name: string) => (extname(name) === ".json" || extname(name) === ".jsonl") && !NOT_RECORD.has(name);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function readRecord(path: string): Promise<AdapterInput> {
  const target = resolve(path);
  if (!existsSync(target)) throw new Error(`No record at ${target}.`);
  if (!(await stat(target)).isDirectory()) return lines(target, []);
  const file = await recordFile(target);
  return lines(file, await assetsOf(target));
}

// The one top level .json or .jsonl file of a folder.
async function recordFile(dir: string): Promise<string> {
  const entries = await readdir(dir, { withFileTypes: true });
  const found = entries.filter((entry) => entry.isFile() && isRecordName(entry.name)).map((entry) => entry.name).sort();
  if (!found.length) throw new Error(`No record file (.json or .jsonl) in ${dir}.`);
  if (found.length > 1) throw new Error(`More than one record file (.json or .jsonl) in ${dir}: ${found.join(", ")}.`);
  return resolve(dir, found[0]!);
}

// Every file under the folder except the record file and assets.json, with "/" between the parts, sorted.
async function assetsOf(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile())
    .map((entry) => relative(dir, resolve(entry.parentPath, entry.name)).split(sep).join("/"))
    .filter((name) => name !== "assets.json" && !(isRecordName(name) && !name.includes("/")))
    .sort();
}

async function lines(file: string, assets: string[]): Promise<AdapterInput> {
  const name = basename(file);
  const extension = extname(file);
  if (extension !== ".json" && extension !== ".jsonl") throw new Error(`${file} is not a .json or .jsonl record.`);
  const text = await readFile(file, "utf8");
  const records: RecordLine[] = [];
  if (extension === ".json") {
    try { records.push({ origin: name, value: JSON.parse(text) }); }
    catch (error) { throw new Error(`${file} is not JSON: ${messageOf(error)}.`); }
  } else {
    text.split(/\r?\n/).forEach((line, index) => {
      if (!line.trim()) return;
      try { records.push({ origin: `${name}#${index + 1}`, value: JSON.parse(line) }); }
      catch (error) { throw new Error(`${file} line ${index + 1} is not JSON: ${messageOf(error)}.`); }
    });
  }
  return { id: basename(file, extension), file, records, assets };
}
