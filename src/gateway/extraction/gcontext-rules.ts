import { readFileSync } from "node:fs";
import type { Line, Lines } from "../contracts/unit.js";

// The rules of gcontext: gcontext-rules.md next to this file, read one time when this module loads. They are the same for
// every handbook, and no rules.md can remove them.
// - Each item "- <id>: <text>" is a drop line with a built-in ID. Every extraction gets these lines first in ban, before
//   the drop lines of the handbook, so a discard can name them.
// - The other text is the sentences of gcontext. They fill the blank {{gcontext-rules}} of prompt.md.
// The parser refuses a line of rules.md with a built-in ID (state/rules-text.ts): no handbook repeats or changes them.
const ITEM = /^-\s+([a-z0-9]+(?:-[a-z0-9]+)*):\s*(.*)$/;
const TEXT = readFileSync(new URL("./gcontext-rules.md", import.meta.url), "utf8").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

export const GCONTEXT_LINES: readonly Line[] = TEXT.flatMap((line) => {
  const item = ITEM.exec(line);
  return item ? [{ id: item[1]!, text: item[2]!.trim() }] : [];
});
export const GCONTEXT_SENTENCES = TEXT.filter((line) => !ITEM.test(line)).join(" ");
export const GCONTEXT_IDS: ReadonlySet<string> = new Set(GCONTEXT_LINES.map((line) => line.id));

// The lines of one extraction: the keep lines of the handbook, and ban with the lines of gcontext first. Each call gets
// its own copies, so no caller changes the lines of gcontext.
export const extractionLines = (rules: Lines): Lines => ({ keep: rules.keep, ban: [...GCONTEXT_LINES.map((line) => ({ ...line })), ...rules.ban] });
