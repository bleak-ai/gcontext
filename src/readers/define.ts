import type { SourceAdapter } from "../gateway/contracts/connection.js";
import type { Adapter, Title } from "./contract.js";

// The longest title, in characters.
const TITLE_LIMIT = 140;

// The guard of every title: the whitespace folded to one space, trimmed, and cut to 140 characters.
// An empty line gives null. A concrete reader returns its line as it is.
function guardTitle(title: Title): Title {
  return (input) => {
    const line = title(input)?.replace(/\s+/g, " ").trim();
    return line ? Array.from(line).slice(0, TITLE_LIMIT).join("").trimEnd() : null;
  };
}

// title: the optional title of a session, for the viewer. load: optional native session loading.
export function defineAdapter(source: SourceAdapter, options: { guide: string; title?: Title; load?: Adapter["load"] }): Adapter {
  return {
    ...source,
    guide: options.guide,
    ...(options.title && { title: guardTitle(options.title) }),
    ...(options.load && { load: options.load }),
  };
}
