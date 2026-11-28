import { useEffect, useMemo, useRef, useState } from "react";
import { FileText as PageIcon, Folder } from "lucide-react";
import { Button } from "../components/ui/button.tsx";
import { cn } from "../lib/utils.ts";
import { plural } from "../common.tsx";
import { label, longDate, PendingDot, size, titleOf, treeOf, type FileItem, type FolderItem } from "./shared.tsx";
import type { BuiltInDisplay, DisplayProps } from "./types.ts";

// The Columns display: one column for each folder level, as in the Finder. The last column shows the first line of the
// file that is picked.
function ColumnsDisplay({ files, openFile }: DisplayProps) {
  const root = useMemo(() => treeOf(files), [files]);
  const [picked, setPicked] = useState<string[]>([]);
  const strip = useRef<HTMLDivElement>(null);
  const columns: FolderItem[] = [root];
  let leaf: FileItem | null = null;
  for (const name of picked) {
    const next = columns[columns.length - 1]!.children.find((child) => child.name === name);
    if (!next) break;
    if (next.kind === "folder") columns.push(next); else { leaf = next; break; }
  }
  const file = leaf?.file ?? null;
  useEffect(() => { if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth; }, [picked]);
  return <div ref={strip} className="display-columns" data-display-columns>
    {columns.map((column, index) => <div key={column.path || "(top)"} className="display-column">
      {column.children.map((item) => <button key={item.path} type="button" title={item.path}
        className={cn("display-column-row", picked[index] === item.name && "display-column-picked")}
        {...(item.kind === "file" ? { "data-display-file": item.path } : {})}
        onClick={() => setPicked([...picked.slice(0, index), item.name])} onDoubleClick={() => item.kind === "file" && openFile(item.path)}>
        {item.kind === "folder" ? <Folder size={14} aria-hidden="true" /> : <PageIcon size={14} aria-hidden="true" />}
        <span className="min-w-0 flex-1 truncate">{label(item.name)}</span>
        <PendingDot count={item.kind === "file" ? item.file.pending.length : item.pending} folder={item.kind === "folder"} />
        {item.kind === "folder" && <span className="handbook-tree-count">{item.count}</span>}
      </button>)}
    </div>)}
    <div className="min-w-0 flex-[1_0_260px] px-[18px] py-4">
      {file ? <>
        <h3 className="mb-1 text-[15px] font-semibold">{titleOf(file)}</h3>
        <p className="my-1.5 text-muted-foreground">{file.lead || "No first line."}</p>
        <p className="mb-3 text-[12px] text-faint tabular-nums">{size(file.size)}, {plural(file.sections, "section", "sections")}, changed {longDate(file.date)}</p>
        <Button variant="outline" size="sm" onClick={() => openFile(file.path)}>Open the file</Button>
      </> : <p className="text-muted-foreground">Pick a file to see its first line.</p>}
    </div>
  </div>;
}

export const columns: BuiltInDisplay = {
  id: "columns", name: "Columns", short: "One column per level",
  about: "One column for each folder level, like the Finder. The last column shows the first line of the file.",
  preview: <svg viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">
    <g stroke="currentColor" opacity=".35"><path d="M40 6v52M80 6v52" /></g>
    <g fill="currentColor" opacity=".7"><rect x="8" y="12" width="26" height="4" rx="2" /><rect x="8" y="22" width="22" height="4" rx="2" /><rect x="46" y="12" width="28" height="4" rx="2" /><rect x="86" y="12" width="26" height="4" rx="2" /><rect x="86" y="22" width="18" height="4" rx="2" /></g>
    <rect x="44" y="20" width="32" height="8" rx="2" fill="var(--new)" opacity=".5" />
  </svg>,
  Component: ColumnsDisplay,
};
