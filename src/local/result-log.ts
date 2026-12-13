import { messages } from "./messages.js";
import { when } from "./when.js";
import type { results } from "./recent.js";

export const label = messages(new URL("./result-log.md", import.meta.url));
type Result = ReturnType<typeof results>[number];
export function resultState(row: Result) {
  if (row.error) return label("stopped");
  if (row.undone) return label("undone");
  if (!row.written) return label("unchanged");
  const actions = new Set(row.items.map(item => item.action));
  if (actions.size > 1) return label("changed");
  if (actions.has("removed")) return label("only-removed");
  return label(actions.has("replaced") ? "updated" : "added");
}
export function undoHint(name: string, change: string) {
  return label("undo", { name, change });
}
export function receiptUndo(name: string, row: Result) {
  return row.change && row.written && !row.undone && !row.error ? undoHint(name, row.change) : undefined;
}
export function receiptLog(name: string, row: Result) {
  const header = [row.title, when(row.time), resultState(row)].join("\n");
  const entries = row.items.map(item => [
    item.file, item.action ? label(item.action, { sentence: item.sentence }) : item.sentence,
    item.quote ? label(item.origin?.startsWith("memory:") ? "memory" : "source", { quote: item.quote }) : label("unavailable"),
    label("reason", { reason: item.reason }),
  ].join("\n"));
  if (row.left.length) entries.push([label("left", { n: row.left.length }), ...row.left].join("\n"));
  if (row.error) entries.push(row.error);
  if (row.change && row.written) entries.push(label("compare", { name, id: row.id }));
  const undo = receiptUndo(name, row);
  if (undo) entries.push(undo);
  return [header, ...entries].join("\n\n");
}
