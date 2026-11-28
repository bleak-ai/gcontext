import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { configRoot } from "./install.js";
import { plain, safe } from "./registry.js";
export type Passage = { structural?: boolean; id: string; start: number; end: number; text: string; heading: string };
export const memory = (project: string) =>
  plain(join(configRoot("claude"), "projects", project.replace(/[^a-zA-Z0-9]/g, "-"), "memory"));
export function memoryVerified(project: string) {
  const dir = dirname(memory(project));
  if (!existsSync(join(dir, "memory"))) return true;
  let match = false;
  for (const name of readdirSync(dir).filter((n) => n.endsWith(".jsonl"))) {
    const lines = readFileSync(safe(dir, name), "utf8").split("\n");
    for (const line of lines) {
      try {
        const cwd = JSON.parse(line).cwd;
        if (!cwd) continue;
        if (cwd !== project && !cwd.startsWith(project + "/")) return false;
        match = true;
      } catch {}
    }
  }
  return match;
}
export function splitPassages(id: string, text: string): Passage[] {
  let heading = "";
  const out: Passage[] = [];
  const lines = text.split(/\r?\n/);
  const frontEnd = lines[0] === "---" ? lines.findIndex((l, i) => i > 0 && l === "---") : -1;
  lines.forEach((line, i) => {
    const title = /^#{1,6}\s+(.+)/.exec(line);
    if (title) heading = title[1]!;
    const parts = line.trim().split(/(?<=[.!?])\s+(?=\S)/);
    for (const [n, value] of parts.entries()) {
      const text = value.trim();
      if (text) {
        out.push({
          id: id + "#L" + (i + 1) + "." + n,
          start: i + 1,
          end: i + 1,
          text,
          heading,
          structural: i <= frontEnd && (/^---$/.test(line) || /^(?:title|date|tags|author|slug|layout):/i.test(line)),
        });
      }
    }
  });
  return out;
}
