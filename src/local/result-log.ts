import { messages } from "./messages.js";
import { when } from "./when.js";
import type { results } from "./recent.js";

export const label = messages(new URL("./result-log.md", import.meta.url));
type Result = ReturnType<typeof results>[number];
export function resultState(row: Result) {
  return label(row.error ? "stopped" : row.undone ? "undone" : row.written ? "added" : "unchanged");
}
export function receiptLog(row: Result) {
  const header = [row.title, when(row.time), resultState(row)].join("\n");
  const entries = row.items.map(item => [
    item.file, item.action ? label(item.action, { sentence: item.sentence }) : item.sentence,
    item.quote ? label(item.origin?.startsWith("memory:") ? "memory" : "source", { quote: item.quote }) : label("unavailable"),
    label("reason", { reason: item.reason }),
  ].join("\n"));
  if (row.left.length) entries.push([label("left", { n: row.left.length }), ...row.left].join("\n"));
  if (row.error) entries.push(row.error);
  return [header, ...entries].join("\n\n");
}
