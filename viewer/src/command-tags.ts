// The Claude Code command tags in a source message (item 6): a command
// that the person ran in Claude Code, such as /effort, comes into the record as tags. The viewer folds them into one grey
// line, and a click shows them as they are. Display only: the capture input does not change.
const TAGS = ["local-command-caveat", "command-name", "command-message", "command-args", "local-command-stdout", "local-command-stderr"];
const TAG = new RegExp(`<(${TAGS.join("|")})>([\\s\\S]*?)</\\1>`, "g");

// The fold of one message text: the grey line, the tags as they are, and the text outside the tags. null: no tag.
export type CommandFold = { line: string; raw: string; rest: string };
export function commandFold(text: string): CommandFold | null {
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
