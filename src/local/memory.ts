import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { memory, memoryVerified, splitPassages } from "./passages.js";
import { json, type Project, registration, safe, sha, walk } from "./registry.js";
import { SECRET } from "../gateway/proposal/secret.js";
import { embed } from "../gateway/facts/embeddings.js";
import type { Part } from "./events.js";
import { messages } from "./messages.js";
const say = messages(new URL("./messages.md", import.meta.url));
export const reportPath = "references/memory-review.md";
export type MemoryPlan = {
  next: Record<string, string[]>;
  parts: Part[];
  left: string[];
  reviews: { file: string; current: string; note: string; incoming: string }[];
};
export function memoryPlan(p: Project): MemoryPlan {
  const dir = registration(p.project), root = memory(p.project), book = join(p.project, "handbook");
  const old = existsSync(join(dir, "memory.json")) ? json<MemoryPlan["next"]>(join(dir, "memory.json")) : {};
  const result: MemoryPlan = { next: {}, parts: [], left: [], reviews: [] };
  if (!existsSync(root)) return result;
  if (!memoryVerified(p.project)) throw Error(say("verify-the-project-memory-location-before-capture"));
  const current = walk(book, (k) => k === "references" || k === "rules.md" || k.startsWith(".")).filter((k) =>
    k.endsWith(".md") && lstatSync(join(book, k)).isFile()
  ).flatMap((file) =>
    splitPassages(file, readFileSync(safe(book, file), "utf8")).filter((t) => !/^#|^[-*]?\s*\[/.test(t.text)).map(
      (t) => ({ file, text: t.text }),
    )
  );
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  for (const name of walk(root).filter((k) => k.endsWith(".md"))) {
    const text = readFileSync(safe(root, name), "utf8");
    if (SECRET.test(text)) continue;
    const all = splitPassages("memory:" + name, text), hashes = all.map((part) => sha(part.text));
    const lines = text.split(/\r?\n/),
      front = lines[0]?.trim() === "---" ? lines.findIndex((l, n) => n > 0 && l.trim() === "---") : -1;
    result.next[name] = hashes;
    for (const [n, part] of all.entries()) {
      if (
        (front >= 0 && part.start <= front + 1) || old[name]?.includes(hashes[n]!) ||
        /^#|^---$|^\[|^[-*]?\s*\[/.test(part.text)
      ) {
        continue;
      }
      const same = current.find((x) => norm(x.text) === norm(part.text));
      if (same) {
        result.left.push(say("already-in-memory", { id: part.id, file: same.file }));
        continue;
      }
      let related: typeof current[number] | undefined;
      if (current.length) {
        const scores = embed(
          current.map((c, i) => ({
            id: String(i),
            file: c.file,
            section: "",
            fact: c.text,
            span: c.text,
            status: "current",
            words: [],
          })),
          [part.text],
          true,
          join(dir, "memory-cache"),
        ).scores[0];
        if (!scores || scores.length !== current.length) {
          throw Error(say("incomplete-local-comparison-for", { id: part.id }));
        }
        const words = new Set(norm(part.text).split(" "));
        const ordered = current.map((c, i) => ({
          c,
          score: scores[i]!,
          overlap: norm(c.text).split(" ").filter((w) => words.has(w)).length /
            Math.max(words.size, norm(c.text).split(" ").length),
        })).sort((a, b) => Math.max(b.score, b.overlap) - Math.max(a.score, a.overlap));
        const best = ordered[0]!;
        const anchors = (s: string) =>
          s.match(
            /\b(?:\d+(?:\.\d+)?|no|not|never|always|only|before|after|increase|decrease|enable|disable|can|cannot|must|may)\b/gi,
          )?.join(" ").toLowerCase() ?? "";
        if (best.score >= 0.90 && best.overlap >= 0.75 && anchors(best.c.text) === anchors(part.text)) {
          result.left.push(part.id + " matches " + best.c.file);
          continue;
        }
        if (best.score >= 0.74 || best.overlap >= 0.55) related = best.c;
      }
      if (related) {
        result.reviews.push({ file: related.file, current: related.text, note: part.id, incoming: part.text });
        result.left.push(say("needs-your-decision", { reportPath, id: part.id }));
      } else result.parts.push({ text: part.text, origin: part.id, kind: "memory" });
    }
  }
  return result;
}
export function memoryUpdate(project: string, plan: MemoryPlan) {
  if (!plan.reviews.length) return undefined;
  const path = safe(join(project, "handbook"), reportPath),
    before = existsSync(path) ? readFileSync(path, "utf8") : null;
  const template = readFileSync(new URL("./memory-review.md", import.meta.url), "utf8");
  const clean = (v: string) => v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
  return {
    before,
    after: (before ?? "# Memory review\n\n## Needs your decision\n").trimEnd() + "\n\n" +
      plan.reviews.map((r) => template.replace(/{{(\w+)}}/g, (_, k: keyof typeof r) => clean(r[k]))).join("\n"),
  };
}
