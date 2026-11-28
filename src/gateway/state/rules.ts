import type { Lines } from "../contracts/unit.js";
import { GCONTEXT_IDS } from "../extraction/gcontext-rules.js";
import { readRules, rulesProblem, type Rules } from "./rules-text.js";

// parseRules(text): rules.md of a handbook, the second file that the user edits. A pure function: it reads no file.
// capture.ts and the preview of a session (readers/capture-selection.ts) call it before the extraction.
// The parser is readRules of state/rules-text.ts, with the IDs of the lines of gcontext (extraction/gcontext-rules.md):
// its comment says how it reads the file. The first note that stops a capture throws, with the problem and its fix: the
// old form of rules.md, a line of gcontext, a text of Writing that is not a list item, or an ID that is there twice. A
// skipped line does not throw.
export type { Rules } from "./rules-text.js";

export function parseRules(text: string): Rules {
  const { notes, ...rules } = readRules(text, GCONTEXT_IDS);
  const problem = rulesProblem(notes);
  if (problem) throw new Error(problem);
  return rules;
}

// The keep lines and the drop lines only, for the callers that need no more.
export function parseBrief(text: string): Lines {
  const { keep, ban } = parseRules(text);
  return { keep, ban };
}
