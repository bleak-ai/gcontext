// The Claude Code command tags in a source message (item 6): a command
// that the person ran in Claude Code, such as /effort, comes into the record as tags. The viewer folds them into one grey
// line, and a click shows them as they are. Display only: the capture input does not change.
const TAGS = ["local-command-caveat", "command-name", "command-message", "command-args", "local-command-stdout", "local-command-stderr"];
const TAG = new RegExp(`<(${TAGS.join("|")})>([\\s\\S]*?)</\\1>`, "g");

// The fold of one message text: the grey line, an optional path, command, or search shown in mono after it, the text as
// it is, and the text outside the tags. null: nothing to fold.
export type CommandFold = { line: string; detail?: string; raw: string; rest: string };

// The tool messages of an agent in a captured session: "[external_agent_tool_call: Read]" with a body line such as
// "file: <path>", "command: <command>", or "input: {json}", and "[external_agent_tool_result]" (or with ": error") with
// the output, each up to its closing marker. They fold the same way as the command tags. Only one call or one result at
// the start of the text folds: the text after its closing marker (or from the next marker on, when it has none) stays
// visible as the rest, so prose after a call is not hidden.
const CALL = { open: /^\[external_agent_tool_call: ([^\]\n]+)\]/, close: "[/external_agent_tool_call]" };
const RESULT = { open: /^\[external_agent_tool_result(: error)?[^\]\n]*\]/, close: "[/external_agent_tool_result]" };
const MARKER = /\[\/?external_agent_tool_(?:call|result)\b/;
const TOOL_WORDS: Record<string, string> = {
  Read: "The agent read a file:", Edit: "The agent changed a file:", MultiEdit: "The agent changed a file:", Write: "The agent wrote a file:",
  Bash: "The agent ran a command:", Grep: "The agent searched the files:", Glob: "The agent searched the files:",
  Agent: "The agent started a helper agent:", Task: "The agent started a helper agent:",
};
const lineCount = (n: number) => `${n} ${n === 1 ? "line" : "lines"}`;
const DETAIL = 200;

// The marker at the start of the text, its body, its raw text, and the text after it. null: no marker at the start.
function toolPart(text: string, kind: typeof CALL): { found: RegExpExecArray; body: string; raw: string; rest: string } | null {
  const trimmed = text.trim();
  const found = kind.open.exec(trimmed);
  if (!found) return null;
  const after = trimmed.slice(found[0].length);
  const close = after.indexOf(kind.close);
  const next = after.search(MARKER);
  const end = close >= 0 ? close : next >= 0 ? next : after.length;
  const stop = close >= 0 ? close + kind.close.length : end;
  return { found, body: after.slice(0, end).trim(), raw: (found[0] + after.slice(0, stop)).trim(), rest: after.slice(stop).trim() };
}

// The detail of a call: its first body line only, cut at DETAIL signs.
function toolDetail(body: string): string {
  const first = body.split("\n", 1)[0]!.trim();
  const named = /^(file|command|description|input): ?(.*)$/.exec(first);
  if (!named) return "";
  const value = named[2]!.trim();
  if (named[1] !== "input") return value.slice(0, DETAIL);
  try {
    const json = JSON.parse(value) as Record<string, unknown>;
    const pick = ["pattern", "file_path", "path", "description", "skill", "query", "url", "prompt"].map(key => json?.[key]).find(item => typeof item === "string" && item.trim());
    return typeof pick === "string" ? pick.trim().slice(0, DETAIL) : "";
  } catch { return value.slice(0, DETAIL); }
}

export function toolFold(text: string): CommandFold | null {
  const call = toolPart(text, CALL);
  if (call) {
    const name = call.found[1]!.trim();
    return { line: Object.hasOwn(TOOL_WORDS, name) ? TOOL_WORDS[name]! : `The agent used the tool ${name}:`, detail: toolDetail(call.body), raw: call.raw, rest: call.rest };
  }
  const result = toolPart(text, RESULT);
  if (!result) return null;
  const lines = result.body ? result.body.split("\n").length : 0;
  return { line: result.found[1] ? `The tool gave back an error (${lineCount(lines)})` : `What the tool gave back (${lineCount(lines)})`, raw: result.raw, rest: result.rest };
}

export function commandFold(text: string): CommandFold | null {
  const tool = toolFold(text);
  if (tool) return tool;
  const found = [...text.matchAll(TAG)];
  if (!found.length) return null;
  const value = (name: string) => found.find((match) => match[1] === name)?.[2]?.trim() ?? "";
  const raw = found.map((match) => match[0]).join("\n");
  const rest = text.replace(TAG, "").trim();
  const name = value("command-name"), args = value("command-args");
  const lines = raw.split("\n").length;
  const what = name ? `${name}${args ? ` ${args}` : ""}, a Claude Code command` : value("local-command-stdout") ? "The output of a Claude Code command" : "A Claude Code note";
  return { line: `${what} (${lines} ${lines === 1 ? "line" : "lines"})`, raw, rest };
}
