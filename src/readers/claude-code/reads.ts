// The handbook files that a Claude Code session read (handbookReads of SourceAdapter): the path of each read call of a
// gcontext door (an MCP tool whose name ends with __read, input path), and the file_path of each Read call. The
// capture keeps only the paths that are in the handbook (extraction/capture.ts).
import type { AdapterInput } from "../../gateway/contracts/connection.js";

export function handbookReads(input: AdapterInput): string[] {
  const paths = new Set<string>();
  for (const line of input.records) {
    const content = (line.value as { message?: { content?: unknown } } | null)?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content as Array<{ type?: unknown; name?: unknown; input?: { path?: unknown; file_path?: unknown } }>) {
      if (block?.type !== "tool_use" || typeof block.name !== "string") continue;
      const path = block.name.endsWith("__read") ? block.input?.path : block.name === "Read" ? block.input?.file_path : undefined;
      if (typeof path === "string" && path.trim()) paths.add(path.trim());
    }
  }
  return [...paths];
}
