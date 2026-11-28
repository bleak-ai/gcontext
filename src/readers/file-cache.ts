import { createHash, randomUUID } from "node:crypto";
import { readFileSync, type Stats } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { BUILD } from "../built.js";

// The cache files of a listing, under <state folder>/cache/: the rows of the session records (rows/), the covered
// messages of the capture copies (captures/), and the revisions of the saved preanalyses (maps/). A cache file holds its
// key and its value. The key names the file that the value comes from, with its size, its times, and its inode, and
// the code that made the value. A file that does not read, or holds another key, is ignored and written again. Only
// gcontext writes these files, and it never needs them: with GCONTEXT_ROW_CACHE=off, every listing reads every record
// again, as before the cache.
export const cacheOn = () => process.env.GCONTEXT_ROW_CACHE !== "off";

// The key of a file: a write changes its size or its times.
export const fileKey = (info: Stats) => ({ size: info.size, mtimeMs: info.mtimeMs, ctimeMs: info.ctimeMs, ino: info.ino });
export const sameFile = (a: Stats, b: Stats) => JSON.stringify(fileKey(a)) === JSON.stringify(fileKey(b));

// The version of the code that makes the cached values: the text of the reader files. A change of the reader code gives
// a new version, so no value of the old code is read. The bundle of the package has no reader files: the build gives its
// version.
const CODE_FILES = ["./file-cache.ts", "./row-cache.ts", "./record.ts", "./capture-selection.ts", "./define.ts", "./claude-code/conversation.ts",
  "./claude-code/adapter.ts", "./claude-code/contract.ts", "./claude-code/cuts.ts", "./claude-code/signals.ts", "./claude-code/title.ts",
  "./claude-code/records.ts", "../gateway/contracts/source.ts"];
let code: string | undefined;
export function cacheCode(): string {
  if (code) return code;
  const hash = createHash("sha256").update("cache/1");
  if (BUILD) hash.update(BUILD);
  else for (const file of CODE_FILES) {
    try { hash.update(readFileSync(new URL(file, import.meta.url))); } catch { hash.update(`no ${file}`); }
  }
  return code = hash.digest("hex").slice(0, 16);
}

// The value of a cache file, or undefined when the file does not read or holds another key.
export async function readCache<T>(file: string, key: unknown): Promise<T | undefined> {
  try {
    const saved = JSON.parse(await readFile(file, "utf8")) as { key?: unknown; value?: T };
    return saved && typeof saved === "object" && saved.key === JSON.stringify(key) ? saved.value : undefined;
  } catch { return undefined; }
}

// Writes a cache file through a temporary file and a rename, so a reader never sees half a file. Two writes of the same
// file at the same time each write a whole file. A write that fails is not an error: the next listing reads again.
export async function writeCache(file: string, key: unknown, value: unknown): Promise<void> {
  const next = `${file}.${randomUUID().slice(0, 8)}.next`;
  try {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(next, JSON.stringify({ key: JSON.stringify(key), value }));
    await rename(next, file);
  } catch { /* The cache is only a cache. */ }
}
