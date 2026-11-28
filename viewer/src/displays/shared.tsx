import type { HandbookFile } from "../../server/contract.js";

// The name of a file or a folder as a label: no .md, words, a capital first letter.
export const label = (name: string) => {
  const words = name.replace(/\.md$/i, "").replace(/-/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
export const size = (bytes: number) => bytes >= 1024 ? `${(bytes / 1024).toFixed(bytes >= 10 * 1024 ? 0 : 1)} KB` : `${bytes} B`;
export const titleOf = (file: HandbookFile) => file.title || label(file.path.split("/").pop() ?? file.path);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const noon = (date: string) => new Date(`${date}T12:00:00`);
// "Fri 13 Nov", with the year when it is not this year.
export const longDate = (date: string) => {
  const time = noon(date);
  if (Number.isNaN(time.getTime())) return date;
  return `${DAYS[time.getDay()]} ${time.getDate()} ${MONTHS[time.getMonth()]}${time.getFullYear() === new Date().getFullYear() ? "" : ` ${time.getFullYear()}`}`;
};
// The days from a date to today.
export const age = (date: string) => Math.max(0, Math.round((Date.now() - noon(date).getTime()) / 864e5));

// The files as a folder outline. Every intermediate folder is included, even when it has no files of its own.
export type FileItem = { kind: "file"; path: string; name: string; file: HandbookFile };
export type FolderItem = { kind: "folder"; path: string; name: string; children: TreeItem[]; count: number; pending: number };
export type TreeItem = FileItem | FolderItem;
export function treeOf(files: HandbookFile[]): FolderItem {
  const root: FolderItem = { kind: "folder", path: "", name: "", children: [], count: 0, pending: 0 };
  const folders = new Map<string, FolderItem>([["", root]]);
  for (const file of files) {
    const parts = file.path.split("/");
    let parent = root;
    for (let index = 0; index < parts.length - 1; index++) {
      const path = parts.slice(0, index + 1).join("/");
      let folder = folders.get(path);
      if (!folder) {
        folder = { kind: "folder", path, name: parts[index]!, children: [], count: 0, pending: 0 };
        folders.set(path, folder); parent.children.push(folder);
      }
      parent = folder;
    }
    parent.children.push({ kind: "file", path: file.path, name: parts[parts.length - 1]!, file });
  }
  const finish = (folder: FolderItem) => {
    folder.children.sort((a, b) => Number(a.kind === "folder") - Number(b.kind === "folder") || a.name.localeCompare(b.name, undefined, { numeric: true }));
    for (const item of folder.children) {
      if (item.kind === "folder") { finish(item); folder.count += item.count; folder.pending += item.pending; }
      else { folder.count++; if (item.file.pending.length) folder.pending++; }
    }
  };
  finish(root);
  return root;
}

// The mark of a proposal to review: the small dot of the tree.
export const PendingDot = ({ count, folder = false }: { count: number; folder?: boolean }) => {
  if (count <= 0) return null;
  const text = folder ? `${count} files with proposals to review` : `${count} proposals to review`;
  return <span className="handbook-tree-pending" role="img" aria-label={text} title={text} />;
};
