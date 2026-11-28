// Marks the custom properties that Tailwind generates as "@kind other" in the synced stylesheet,
// so the claude.ai/design pane does not list them as design tokens. It edits the sync copy only.
import { readFileSync, writeFileSync } from "node:fs";
const file = process.argv[2];
const css = readFileSync(file, "utf8").replace(/\/\* @kind other \*\//g, "");
const marked = css.replace(/(--(?:tw-[\w-]+|ease-[\w-]+|animate-[\w-]+|default-transition-[\w-]+)\s*:[^;{}]*;)/g, "$1 /* @kind other */");
writeFileSync(file, marked);
