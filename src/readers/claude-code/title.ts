import type { AdapterInput } from "../../gateway/contracts/connection.js";

// The title of one Claude Code session (plans/session-title.md, D3 and D9). It reads the raw lines of the reader,
// because toSource excludes the title lines. Pure: it reads no file and calls no model. The guard of defineAdapter
// folds the whitespace and cuts the line.
// 1. The last custom-title line (/rename writes it). 2. The last ai-title line. A value stays as Claude Code wrote it.
// 3. The first real ask: the first user message that is not a wrapper and not a slash command.
// An empty or whitespace value does not count: the next rule applies.

// These tags go with their content: Claude Code and the IDE write them, not the agent user.
const WRAPPERS = ["local-command-caveat", "local-command-stdout", "local-command-stderr", "command-name", "command-message", "command-args",
  "system-reminder", "bash-input", "bash-stdout", "bash-stderr", "ide_opened_file", "ide_selection"];
const WRAPPED = new RegExp(`<(${WRAPPERS.join("|")})(?:\\s[^>]*)?>[\\s\\S]*?</\\1\\s*>`, "g");
// A wrapper tag with no closing tag, or a closing tag with no opening tag, goes too.
const WRAPPER_TAG = new RegExp(`</?(?:${WRAPPERS.join("|")})(?:\\s[^>]*)?/?>`, "g");
// Every other tag is unwrapped: the tag goes, its text stays. A <pasted_content> is the ask of the agent user.
const TAG = /<\/?[A-Za-z][\w:.-]*(?:\s[^>]*)?\/?>/g;

const object = (value: unknown) => (value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

// The text of a user message: a string content, or its text blocks joined with a newline. A tool result is not an ask.
function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap((block) => { const item = object(block); return item.type === "text" && typeof item.text === "string" ? [item.text] : []; }).join("\n");
}

const firstLine = (value: string) => value.split(/\r?\n/).find((line) => line.trim() !== "")?.trim() ?? "";

export function askLine(text: string): string {
  return firstLine(text.replace(WRAPPED, "").replace(WRAPPER_TAG, "").replace(TAG, ""));
}

export function titleOf(input: AdapterInput): string | null {
  let custom: string | null = null;
  let ai: string | null = null;
  let ask: string | null = null;
  for (const { value } of input.records) {
    const line = object(value);
    if (line.type === "custom-title") custom = text(line.customTitle) ?? custom;
    else if (line.type === "ai-title") ai = text(line.aiTitle) ?? ai;
    else if (!ask && line.type === "user" && line.isSidechain !== true) {
      const first = askLine(messageText(object(line.message).content));
      if (first && !first.startsWith("/")) ask = first;
    }
  }
  return custom ?? ai ?? ask;
}
