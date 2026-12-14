import { Fragment, useEffect, useMemo, useState } from "react";
import { FileText as PageIcon, Folder, FolderOpen } from "lucide-react";
import type { HandbookFile } from "../../server/contract.js";
import { cn } from "../lib/utils.ts";
import { PendingDot, size, treeOf, type TreeItem } from "./shared.tsx";

// A name in the outline as the Branches tree shows it: its own case, with no .md. The outline is the Handbook page on a
// phone, so the same files read the same at every width.
const plainName = (name: string) => name.replace(/\.md$/i, "");
import type { BuiltInDisplay, BuiltInProps } from "./types.ts";

// Search keeps full paths as identity. Equal filenames in different folders remain separate. A word matches the path or
// the title of a file.
export function matchFiles(files: HandbookFile[], filter: string): HandbookFile[] {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? files.filter((file) => words.every((word) => `${file.path} ${file.title}`.toLowerCase().includes(word))) : files;
}

// Controlled rows let the integrated proof retain each real listing state without a browser.
export function HandbookTree({ files, expanded, filter, focus, shown, onToggle, onOpen }: {
  files: HandbookFile[]; expanded: ReadonlyMap<string, boolean>; filter: string; focus: string | null; shown: string | null;
  onToggle: (path: string) => void; onOpen: (path: string) => void;
}) {
  const roots = useMemo(() => treeOf(matchFiles(files, filter)).children, [files, filter]);
  const filtering = !!filter.trim();
  const level = (items: TreeItem[], depth: number) => items.map((item) => {
    const pale = !filtering && !!focus && item.path !== focus && !item.path.startsWith(`${focus}/`) && !focus.startsWith(`${item.path}/`);
    if (item.kind === "file") return <button key={item.path} type="button" data-handbook-file={item.path} data-pending={item.file.pending.length || undefined} data-selected={shown === item.path || undefined}
      className={cn("handbook-tree-row", pale && "handbook-tree-pale", shown === item.path && "handbook-tree-selected")} title={`${item.path} (${size(item.file.size)})`} onClick={() => onOpen(item.path)}>
      <PageIcon size={15} aria-hidden="true" /><span className="handbook-tree-name">{plainName(item.name)}</span><PendingDot count={item.file.pending.length} />
    </button>;
    const open = filtering || (expanded.get(item.path) ?? depth === 0);
    return <Fragment key={item.path}>
      <button type="button" data-handbook-folder={item.path} className={cn("handbook-tree-row handbook-tree-folder", open && "handbook-tree-selected", pale && "handbook-tree-pale")} aria-expanded={open} title={item.path} onClick={() => onToggle(item.path)}>
        {open ? <FolderOpen size={15} aria-hidden="true" /> : <Folder size={15} aria-hidden="true" />}
        <span className="handbook-tree-name">{plainName(item.name)}</span>
        <span className="handbook-tree-preview" aria-hidden="true">{item.children.map((child) => plainName(child.name)).join(", ")}</span>
        <PendingDot count={item.pending} folder /><span className="handbook-tree-count" aria-label={`${item.count} files`}>{item.count}</span>
      </button>
      {open && <div className="handbook-tree-children" data-handbook-children={item.path}>{level(item.children, depth + 1)}</div>}
    </Fragment>;
  });
  return <nav className="handbook-tree" aria-label="Handbook files" data-handbook-tree>{level(roots, 0)}</nav>;
}

// The Tree display: the outline of before. A folder that opens takes the focus, and the other rows go pale. Back to all
// files, or Esc, closes every folder again. The file that is open has its folders open.
function TreeDisplay({ all, filter, clearFilter, shown, openFile }: BuiltInProps) {
  const [expanded, setExpanded] = useState<Map<string, boolean>>(new Map());
  const [focus, setFocus] = useState<string | null>(null);
  useEffect(() => {
    if (!shown) return;
    const parts = shown.split("/").slice(0, -1);
    setExpanded((now) => { const next = new Map(now); parts.forEach((_, index) => next.set(parts.slice(0, index + 1).join("/"), true)); return next; });
  }, [shown]);
  const reset = () => { setExpanded(new Map()); setFocus(null); };
  const toggle = (path: string) => {
    const filtering = !!filter.trim();
    const opening = filtering || !(expanded.get(path) ?? !path.includes("/"));
    setExpanded((now) => {
      const next = new Map(now); next.set(path, opening);
      if (filtering) { const parts = path.split("/"); parts.forEach((_, index) => next.set(parts.slice(0, index + 1).join("/"), true)); }
      return next;
    });
    clearFilter();
    if (opening) setFocus(path);
    else if (focus === path || focus?.startsWith(`${path}/`)) setFocus(path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : null);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || shown) return;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      if (event.key === "Escape" && focus) { event.preventDefault(); reset(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, focus]);
  return <>
    <HandbookTree files={all} expanded={expanded} filter={filter} focus={focus} shown={shown} onToggle={toggle} onOpen={openFile} />
    {focus && !filter.trim() && !shown && <div className="handbook-tree-back"><span>{focus.split("/").map(plainName).join(" / ")}</span><button type="button" onClick={reset}>Back to all files<kbd>esc</kbd></button></div>}
  </>;
}

export const tree: BuiltInDisplay = {
  id: "tree", name: "Tree", short: "Folders as an outline", about: "Folders and files as an outline. Open a folder to focus on it.",
  preview: <svg viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">
    <g fill="currentColor" opacity=".7"><rect x="14" y="10" width="44" height="5" rx="2" /><rect x="28" y="22" width="52" height="5" rx="2" /><rect x="28" y="34" width="38" height="5" rx="2" /><rect x="14" y="46" width="40" height="5" rx="2" /></g>
    <path d="M22 18v18" stroke="currentColor" opacity=".35" />
  </svg>,
  Component: TreeDisplay,
};
