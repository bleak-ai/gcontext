import { readFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import type { HandbookFile } from "./contract.js";

// The summary of one file of the handbook for the displays of the Handbook page: its first "# " heading, the first text
// line under it, and the count of its "## " headings. Front matter and the lines of a code fence do not count.
const LEAD_MAX = 200;
export function summary(text: string): { title: string; lead: string; sections: number } {
  const lines = text.split(/\r?\n/);
  let start = 0;
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((line, index) => index > 0 && line.trim() === "---");
    if (end > 0) start = end + 1;
  }
  let title = "", lead = "", sections = 0, fence = false, titleLine = -1;
  for (let index = start; index < lines.length; index++) {
    const line = lines[index]!;
    if (/^\s*(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    if (/^##\s/.test(line)) sections++;
    if (!title && /^#\s+\S/.test(line)) { title = line.replace(/^#\s+/, "").replace(/\s+#*\s*$/, "").trim(); titleLine = index; }
  }
  // The lead: the first line of text after the title, or after the front matter when the file has no title.
  fence = false;
  for (let index = titleLine >= 0 ? titleLine + 1 : start; index < lines.length && !lead; index++) {
    const line = lines[index]!.trim();
    if (/^(```|~~~)/.test(line)) { fence = !fence; continue; }
    if (fence || !line || line.startsWith("#") || line.startsWith("<!--") || /^[|:\-\s]+$/.test(line)) continue;
    const text = line.replace(/^(>\s*)+/, "").replace(/^([-*+]|\d+\.)\s+/, "").trim();
    if (text) lead = text.length > LEAD_MAX ? `${text.slice(0, LEAD_MAX - 1).trimEnd()}…` : text;
  }
  return { title, lead, sections };
}

// The day of a time in the local time of the server: YYYY-MM-DD.
const day = (time: Date) => `${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, "0")}-${String(time.getDate()).padStart(2, "0")}`;

// The files of the handbook with their summary. The files are read at the same time, at most LANES at a time, so a large
// handbook does not open too many files at once.
const LANES = 32;
export async function handbookFiles(folder: string, paths: string[], pending: Map<string, string[]>): Promise<HandbookFile[]> {
  const files: HandbookFile[] = new Array(paths.length);
  let next = 0;
  const lane = async () => {
    while (next < paths.length) {
      const index = next++;
      const path = paths[index]!;
      const file = resolve(folder, path);
      const [info, text] = await Promise.all([stat(file), readFile(file, "utf8")]);
      files[index] = { path, size: info.size, date: day(info.mtime), ...summary(text), pending: pending.get(path) ?? [] };
    }
  };
  await Promise.all(Array.from({ length: Math.min(LANES, paths.length) }, lane));
  return files;
}
