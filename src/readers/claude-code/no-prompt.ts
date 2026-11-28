// A session with no prompt of the person: the person opened Claude Code and ran slash commands only. Its capture stops
// before any model call (Source.noPrompt). It reads the structure of the lines, and it is strict: what it does not know
// counts as a prompt or as work, so no real session stops.
// - Only these user lines are no prompt: a command row, local command output, a caveat, and an interrupt, with no other
//   text. Meta lines are no main messages, so they are not here.
// - A command row with words after the command ("/decide we use JSON") is a prompt, unless its local output follows
//   ("/model opus"): then Claude Code did it, and no model got the words.
// - Only these agent lines are no work: the synthetic lines of Claude Code ("No response requested.") with text only. A
//   text of the model is work: it can be the answer to a command, or to a prompt that an earlier capture took.
import type { RecordLine } from "../../gateway/contracts/connection.js";

const ROWS = /^(?:\s*<(command-name|command-message|command-args|local-command-stdout|local-command-stderr|local-command-caveat)>[\s\S]*?<\/\1>)+\s*$/;
const INTERRUPT = /^\s*\[Request interrupted by user(?: for tool use)?\]\s*$/;
const ARGS = /<command-args>\s*(?!\s|<\/command-args>)\S/;
const OUTPUT = /^\s*<local-command-std(?:out|err)>/;

const object = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
// The text of a message, or undefined when a block of it is no text.
function textOf(message: Record<string, unknown>): string | undefined {
  if (typeof message.content === "string") return message.content;
  if (!Array.isArray(message.content)) return undefined;
  const blocks = message.content.map(object);
  return blocks.every((block) => block.type === "text" && typeof block.text === "string") ? blocks.map((block) => block.text).join("\n") : undefined;
}

// lines: the main messages that no capture took yet, in record order.
export function noPrompt(lines: RecordLine[]): boolean {
  const messages = lines.map((line) => ({ type: object(line.value).type, message: object(object(line.value).message) }));
  return messages.every(({ type, message }, index) => {
    const text = textOf(message);
    if (text === undefined) return false;
    if (type === "assistant") return message.model === "<synthetic>";
    if (INTERRUPT.test(text)) return true;
    if (!ROWS.test(text)) return false;
    const next = messages[index + 1];
    return !ARGS.test(text) || OUTPUT.test(text) || next?.type === "user" && OUTPUT.test(textOf(next.message) ?? "");
  });
}
