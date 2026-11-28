// The smaller Search view of the steps capture: from the view of the fact index (selectionView), only the file blocks
// that a recorded read, a Search match, or a name of the kept text points at, and the guides above them. Ported from
// smaller-search.ts of the private decisions bench.
//
// The ways it can fail, written before the code:
//  1. A kept fact loses its date or scope: the view keeps whole returned blocks. It never cuts inside a block.
//  2. It loads text that Search never returned: it only removes blocks of the view. It opens no file.
//  3. It removes everything: smallerSearch answers null, and the caller keeps the whole view with a note.
//  4. The same file twice: it throws, because a block could hide the other.
import { posix } from "node:path";

export type SmallerSearchInput = { text: string; reads: string[]; anchors: string[]; selected: { text: string }[] };

export function smallerSearch(input: SmallerSearchInput) {
  const blocks = [...input.text.matchAll(/<file path="([^"]+)">\n([\s\S]*?)\n<\/file>/g)].map((match) => ({ path: match[1]!, body: match[2]!, block: match[0] }));
  if (new Set(blocks.map((block) => block.path)).size !== blocks.length) throw new Error("Search repeats a file block.");
  const names = [...new Set(input.selected.flatMap((part) => part.text.match(/\b[A-Z][a-z]+(?:[ -][A-Z][a-z]+)+\b/g) ?? []).map((name) => name.toLowerCase()))];
  const factIds = new Set(input.anchors);
  const readPaths = new Set(input.reads);
  const reasons = new Map<string, string[]>();
  for (const block of blocks) {
    const why = [];
    if (readPaths.has(block.path)) why.push("recorded read");
    if ([...block.body.matchAll(/^(e\d+):/gm)].some((match) => factIds.has(match[1]!))) why.push("Search match");
    if (names.some((name) => block.body.toLowerCase().includes(name))) why.push("name in selected text");
    if (why.length) reasons.set(block.path, why);
  }
  const contentPaths = [...reasons.keys()];
  for (const block of blocks) {
    if (posix.basename(block.path) !== "index.md") continue;
    const folder = posix.dirname(block.path);
    if (folder === "." || contentPaths.some((path) => path.startsWith(folder + "/"))) reasons.set(block.path, [...reasons.get(block.path) ?? [], "ancestor guide"]);
  }
  const text = input.text.replace(/<file path="([^"]+)">\n[\s\S]*?\n<\/file>/g, (block, path: string) => (reasons.has(path) ? block : ""));
  if (!reasons.size || !text.trim()) return null;
  return { text, kept: [...reasons].map(([path, why]) => ({ path, reasons: why })), removed: blocks.filter((block) => !reasons.has(block.path)).map((block) => block.path) };
}
