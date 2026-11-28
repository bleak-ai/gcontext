import { readFileSync } from "node:fs";
import { fill } from "../gateway/prompt.js";

// Keep the adjacent Markdown available to the installer and the packed CLI alike.
export function messages(url: URL) {
  let entries: Map<string, string> | undefined;
  return (key: string, values: Record<string, unknown> = {}) => {
    if (!entries) {
      entries = new Map();
      const text = readFileSync(url, "utf8");
      for (const match of text.matchAll(/^## ([\w-]+)\n\n?([\s\S]*?)(?=\n\n?## [\w-]+\n|\n?(?![\s\S]))/gm)) {
        entries.set(match[1]!, match[2]!);
      }
    }
    const template = entries.get(key);
    if (template === undefined) throw Error("Missing message " + key + " in " + url.pathname);
    return fill(
      template,
      Object.fromEntries(Object.entries(values).map(([name, value]) => [name, String(value)])),
      key,
    );
  };
}

export const shared = messages(new URL("./messages.md", import.meta.url));
export class DisplayError extends Error {}
export function marked(body: string) {
  // A filename or a quoted capture can contain a newline that looks like a delimiter.
  const text = body.replace(/^(--- show this to the person, word for word ---|--- end ---)$/gm, "    $1");
  return shared("display-block", { text });
}

export class Fault extends Error {
  constructor(readonly code: string, readonly fields: Record<string, string> = {}, readonly host?: string) {
    super(code);
  }
}
