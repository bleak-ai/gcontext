// The parsed lines of rules.md of a handbook, for a text that shows them to a chat: the tool rules of a client
// (ClientTools, client-routes.ts) and the description of the tool report of the door (mcp.ts). No model call.
//   purpose  the value of the line Purpose:, else empty.
//   top      the text above the first section, without headings.
//   keep, drop, writing   the lines of each section. A line in the old form is left out.
// undefined: the handbook has no rules.md.
import { existsSync, readFileSync } from "node:fs";
import type { ClientRules } from "../agents/clients.js";
import { GCONTEXT_IDS } from "../extraction/gcontext-rules.js";
import { instancePaths } from "../state/paths.js";
import { readRules, rulesParts } from "../state/rules-text.js";

export function rulesLines(name: string): ClientRules | undefined {
  const file = instancePaths(name).rules;
  if (!existsSync(file)) return undefined;
  const rules = readRules(readFileSync(file, "utf8"), GCONTEXT_IDS);
  const parts = rulesParts(rules);
  const line = (item: { id: string; text: string }) => ({ id: item.id, text: item.text });
  return { purpose: parts.purpose, top: rules.purpose.split("\n").filter((row) => !/^#/.test(row.trim())).join("\n").trim(),
    keep: rules.keep.map(line), drop: rules.ban.map(line), writing: rules.writingLines };
}
