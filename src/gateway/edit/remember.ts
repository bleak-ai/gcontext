// gcontext remember: one line into one file of the handbook, because the person asked for it. No model call, no Accept.
// - The path has the limits of the write tools of the MCP door (changeTarget of server/mcp.ts): no "..", no absolute path,
//   no link on the way, no hidden or excluded path, and never the rules file. The real path decides, so another case of
//   letters on a Mac is the same file.
// - A file that is there must be a Markdown text. A new file goes into a folder that is there, and it starts with a title.
//   A new index.md is the guide of a folder: a person or the seed makes it.
// - Only the end of the file changes: a list item after a list item or a heading, and in an empty file, else a paragraph.
// - It holds the lock of the handbook while it writes, so no capture reads or writes in between. A capture that runs
//   makes it wait LOCK_WAIT, then it refuses. It keeps a change record (changes.ts), so gcontext undo takes it back.
// The fact index does not change here: the next capture reads the changed file by code, as after an edit of a person.
// It does not look for secrets: the person asked for this text.
import { lstatSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, sep } from "node:path";
import { changeTarget, text } from "../server/mcp.js";
import { closedPaths, readSetup } from "../state/handbook.js";
import { lockHeld, takeLock } from "../state/lock.js";
import { existingInstance } from "../state/paths.js";
import { recordChange, REMEMBER } from "./changes.js";

const LOCK_WAIT = 5000;
const ITEM = /^\s*([-*+])\s+\S/, HEADING = /^#{1,6}\s/;
const words = (line: string) => line.trim().replace(/^[-*+]\s+/, "").replace(/\s+/g, " ");
const title = (path: string) => { const name = basename(path).slice(0, -3).replace(/[-_]+/g, " ").trim(); return name.charAt(0).toUpperCase() + name.slice(1); };

// The text of the file after the line. Only its end changes.
export function withLine(before: string, line: string): string {
  const eol = before.includes("\r\n") ? "\r\n" : "\n";
  const last = before.split(/\r?\n/).findLast((item) => item.trim()) ?? "";
  const item = ITEM.exec(last)?.[1] ?? (!last || HEADING.test(last) ? "-" : undefined);
  const ended = !before || before.endsWith("\n") ? before : before + eol;
  const apart = !last || ITEM.test(last) || /\n\r?\n$/.test(ended) ? "" : eol;
  return `${ended}${apart}${item ? `${item} ` : ""}${line}${eol}`;
}

type Plan = { real: string; path: string; made: boolean; next: string };
// What the line changes, or the reason of a refusal.
function plan(name: string, file: string, line: string): Plan {
  const setup = readSetup(name), root = realpathSync.native(setup.handbook);
  if (/[\x00-\x1f\x7f]/.test(file)) throw new Error("The path is not valid.");
  const closed = closedPaths(setup);
  const target = (path: string) => {
    const found = changeTarget({ root, exclude: setup.exclude }, path, false, "gcontext");
    if ("refused" in found) throw new Error(found.refused);
    if (found.kind === "folder") throw new Error(`${found.path} is a folder. Give the path of a file.`);
    if (closed(found.path) === "rules") throw new Error(`${found.path} is the rules of the handbook. A person changes them.`);
    return found;
  };
  if (closed(file) === "rules") throw new Error(`${file.replace(/^(\.\/)+/, "")} is the rules of the handbook. A person changes them.`);
  const asked = target(file);
  if (!asked.path.endsWith(".md")) throw new Error(`${asked.path} is not a Markdown file. Give a path that ends with .md.`);
  const made = asked.kind === "none";
  if (made) {
    try { lstatSync(asked.real); throw new Error(`${asked.path} is not a file.`); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    if (basename(asked.path).toLowerCase() === "index.md") throw new Error(`${asked.path} is not there. An index.md is the guide of a folder: gcontext remember does not make one.`);
    if (!title(asked.path)) throw new Error("Give a file name with a word in it.");
  }
  // The path as it is on the disk, with its own checks.
  let folder: string;
  try { folder = realpathSync.native(dirname(asked.real)); } catch { throw new Error(`${dirname(asked.path)}/ is not a folder of the handbook ${name}. Pick a folder that is there.`); }
  const real = made ? join(folder, basename(asked.path)) : realpathSync.native(asked.real);
  const path = target(relative(root, real).split(sep).join("/")).path;
  const before = made ? `# ${title(path)}\n` : text(real);
  if (before === undefined) throw new Error(`${path} is not a text file of up to 2 MB.`);
  if (before.split(/\r?\n/).some((item) => words(item) === words(line))) throw new Error(`${path} has this line already.`);
  return { real, path, made, next: withLine(before, line) };
}

export async function remember(name: string, file: string, value: string): Promise<{ path: string; made: boolean }> {
  const paths = existingInstance(name);
  if (/[\x00-\x08\x0a-\x1f\x7f\x85\u2028\u2029]/.test(value.trim())) throw new Error("Give one line, with no line break.");
  // The list mark of the file comes before the line, so a mark in the line is not repeated.
  const line = value.trim().replace(/^[-*+](\s+|$)/, "").trim();
  if (!line) throw new Error("The line is empty.");
  plan(name, file, line);
  let lock: Awaited<ReturnType<typeof takeLock>>;
  try { lock = await takeLock(paths.lock, LOCK_WAIT); }
  catch (error) { if (lockHeld(paths.lock)) throw new Error("A capture or a build runs. Nothing is written. Run the same command again when it ends."); throw error; }
  try {
    // The file as it is now, after the wait.
    const { real, path, made, next } = plan(name, file, line);
    await recordChange(name, REMEMBER, { kind: made ? "new" : "changed", path }, () => {
      writeFileSync(`${real}.gcontext-write`, next, made ? {} : { mode: lstatSync(real).mode & 0o777 });
      renameSync(`${real}.gcontext-write`, real);
    });
    return { path, made };
  } finally { await lock.release(); }
}
