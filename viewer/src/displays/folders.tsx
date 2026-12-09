import { useMemo } from "react";
import { Button } from "../components/ui/button.tsx";
import { plural } from "../common.tsx";
import { label, longDate, PendingDot, titleOf, treeOf, type FolderItem, type TreeItem } from "./shared.tsx";
import type { BuiltInDisplay, BuiltInProps } from "./types.ts";

// The newest day of the files under an item.
const latest = (item: TreeItem): string => item.kind === "file" ? item.file.date : item.children.reduce((day, child) => { const next = latest(child); return next > day ? next : day; }, "");

// The Folders display: each top folder as a shelf with the first line of its index, and each folder in it as a card. The
// files next to the folders are cards too, so no file is left out. Reads like a table of contents.
function FoldersDisplay({ files, all, openFile }: BuiltInProps) {
  const root = useMemo(() => treeOf(files), [files]);
  const byPath = useMemo(() => new Map(all.map((file) => [file.path, file])), [all]);
  const indexLead = (folder: string) => byPath.get(folder ? `${folder}/index.md` : "index.md")?.lead ?? "";
  const top = files.find((file) => file.path === "index.md");
  const card = (item: TreeItem) => {
    if (item.kind === "file") return <button key={item.path} type="button" className="display-card" data-display-file={item.path} onClick={() => openFile(item.path)}>
      <h4>{titleOf(item.file)}<PendingDot count={item.file.pending.length} /></h4>
      <p>{item.file.lead || "No first line."}</p>
      <span className="display-card-meta">{item.path.split("/").pop()}, changed {longDate(item.file.date)}</span>
    </button>;
    const target = byPath.has(`${item.path}/index.md`) && files.some((file) => file.path === `${item.path}/index.md`) ? `${item.path}/index.md` : firstFile(item);
    return <button key={item.path} type="button" className="display-card" data-display-folder={item.path} onClick={() => target && openFile(target)}>
      <h4>{label(item.name)}<PendingDot count={item.pending} folder /></h4>
      <p>{indexLead(item.path) || "No index."}</p>
      <span className="display-card-meta">{plural(item.count, "file", "files")}, changed {longDate(latest(item))}</span>
    </button>;
  };
  const shelf = (title: string, about: string, items: TreeItem[], key: string, folders?: number) => !!items.length && <section key={key} className="mb-8">
    <h2 className="text-[15px] font-semibold">{title}{folders !== undefined && <span className="ml-2 text-[13px] font-normal text-faint">{plural(folders, "folder", "folders")}</span>}</h2>
    {about && <p className="mb-3 text-[13px] text-muted-foreground">{about}</p>}
    <div className={"grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2.5" + (about ? "" : " mt-3")}>{items.map(card)}</div>
  </section>;
  // The root index.md is the first card of the top of the handbook.
  const loose = root.children.filter((item) => item.kind === "file").sort((a, b) => Number(b.path === "index.md") - Number(a.path === "index.md"));
  return <div data-display-folders>
    {top && <p className="mb-6 max-w-[70ch] text-[13px] text-muted-foreground">{top.lead} <Button variant="outline" size="xs" className="ml-1.5" onClick={() => openFile("index.md")}>Open index</Button></p>}
    {root.children.filter((item): item is FolderItem => item.kind === "folder").map((folder) => {
      // The index of a shelf is its about line, and its first card.
      const guide = folder.children.filter((item) => item.kind === "file" && item.path === `${folder.path}/index.md`);
      const items = [...guide, ...folder.children.filter((item) => !guide.includes(item))];
      return shelf(label(folder.name), indexLead(folder.path), items, folder.path, folder.children.filter((item) => item.kind === "folder").length);
    })}
    {shelf("Top of the handbook", "", loose, "(top)")}
  </div>;
}

// The first file under a folder: what a card of a folder with no index opens.
function firstFile(folder: FolderItem): string | null {
  for (const item of folder.children) { if (item.kind === "file") return item.path; }
  for (const item of folder.children) { if (item.kind === "folder") { const found = firstFile(item); if (found) return found; } }
  return null;
}

export const folders: BuiltInDisplay = {
  id: "folders", name: "Folders", short: "A card for each folder",
  about: "Each folder as a card with the first line of its index. Reads like a table of contents.",
  preview: <svg viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">
    <g fill="none" stroke="currentColor" opacity=".55"><rect x="6" y="8" width="34" height="22" rx="3" /><rect x="43" y="8" width="34" height="22" rx="3" /><rect x="80" y="8" width="34" height="22" rx="3" /><rect x="6" y="34" width="34" height="22" rx="3" /><rect x="43" y="34" width="34" height="22" rx="3" /></g>
  </svg>,
  Component: FoldersDisplay,
};
