// The prompt texts of gcontext live in .md files next to the code that uses them (AGENTS.md, Rules). A blank in a prompt
// text is {{name}}, with a name of letters, digits, "-", and "_". The code fills each blank. The extraction prompt and
// the Preanalyse prompt get their text from the caller and fill it with fill(); every other prompt file uses promptFile().
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";

const BLANK = /\{\{([A-Za-z0-9_-]+)\}\}/g;

// The text with each blank replaced by its value, in one pass, so a value that holds {{...}} stays as it is (a file of
// the starter handbook does). A blank with no value throws, and so does a value with no blank. name: the prompt in the
// error.
export function fill(text: string, values: Record<string, string>, name = "the prompt"): string {
  const blanks = new Set([...text.matchAll(BLANK)].map((match) => match[1]!));
  const missing = [...blanks].filter((blank) => !Object.hasOwn(values, blank));
  if (missing.length) throw new Error(`${name}: no value for ${missing.map((blank) => `{{${blank}}}`).join(", ")}.`);
  const extra = Object.keys(values).filter((key) => !blanks.has(key));
  if (extra.length) throw new Error(`${name} has no blank ${extra.map((blank) => `{{${blank}}}`).join(", ")}.`);
  return text.replace(BLANK, (_, blank: string) => values[blank]!);
}

// One prompt file, read one time, when the module that names it loads. The one line end at the end of the file is not
// part of the text, so a prompt file ends with a line end as usual. The function that it returns fills the blanks.
export function promptFile(url: URL): (values?: Record<string, string>) => string {
  const text = readFileSync(url, "utf8").replace(/\n$/, "");
  const name = basename(fileURLToPath(url));
  return (values = {}) => fill(text, values, name);
}
