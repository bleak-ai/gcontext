// The answer of the read tool of the MCP door (mcp.ts), and its reverse for the read hook (native.ts). The first line
// names the file and its lines, then an empty line, then the text of the lines:
//   product/index.md: lines 1-38 of 38
//
//   # Product
// The hook of a read gets this answer back from Claude Code, so the read status shows exactly what the agent got.
// This module has no MCP code, so the load code of a local hook does not load the MCP SDK.

// The name of the MCP server of the door in the settings of the project, and the Claude Code name of its read tool.
export const DOOR_SERVER = "gcontext";
export const DOOR_READ_TOOL = `mcp__${DOOR_SERVER}__read`;
// The read tool of the door as Claude Code names it in the gcontext plugin:
// the plugin gcontext with its MCP server gcontext. A read hook takes both names.
export const PLUGIN_READ_TOOL = `mcp__plugin_${DOOR_SERVER}_${DOOR_SERVER}__read`;
export const DOOR_READ_TOOLS: readonly string[] = [DOOR_READ_TOOL, PLUGIN_READ_TOOL];

export const readAnswer = (path: string, startLine: number, endLine: number, totalLines: number, text: string) =>
  `${path}: lines ${startLine}-${endLine} of ${totalLines}\n\n${text}`;

export function parseReadAnswer(answer: string): { path: string; startLine: number; endLine: number; totalLines: number; text: string } | undefined {
  const match = /^(.+): lines (\d+)-(\d+) of (\d+)\n\n([\s\S]*)$/.exec(answer);
  if (!match) return undefined;
  const [startLine, endLine, totalLines] = [match[2], match[3], match[4]].map(Number) as [number, number, number];
  return { path: match[1]!, startLine, endLine, totalLines, text: match[5]! };
}

const object = (value: unknown): Record<string, unknown> | undefined => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

// The text of the answer of an MCP tool as a PostToolUse hook gives it: a string, a list of content blocks, or an object
// with a content list. An answer with isError gives undefined.
export function toolAnswerText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (object(value)?.isError === true) return undefined;
  const blocks = Array.isArray(value) ? value : object(value)?.content;
  if (!Array.isArray(blocks)) return undefined;
  const texts = blocks.flatMap((block) => object(block)?.type === "text" && typeof object(block)!.text === "string" ? [object(block)!.text as string] : []);
  return texts.length ? texts.join("\n") : undefined;
}
