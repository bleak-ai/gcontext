// The full text of some files of the handbook copy, for the view of a proposal or for the answer to a "need".
import { existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";

// A path that stays inside the handbook.
function inside(handbook: string, path: string): string {
  const clean = normalize(path).replace(/^(\.\/)+/, "");
  if (clean.startsWith("..") || clean.startsWith("/")) throw new Error(`the path ${path} is outside the handbook`);
  return join(handbook, clean);
}

export const fullText = (handbook: string, paths: string[]) => paths
  .filter((path) => { try { return existsSync(inside(handbook, path)); } catch { return false; } })
  .map((path) => `<file path="${path}">\n${readFileSync(inside(handbook, path), "utf8").trim()}\n</file>`).join("\n\n");
