// Keep the passage boundaries of the frozen shortlist bench.
const BLOCK_LIMIT = 2400;

export function splitAgent(text: string): string[] {
  const blocks: string[] = [];
  let tableHeader = "", lead = "";
  const lines = text.split("\n");
  const push = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    let current = "";
    for (const line of trimmed.split("\n")) {
      if (current && current.length + line.length > BLOCK_LIMIT) { blocks.push(current); current = ""; }
      current += (current ? "\n" : "") + line;
    }
    if (current) blocks.push(current);
  };
  let paragraph: string[] = [];
  const flush = () => { if (paragraph.length) push(paragraph.join("\n")); paragraph = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (/^\s*(```|~~~)/.test(line)) {
      flush();
      const fence = line.trim().slice(0, 3), code = [line];
      while (++i < lines.length) { code.push(lines[i]!); if (lines[i]!.trim().startsWith(fence)) break; }
      push((lead ? lead + "\n" : "") + code.join("\n"));
      continue;
    }
    if (/^\s*\|/.test(line)) {
      flush();
      if (!tableHeader) { tableHeader = line; if (/^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1] ?? "")) i++; continue; }
      push(tableHeader + "\n" + line);
      continue;
    }
    tableHeader = "";
    if (/^#{1,6} |^\*\*[^*]+\*\*:?\s*$/.test(line.trim())) { flush(); continue; }
    if (/^\s*([-*+]|\d+[.)])\s/.test(line)) { flush(); paragraph = [line]; flush(); continue; }
    if (/^\s+\S/.test(line) && blocks.length && !paragraph.length) { blocks[blocks.length - 1] += "\n" + line; continue; }
    if (!line.trim()) { flush(); continue; }
    paragraph.push(line);
    lead = line.trim().endsWith(":") ? line.trim() : lead;
  }
  flush();
  return blocks;
}
