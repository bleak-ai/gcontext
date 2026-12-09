import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { FolderVisual, FolderVisuals, HandbookFile } from "../../server/contract.js";
import { VISUAL_DEPTH, captionOf } from "../../server/visual-catalogue.js";
import { cn } from "../lib/utils.ts";
import { shortName } from "../page-kit.tsx";
import { workspace } from "../workspace.tsx";
import { PALETTES, bigVisual, hasAddition, hasBase, ownPart, type Composed } from "./visual-parts.ts";
import { PendingDot, size } from "./shared.tsx";
import type { BuiltInDisplay, BuiltInProps } from "./types.ts";

// The Branches display: the whole handbook as a tree from left to
// right. Each folder is a box, each file is its own leaf branch after the subfolders of its folder. The guide of a
// folder (index.md, else README.md) is its first file row, marked "guide". One click on a folder opens it and puts its branch in the light (an open folder that is not in the light comes into the light and stays open),
// or closes it. The settings row above the tree sets the files, the levels, the names, and the order.
// The folder visuals: each folder of the first three levels shows
// its own part in place of the folder sign, once a person made it with Generate in the side panel. The side panel shows
// the folder in the light, while Visuals is on.

type Folder = { name: string; path: string; depth: number; parent: Folder | null; folders: Folder[]; files: HandbookFile[]; title: string; size: number; date: string; pending: number; count: number };
// One box or one file of the tree as it is drawn: kids are the folders and files it shows. hidden: "+N files".
// more: the "+N more files" row of a long file list, with the folder it opens.
type Node = { key: string; depth: number; kids: Node[]; folder?: Folder; file?: HandbookFile; more?: Folder; hidden: number };
type Settings = { files: "show" | "hide"; level: number | "all"; names: "file" | "title"; sizes: "show" | "hide"; sort: "size" | "date" | "name"; visuals: "show" | "hide" };

const DEFAULTS: Settings = { files: "show", level: "all", names: "file", sizes: "hide", sort: "size", visuals: "show" };
// The size of a folder visual in the tree: about VISUAL_PX, from 0.8 to 1.2 times by the count of the files under it.
const VISUAL_PX = 40;
const SLOTS = ["base", "a1", "a2"] as const;
// A list of more than FOLD files shows SHOWN files and a "+N more files" row, until a click on that row.
const FOLD = 6, SHOWN = 5;
const STORE = "gcontext.branches";
const HUES = ["var(--map-1)", "var(--map-2)", "var(--map-3)", "var(--map-4)"];
const human = (name: string) => name.replace(/^\d{4}-\d{2}-\d{2}-/, "").replace(/[-_]/g, " ").replace(/\.md$/i, "");
const isIndex = (file: HandbookFile) => /^(index|README)\.md$/.test(file.path.split("/").pop() ?? "");
const segs = (file: HandbookFile) => file.path.split("/").length;
const dirOf = (path: string) => path.split("/").slice(0, -1).join("/");
const under = (folder: Folder, path: string) => folder.path === "" || path.startsWith(`${folder.path}/`);
const ownFiles = (folder: Folder) => folder.files.filter((file) => !isIndex(file));
const reduced = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function readSettings(): Settings {
  try { const saved = JSON.parse(window.localStorage.getItem(STORE) ?? "{}") as Partial<Settings>; return { ...DEFAULTS, ...saved }; }
  catch { return DEFAULTS; }
}

// The folders of the files, with the size, the newest day, the files with proposals, and the count of the files under each.
function build(files: HandbookFile[], name: string) {
  const root: Folder = { name, path: "", depth: 0, parent: null, folders: [], files: [], title: name, size: 0, date: "", pending: 0, count: 0 };
  const byPath = new Map<string, Folder>([["", root]]);
  for (const file of files) {
    let folder = root;
    for (const part of file.path.split("/").slice(0, -1)) {
      const path = folder.path ? `${folder.path}/${part}` : part;
      let next = byPath.get(path);
      if (!next) { next = { name: part, path, depth: folder.depth + 1, parent: folder, folders: [], files: [], title: "", size: 0, date: "", pending: 0, count: 0 }; byPath.set(path, next); folder.folders.push(next); }
      folder = next;
    }
    folder.files.push(file);
  }
  const finish = (folder: Folder) => {
    folder.folders.forEach(finish);
    const index = folder.files.find(isIndex);
    if (folder.depth) folder.title = index?.title || human(folder.name);
    folder.size = folder.files.reduce((sum, file) => sum + file.size, 0) + folder.folders.reduce((sum, kid) => sum + kid.size, 0);
    // The day of the newest change under the folder.
    folder.date = [...folder.files.map((file) => file.date), ...folder.folders.map((kid) => kid.date)].sort().pop() ?? "";
    folder.pending = folder.files.filter((file) => file.pending.length).length + folder.folders.reduce((sum, kid) => sum + kid.pending, 0);
    folder.count = ownFiles(folder).length + folder.folders.reduce((sum, kid) => sum + kid.count, 0);
  };
  finish(root);
  return { root, byPath };
}

const FileSign = () => <svg width="9" height="11" viewBox="0 0 9 11" aria-hidden="true"><path d="M1.5.5h4l2.5 2.5v6.5a1 1 0 0 1-1 1h-5.5a1 1 0 0 1-1-1V1.5a1 1 0 0 1 1-1z" fill="none" stroke="var(--faint)" /><path d="M5.5.5V3H8" fill="none" stroke="var(--faint)" /></svg>;
const FolderSign = ({ color, width }: { color: string; width: number }) => <svg width={width} height={(width * 0.85).toFixed(1)} viewBox="0 0 13 11" aria-hidden="true">
  <path d="M1 2.2C1 1.5 1.5 1 2.2 1h2.6l1.3 1.4h4.7c.7 0 1.2.5 1.2 1.2v5.2c0 .7-.5 1.2-1.2 1.2H2.2C1.5 10 1 9.5 1 8.8z" fill={color} />
</svg>;

// The guide of a folder: its index.md, else its README.md. index.md and README.md are no rows, so the folder box has a
// button that opens its guide (the viewer review, bug "A folder node in Branches cannot open its index.md").
const guideOf = (folder: { files: HandbookFile[] }) => folder.files.find((file) => /(^|\/)index\.md$/i.test(file.path)) ?? folder.files.find((file) => /(^|\/)README\.md$/i.test(file.path));

// The copy button of a folder or a file: it copies "<handbook>: <path>", with a "/" after a folder, so a connected agent
// reads it with one list or read call. It shows on hover.
function CopyRef({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = (event: MouseEvent) => {
    event.stopPropagation();
    const ok = () => { setDone(true); window.setTimeout(() => setDone(false), 1200); };
    navigator.clipboard?.writeText(text).then(ok, () => undefined);
  };
  return <button type="button" className={cn("display-branches-copy", done && "display-branches-copied")} data-branches-copy={text} title="Copy a reference for the agent" aria-label="Copy a reference for the agent" onClick={copy}>
    {done ? "Copied" : <svg width="11" height="11" viewBox="0 0 11 11" aria-hidden="true"><rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2" fill="none" stroke="currentColor" /><path d="M7.5 2.2V1.7a1 1 0 0 0-1-1H1.7a1 1 0 0 0-1 1v4.8a1 1 0 0 0 1 1h.5" fill="none" stroke="currentColor" /></svg>}
  </button>;
}

// One row of segmented buttons of the settings row.
function Segments<T extends string | number>({ name, value, options, onPick }: { name: string; value: T; options: Array<[T, string]>; onPick: (value: T) => void }) {
  return <div className="display-branches-group" data-branches-setting={name}>
    <span>{name}</span>
    <div className="display-branches-seg">{options.map(([option, text]) => <button key={String(option)} type="button" aria-pressed={option === value} onClick={() => onPick(option)}>{text}</button>)}</div>
  </div>;
}

// The side panel of a folder: its large composed visual, its full caption, its subfolders, and Generate. missing: the
// folder above that has no visual yet, so Generate waits for it. kids: each subfolder with its own part as SVG text.
type PanelProps = {
  folder: Folder; label: string; crumbs: string[]; composed: Composed | null; own: FolderVisual | null; picture: string; missing: string | null;
  kids: Array<{ folder: Folder; label: string; part: string }>; busy: boolean; problem: string | null;
  onGenerate(): void; onClose(): void; onPick(folder: Folder): void;
};
function VisualPanel({ folder, label, crumbs, composed, own, picture, missing, kids, busy, problem, onGenerate, onClose, onPick }: PanelProps) {
  const deep = folder.depth > VISUAL_DEPTH;
  const options = own?.options.map((option) => `${option.id} ${option.p.toFixed(2)}`).join(", ");
  return <aside className="display-branches-side" data-branches-side={folder.path} aria-label={`The visual of ${label}`}>
    <button type="button" className="display-branches-close" onClick={onClose} aria-label="Close the panel">×</button>
    {composed ? <div className="display-branches-big" data-branches-big dangerouslySetInnerHTML={{ __html: picture }} /> : <div className="display-branches-empty">No visual yet</div>}
    {crumbs.length > 0 && <div className="display-branches-side-crumb">{crumbs.join(" / ")} /</div>}
    <h3 className="display-branches-side-name">{label}</h3>
    {composed && <div className="display-branches-side-caption" data-branches-side-caption>{captionOf(composed)}</div>}
    <div className="display-branches-side-facts">{folder.count} {folder.count === 1 ? "file" : "files"}{folder.folders.length ? `, ${folder.folders.length} ${folder.folders.length === 1 ? "folder" : "folders"}` : ""}</div>
    {kids.length > 0 && <div className="display-branches-kids">{kids.map((kid) => <button key={kid.folder.path} type="button" className="display-branches-kid" onClick={() => onPick(kid.folder)}>
      <span className="display-branches-kid-sign">{kid.part ? <span dangerouslySetInnerHTML={{ __html: kid.part }} /> : <FolderSign color="var(--faint)" width={14} />}</span>
      <span>{kid.label}</span><span className="display-branches-size">{kid.folder.count}</span>
    </button>)}</div>}
    <div className="display-branches-actions">
      {deep ? <span className="display-branches-hint">A folder deeper than level {VISUAL_DEPTH} takes the visual of its parent.</span>
        : missing ? <><button type="button" className="display-branches-generate" disabled>Generate visual representation</button><span className="display-branches-hint" data-branches-wait>Generate the visual of {missing} first. A subfolder builds on the visual of its parent.</span></>
        : <><button type="button" className={cn("display-branches-generate", !own && "display-branches-primary")} disabled={busy} onClick={onGenerate} data-branches-generate={folder.path}>
            {busy ? "Reading the folder" : own ? "Generate again" : "Generate visual representation"}</button>
          <span className="display-branches-hint">{own ? `Made ${own.time.slice(0, 10)}. Jev: ${options}.${own.note ? ` ${own.note}` : ""}` : "gcontext reads titles, headings, and opening lines in this folder and its subfolders to pick a picture."}</span></>}
      {problem && <p role="alert" className="display-branches-error">{problem}</p>}
    </div>
  </aside>;
}

// The mark of what the newest change made or changed (the first screen).
const Mark = ({ word }: { word?: "new" | "changed" | "guide" }) => word ? <span className="display-branches-mark" data-branches-mark={word}>{word}</span> : null;

// The items in the order that is known, and the new ones after them.
export function keepOrder<T>(known: string[], items: T[], id: (item: T) => string): { items: T[]; known: string[] } {
  const at = new Map(known.map((item, index) => [item, index]));
  const sorted = [...items].sort((a, b) => (at.get(id(a)) ?? known.length) - (at.get(id(b)) ?? known.length));
  return { items: sorted, known: [...known, ...sorted.map(id).filter((item) => !at.has(item))] };
}

function BranchesDisplay({ files, all, filter, clearFilter, shown, openFile, name, marks, calm = false }: BuiltInProps) {
  // The order of the folders and files of the first look, by list: in a calm map a file that grows does not move.
  const order = useRef(new Map<string, string[]>());
  const steady = <T,>(list: string, items: T[], id: (item: T) => string): T[] => {
    if (!calm) return items;
    const next = keepOrder(order.current.get(list) ?? [], items, id);
    order.current.set(list, next.known);
    return next.items;
  };
  const [settingsOpen, setSettingsOpen] = useState(false);
  // The settings of the last visit, from the storage of the browser. Without it: the defaults.
  const [settings, setSettings] = useState<Settings>(readSettings);
  // open, closed: the folders opened or closed by a click. spot: the folder whose branch is in the light.
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [spot, setSpot] = useState<string | null>(null);
  // more: the folders whose long file list was opened with its "+N more files" row.
  const [more, setMore] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<{ path: string; file?: string } | null>(null);
  const filtering = !!filter.trim();
  // name is the handbook for the requests and for a copied reference. The tree shows the short name: the long name of
  // a handbook of the local version (local-<folder>-<12 hex>) is an ID, and no page shows it as a name.
  const rootName = name || "Handbook", shownName = shortName(rootName);
  const deepest = useMemo(() => Math.max(1, ...all.map(segs)), [all]);
  const level = settings.level === "all" ? Infinity : settings.level >= deepest ? Infinity : settings.level;
  const tops = useMemo(() => steady("tops", [...new Set(all.filter((file) => file.path.includes("/")).map((file) => file.path.split("/")[0]!))].sort(), (top) => top), [all]);
  const hueOf = (path: string) => HUES[Math.max(0, tops.indexOf(path.split("/")[0]!)) % HUES.length]!;
  const { root, byPath } = useMemo(() => build(files, shownName), [files, shownName]);

  // The saved folder visuals of the handbook (viewer/server/visuals.ts). A read only: opening the handbook makes no call.
  const [visuals, setVisuals] = useState<Record<string, FolderVisual>>({});
  const [visualsError, setVisualsError] = useState<string | null>(null);
  useEffect(() => {
    if (!name) return;
    let live = true;
    workspace<FolderVisuals>("folder-visuals", { instance: name }).then((reply) => { if (live) { setVisuals(reply.visuals); setVisualsError(null); } },
      (failure: unknown) => { if (live) setVisualsError(failure instanceof Error ? failure.message : String(failure)); });
    return () => { live = false; };
  }, [name]);
  const showVisuals = settings.visuals === "show";
  // The colour family of a branch: the one of its top folder, in the order of the branch hues.
  const paletteOf = (path: string) => PALETTES[Math.max(0, tops.indexOf(path.split("/")[0]!)) % PALETTES.length]!;
  const maxCount = useMemo(() => Math.max(1, ...[...byPath.values()].filter((folder) => folder.depth > 0).map((folder) => folder.count)), [byPath]);
  const visualPx = (folder: Folder) => Math.round(VISUAL_PX * (0.8 + 0.4 * Math.sqrt(folder.count) / Math.sqrt(maxCount)));
  // The saved own part of a folder of the first three levels, when the viewer can draw it.
  const ownOf = (folder: Folder): FolderVisual | null => {
    const saved = folder.depth >= 1 && folder.depth <= VISUAL_DEPTH ? visuals[folder.path] : undefined;
    return saved && saved.slot === SLOTS[folder.depth - 1] ? saved : null;
  };
  // The composed visual of a folder: the base of its top folder and the additions of the folders on its path. A folder
  // deeper than the third level takes the visual of its parent. null: the folder, or a folder above it, has none yet.
  const composedOf = (folder: Folder): Composed | null => {
    const chain: Folder[] = [];
    for (let step: Folder | null = folder; step && step.depth > 0; step = step.parent) chain.unshift(step);
    const top = chain[0] && ownOf(chain[0]);
    if (!top || !hasBase(top.part)) return null;
    const composed: Composed = { base: top.part };
    for (const [index, key] of [[1, "a1"], [2, "a2"]] as const) {
      if (!chain[index]) break;
      const own = ownOf(chain[index]!);
      if (!own) return null;
      if (own.part !== "none" && hasAddition(own.part)) composed[key] = own.part;
    }
    return composed;
  };
  // The side panel of the folder in the light. hidden: closed with its button, until another folder comes in the light.
  // busy: the folder whose visual is in the making. problem: the error of the last Generate.
  const [panelHidden, setPanelHidden] = useState(false);
  // Names, Sizes, and Sort show only after More.
  const [moreSettings, setMoreSettings] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ path: string; text: string } | null>(null);
  useEffect(() => { setPanelHidden(false); }, [spot]);
  const chosen = spot ? byPath.get(spot) : undefined;
  const panelOpen = !calm && showVisuals && !!name && !!chosen && chosen.depth > 0 && !panelHidden;
  const generate = async (folder: Folder) => {
    if (!name || busy) return;
    setBusy(folder.path); setProblem(null);
    try { const reply = await workspace<FolderVisuals>("folder-visual-generate", { instance: name, path: folder.path }); setVisuals(reply.visuals); }
    catch (failure) { setProblem({ path: folder.path, text: failure instanceof Error ? failure.message : String(failure) }); }
    finally { setBusy(null); }
  };
  // Generate all: one Generate for each folder of the first three levels with no saved visual, top folders first, so each
  // subfolder finds the visual of its parent. A person starts it and confirms the number of Jev calls. Stop ends it after
  // the call in progress. A folder whose parent got no visual is skipped.
  const missingAll = useMemo(() => [...byPath.values()].filter((folder) => folder.depth >= 1 && folder.depth <= VISUAL_DEPTH && folder.files.length + folder.folders.length > 0 && !visuals[folder.path])
    .sort((a, b) => a.depth - b.depth || a.path.localeCompare(b.path)), [byPath, visuals]);
  const [confirmAll, setConfirmAll] = useState(false);
  const [run, setRun] = useState<{ done: number; total: number; failed: string[]; running: boolean } | null>(null);
  const stopAll = useRef(false);
  const generateAll = async () => {
    if (!name || busy) return;
    const list = missingAll;
    const made = new Set(Object.keys(visuals));
    const failed: string[] = [];
    stopAll.current = false; setConfirmAll(false); setProblem(null);
    setRun({ done: 0, total: list.length, failed, running: true });
    for (const [index, folder] of list.entries()) {
      if (stopAll.current) break;
      if (folder.parent && folder.parent.depth > 0 && !made.has(folder.parent.path)) failed.push(folder.path);
      else {
        setBusy(folder.path);
        try { const reply = await workspace<FolderVisuals>("folder-visual-generate", { instance: name, path: folder.path }); setVisuals(reply.visuals); made.add(folder.path); }
        catch { failed.push(folder.path); }
      }
      setRun({ done: index + 1, total: list.length, failed: [...failed], running: true });
    }
    setBusy(null);
    setRun((last) => last && { ...last, failed: [...failed], running: false });
  };
  // The own part of a folder in the tree, as SVG text, or "" for the plain folder sign.
  const partOf = (folder: Folder, width: number) => {
    const own = showVisuals ? ownOf(folder) : null;
    return own && composedOf(folder) ? ownPart(own.slot, own.part, paletteOf(folder.path), width) : "";
  };

  const change = (next: Partial<Settings>) => {
    const value = { ...settings, ...next };
    setSettings(value);
    try { window.localStorage.setItem(STORE, JSON.stringify(value)); } catch { /* The settings stay for this page only. */ }
    // A new level or Files setting starts from a clean tree: the folders opened or closed by hand go back to it.
    if ("level" in next || "files" in next) { setOpen(new Set()); setClosed(new Set()); setMore(new Set()); setSpot(null); }
  };

  const nameOf = (folder: Folder) => folder.depth === 0 ? shownName : settings.names === "title" ? folder.title : human(folder.name);
  const fileLabel = (file: HandbookFile) => settings.names === "title" && file.title ? file.title : human(file.path.split("/").pop() ?? file.path);

  // What each folder shows. A closed folder: nothing. A folder opened by hand, or any folder while Find a file filters:
  // all of it. Else the folders and files down to the level.
  const tree = useMemo(() => {
    const sortBy = <T extends { size: number; date: string },>(list: T[], text: (item: T) => string) => {
      if (settings.sort === "size") return list.slice().sort((a, b) => b.size - a.size);
      if (settings.sort === "date") return list.slice().sort((a, b) => b.date.localeCompare(a.date) || b.size - a.size);
      return list.slice().sort((a, b) => text(a).localeCompare(text(b), undefined, { numeric: true }));
    };
    const make = (folder: Folder): Node => {
      const shut = closed.has(folder.path) && folder.depth > 0;
      const forced = filtering || open.has(folder.path);
      const list = `${settings.sort} ${settings.names} ${folder.path}`;
      const kids = shut ? [] : steady(`d ${list}`, sortBy(folder.folders.filter((kid) => forced || kid.depth <= level), nameOf), (kid) => kid.path).map(make);
      const leaves = shut || (settings.files === "hide" && !forced) ? [] : steady(`f ${list}`, sortBy(ownFiles(folder).filter((file) => forced || segs(file) <= level), fileLabel), (file) => file.path);
      // The guide of the folder comes first, and a long list never folds it away.
      const guide = guideOf(folder);
      if (guide && !shut && (settings.files === "show" || forced) && (forced || segs(guide) <= level)) kids.push({ key: `f:${guide.path}`, depth: folder.depth + 1, kids: [], file: guide, hidden: 0 });
      const folded = leaves.length > FOLD && !more.has(folder.path) && !filtering;
      // A marked file shows also in a folded list.
      const visible = folded ? leaves.filter((file, index) => index < SHOWN || marks?.[file.path]) : leaves;
      for (const file of visible) kids.push({ key: `f:${file.path}`, depth: folder.depth + 1, kids: [], file, hidden: 0 });
      if (visible.length < leaves.length) kids.push({ key: `m:${folder.path}`, depth: folder.depth + 1, kids: [], more: folder, hidden: leaves.length - visible.length });
      // A folder that shows nothing under it says how many files it holds.
      return { key: `d:${folder.path}`, depth: folder.depth, kids, folder, hidden: kids.length || !folder.depth ? 0 : folder.count };
    };
    const top = make(root);
    const flat: Node[] = [];
    const walk = (node: Node) => { flat.push(node); node.kids.forEach(walk); };
    walk(top);
    return { top, flat };
  }, [root, settings, level, open, closed, more, filtering, marks]);

  // The branch in the light: the spotlit folder, its parents, and everything under it.
  const lit = useMemo(() => {
    const folder = spot !== null ? byPath.get(spot) : undefined;
    if (!folder) return null;
    const keys = new Set<string>();
    for (let step: Folder | null = folder; step; step = step.parent) keys.add(`d:${step.path}`);
    for (const other of byPath.values()) if (under(folder, other.path) || other === folder) { keys.add(`d:${other.path}`); keys.add(`m:${other.path}`); }
    for (const file of files) if (under(folder, file.path)) keys.add(`f:${file.path}`);
    return keys;
  }, [spot, byPath, files]);

  const clickFolder = (folder: Folder) => {
    if (folder.depth === 0) { setSpot(null); return; }
    const path = folder.path;
    if (filtering) {
      // The folder opens in the whole tree again, with its branch in the light.
      clearFilter();
      setClosed((now) => { const next = new Set(now); next.delete(path); return next; });
      setOpen((now) => new Set(now).add(path)); setSpot(path); return;
    }
    const isOpen = !!tree.flat.find((node) => node.folder === folder && node.kids.length);
    // An open folder that is not in the light comes into the light and stays open. Only a click on the open folder in the
    // light closes it.
    if (isOpen && spot !== path) { setSpot(path); return; }
    if (isOpen) {
      setClosed((now) => new Set(now).add(path));
      setOpen((now) => { const next = new Set(now); next.delete(path); return next; });
      if (spot !== null && (spot === path || spot.startsWith(`${path}/`))) setSpot(null);
    } else {
      setClosed((now) => { const next = new Set(now); next.delete(path); return next; });
      setOpen((now) => new Set(now).add(path)); setSpot(path);
    }
  };

  // Esc puts the whole tree in the light again. With the file panel open, the panel takes Esc.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Escape" || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || shown || spot === null) return;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
      event.preventDefault(); setSpot(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown, spot]);

  // The width of the space, for the first layout and a new layout after a resize.
  const holder = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = holder.current;
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The layout, after the nodes are in the page (again when the folder visuals change the size of the boxes): each column as wide as its widest folder, each leaf on its own line, each
  // parent in the middle of its children, and one line for each child. Then each node moves from its old place.
  const box = useRef<HTMLDivElement>(null);
  const wires = useRef<SVGSVGElement>(null);
  const elements = useRef(new Map<string, HTMLDivElement>());
  const last = useRef<{ flat: Node[] | null; width: number; places: Map<string, { x: number; y: number }> }>({ flat: null, width: 0, places: new Map() });
  useLayoutEffect(() => {
    const area = box.current, svg = wires.current;
    if (!area || !svg) return;
    type Place = { node: Node; el: HTMLDivElement; bw: number; bh: number; x: number; h: number; top: number; a: number };
    const places = new Map<string, Place>();
    for (const node of tree.flat) {
      const el = elements.current.get(node.key);
      if (!el) continue;
      const head = el.firstElementChild as HTMLElement | null;
      places.set(node.key, { node, el, bw: head?.offsetWidth ?? 0, bh: head?.offsetHeight || 18, x: 0, h: 0, top: 0, a: 0 });
    }
    const list = [...places.values()];
    const columns: number[] = [];
    for (const place of list) if (place.node.folder) columns[place.node.depth] = Math.max(columns[place.node.depth] ?? 0, place.bw);
    const lefts = [0];
    const most = Math.max(0, ...list.map((place) => place.node.depth));
    for (let depth = 1; depth <= most; depth++) lefts[depth] = lefts[depth - 1]! + (columns[depth - 1] ?? 0) + 30;
    const full = Math.max(width, 560, ...list.map((place) => lefts[place.node.depth]! + place.bw + 40));
    for (const place of list) { place.x = lefts[place.node.depth]!; place.el.style.left = `${place.x}px`; }
    for (const place of list) place.h = place.el.offsetHeight;
    // A parent sits at the top of its children, so the top of the handbook and the main folders start the first view.
    // Space after a branch: big after a main folder, smaller after a level 2 folder, a little after a deeper folder that
    // takes more than one row, none after a one-row folder or after the last child.
    let y = 0;
    const after = (node: Node, tall: boolean) => node.depth === 1 ? 22 : node.depth === 2 ? 14 : tall ? 10 : 0;
    const lay = (node: Node) => {
      const place = places.get(node.key);
      if (!place) return;
      if (!node.kids.length) { place.top = y; place.a = y + place.bh / 2; y += place.h + (node.folder ? 4 : 3); return; }
      // A parent box can be taller than its first child (a folder with a visual): its children start lower, so the box
      // stays under the rows above it.
      const firstKid = places.get(node.kids[0]!.key);
      y += Math.max(0, (place.bh - (firstKid?.bh ?? 18)) / 2);
      node.kids.forEach((kid, index) => {
        // The files of a folder start a little lower than its last subfolder.
        if (!kid.folder && index > 0 && node.kids[index - 1]!.folder) y += 3;
        const start = y;
        lay(kid);
        if (kid.folder && kid.kids.length && index < node.kids.length - 1) y += after(kid, y - start > 30);
      });
      const first = places.get(node.kids[0]!.key);
      place.a = first ? first.a : y; place.top = place.a - place.bh / 2;
      // ... and the rows after it start under its box.
      y = Math.max(y, place.top + place.bh + 4);
    };
    lay(tree.top);
    for (const place of list) place.el.style.top = `${place.top}px`;
    area.style.height = `${Math.max(y, ...list.map((place) => place.top + place.h))}px`;
    area.style.width = `${full}px`;

    // One line for each child, so a dim child has a dim line.
    const on = (key: string) => !lit || lit.has(key);
    const radius = 4, paths: string[] = [];
    for (const parent of list) {
      if (!parent.node.kids.length) continue;
      const firstKid = places.get(parent.node.kids[0]!.key);
      if (!firstKid) continue;
      const sx = firstKid.x - 13, px = parent.x + parent.bw + 1;
      for (const node of parent.node.kids) {
        const kid = places.get(node.key);
        if (!kid) continue;
        let d = `M${px},${parent.a}H${sx}`;
        if (Math.abs(kid.a - parent.a) < 1) d += `H${kid.x - 3}`;
        else d += `V${kid.a - radius}Q${sx},${kid.a} ${sx + radius},${kid.a}H${kid.x - 3}`;
        paths.push(`<path d="${d}" fill="none" stroke="${on(parent.node.key) && on(node.key) ? "var(--branches-wire)" : "var(--branches-wire-dim)"}"/>`);
      }
    }
    svg.innerHTML = paths.join("");

    // Smooth moves: only when the shape of the tree changed, and not after a resize.
    const before = last.current;
    const moved = before.flat !== tree.flat;
    let shift = !calm;
    if (moved && before.width === width && !reduced()) {
      for (const place of list) {
        const old = before.places.get(place.node.key);
        if (!old || old.x !== place.x || old.y !== place.top) shift = true;
        if (!old) { if (before.places.size) place.el.animate([{ opacity: 0 }, { opacity: getComputedStyle(place.el).opacity }], { duration: 250, easing: "ease-out" }); continue; }
        const dx = old.x - place.x, dy = old.y - place.top;
        if (dx || dy) place.el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "none" }], { duration: 280, easing: "cubic-bezier(.2,.7,.2,1)" });
      }
      if (before.places.size && shift) svg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-in" });
    }
    last.current = { flat: tree.flat, width, places: new Map(list.map((place) => [place.node.key, { x: place.x, y: place.top }])) };
  }, [tree, lit, width, visuals, showVisuals]);

  // The path line above the tree: the folder or the file under the pointer, else the spotlit folder, else the top.
  const crumb = (() => {
    const at = hover ?? { path: spot ?? "" };
    const chain: Folder[] = [];
    for (let step = byPath.get(at.path) ?? null; step; step = step.parent) chain.unshift(step);
    const steps: ReactNode[] = chain.map((folder, index) => index === chain.length - 1 && !at.file ? <b key={folder.path}>{nameOf(folder)}</b> : <span key={folder.path}>{nameOf(folder)}</span>);
    if (at.file) steps.push(<b key="file">{at.file}</b>);
    return steps.flatMap((step, index) => index ? [<i key={`s${index}`} aria-hidden="true">›</i>, step] : [step]);
  })();

  // The side panel of the folder in the light. A click on a subfolder opens it and puts it in the light.
  const panel = (folder: Folder) => {
    const chain: Folder[] = [];
    for (let step = folder.parent; step && step.depth > 0; step = step.parent) chain.unshift(step);
    const composed = composedOf(folder);
    const missing = chain.slice(0, VISUAL_DEPTH).find((above) => !ownOf(above));
    const pick = (kid: Folder) => {
      setClosed((now) => { const next = new Set(now); next.delete(kid.path); return next; });
      setOpen((now) => new Set(now).add(folder.path).add(kid.path)); setSpot(kid.path);
    };
    return <VisualPanel key={folder.path} folder={folder} label={nameOf(folder)} crumbs={[shownName, ...chain.map(nameOf)]} composed={composed} own={ownOf(folder)}
      picture={composed ? bigVisual(composed, paletteOf(folder.path)) : ""} missing={missing ? nameOf(missing) : null}
      kids={folder.folders.map((kid) => ({ folder: kid, label: nameOf(kid), part: partOf(kid, 26) }))}
      busy={busy === folder.path} problem={problem?.path === folder.path ? problem.text : null}
      onGenerate={() => void generate(folder)} onClose={() => setPanelHidden(true)} onPick={pick} />;
  };

  const nodes = tree.flat.map((node) => {
    const dim = !!lit && !lit.has(node.key);
    const keep = (element: HTMLDivElement | null) => { if (element) elements.current.set(node.key, element); else elements.current.delete(node.key); };
    if (node.file) {
      const file = node.file;
      return <div key={node.key} ref={keep} className={cn("display-branches-node", dim && "display-branches-dim")}>
        <button type="button" className={cn("display-branches-file", shown === file.path && "display-branches-on")} data-display-file={file.path} data-pending={file.pending.length || undefined} title={`${file.path} (${size(file.size)})`}
          onMouseEnter={() => setHover({ path: dirOf(file.path), file: fileLabel(file) })} onMouseLeave={() => setHover(null)} onClick={() => openFile(file.path)}>
          <FileSign />{fileLabel(file)}<PendingDot count={file.pending.length} /><Mark word={marks?.[file.path] ?? (isIndex(file) ? "guide" : undefined)} />
        </button>
        <CopyRef text={`${rootName}: ${file.path}`} />
      </div>;
    }
    if (node.more) {
      const owner = node.more;
      return <div key={node.key} ref={keep} className={cn("display-branches-node", dim && "display-branches-dim")}>
        <button type="button" className="display-branches-unfold" data-branches-more={owner.path} onClick={() => setMore((now) => new Set(now).add(owner.path))}>+{node.hidden} more files</button>
      </div>;
    }
    const folder = node.folder!;
    const depth = Math.min(folder.depth, 6);
    const holds = folder.folders.length > 0 || ownFiles(folder).length > 0;
    const part = partOf(folder, visualPx(folder));
    // A closed folder carries the mark of a file that it hides.
    const inside = marks && !node.kids.length ? Object.keys(marks).find((path) => under(folder, path)) : undefined;
    const mark = marks?.[`${folder.path}/`] ?? (inside === undefined ? undefined : marks![inside]);
    const caption = part && folder.depth === 1 ? captionOf(composedOf(folder)!) : "";
    return <div key={node.key} ref={keep} className={cn("display-branches-node", dim && "display-branches-dim")}>
      <span className="display-branches-head">
        {folder.depth > 0 && <span className={cn("display-branches-arrow", !holds && "display-branches-none", node.kids.length > 0 && "display-branches-open")} aria-hidden="true"><i>▶</i></span>}
        <button type="button" className={cn(`display-branches-folder display-branches-l${depth}`, part && "display-branches-pictured", spot === folder.path && panelOpen && "display-branches-chosen")} data-branches-folder={folder.path} aria-expanded={folder.depth ? node.kids.length > 0 : undefined} title={folder.path || rootName}
          onMouseEnter={() => setHover({ path: folder.path })} onMouseLeave={() => setHover(null)} onClick={() => clickFolder(folder)}>
          {part ? <span className="display-branches-vis" data-branches-visual={folder.path} dangerouslySetInnerHTML={{ __html: part }} /> : <FolderSign color={folder.depth ? hueOf(folder.path) : "var(--foreground)"} width={depth <= 2 ? 13 : 11} />}
          {caption ? <span className="display-branches-named"><span>{nameOf(folder)}</span><span className="display-branches-caption" data-branches-caption>{caption}</span></span> : <span>{nameOf(folder)}</span>}
          {settings.sizes === "show" && <span className="display-branches-size">{size(folder.size)}</span>}<PendingDot count={folder.pending} folder /><Mark word={mark} />
        </button>
      </span>
      {guideOf(folder) && <button type="button" className="display-branches-copy" data-branches-guide={guideOf(folder)!.path} title={`Open ${guideOf(folder)!.path}`} aria-label={`Open the guide ${guideOf(folder)!.path}`}
        onClick={(event) => { event.stopPropagation(); openFile(guideOf(folder)!.path); }}><FileSign /></button>}
      <CopyRef text={folder.path ? `${rootName}: ${folder.path}/` : `${rootName}: (the top of the handbook)`} />
      {node.hidden > 0 && <span className="display-branches-more">+{node.hidden} files</span>}
    </div>;
  });

  return <div className="display-branches" data-display-branches>
    {calm && <div className="display-branches-calm"><button type="button" aria-expanded={settingsOpen} onClick={() => setSettingsOpen(!settingsOpen)} data-branches-settings-open="">{settingsOpen ? "Hide the settings" : "Map settings"}</button></div>}
    {(!calm || settingsOpen) && <div className="display-branches-settings" data-branches-settings>
      <Segments name="Files" value={settings.files} options={[["show", "Show"], ["hide", "Hide"]]} onPick={(value) => change({ files: value })} />
      <Segments name="Levels down" value={level === Infinity ? deepest : level} options={Array.from({ length: deepest }, (_, index): [number, string] => [index + 1, index + 1 === deepest ? "All" : String(index + 1)])}
        onPick={(value) => change({ level: value >= deepest ? "all" : value })} />
      <Segments name="Visuals" value={settings.visuals} options={[["show", "Show"], ["hide", "Hide"]]} onPick={(value) => change({ visuals: value })} />
      {moreSettings && <>
        <Segments name="Names" value={settings.names} options={[["file", "File name"], ["title", "Title"]]} onPick={(value) => change({ names: value })} />
        <Segments name="Sizes" value={settings.sizes} options={[["show", "Show"], ["hide", "Hide"]]} onPick={(value) => change({ sizes: value })} />
        <Segments name="Sort" value={settings.sort} options={[["size", "Biggest first"], ["date", "Last changed"], ["name", "A to Z"]]} onPick={(value) => change({ sort: value })} />
      </>}
      <button type="button" className="display-branches-extra" aria-expanded={moreSettings} onClick={() => setMoreSettings(!moreSettings)}>{moreSettings ? "Less" : "More"}</button>
      {!calm && showVisuals && name && (run?.running
        ? <span className="display-branches-all" data-branches-all-run>Generating {run.done} of {run.total}<button type="button" className="display-branches-extra" onClick={() => { stopAll.current = true; }}>Stop</button></span>
        : confirmAll
          ? <span className="display-branches-all">Read the folder contents and make {missingAll.length} missing visuals?<button type="button" className="display-branches-extra" data-branches-all-yes onClick={() => void generateAll()}>Yes</button><button type="button" className="display-branches-extra" onClick={() => setConfirmAll(false)}>No</button></span>
          : <span className="display-branches-all">
              {missingAll.length > 0 && <button type="button" className="display-branches-extra" data-branches-all disabled={!!busy} onClick={() => setConfirmAll(true)}>Generate all ({missingAll.length})</button>}
              {run && <span className="display-branches-hint" title={run.failed.join("\n")}>{run.done - run.failed.length} made{run.failed.length ? `, ${run.failed.length} not made` : ""}</span>}
            </span>)}
    </div>}
    {visualsError && showVisuals && <p role="alert" className="display-branches-error">{visualsError}</p>}
    <div className={cn("display-branches-layout", panelOpen && "display-branches-with-side")}>
    <div className="display-branches-panel" onClick={(event) => { if (spot !== null && !(event.target as HTMLElement).closest(".display-branches-folder, .display-branches-file, .display-branches-unfold, .display-branches-copy")) setSpot(null); }}>
      <div className="display-branches-crumb" data-branches-crumb>{crumb}</div>
      <div ref={holder} className="display-branches-scroll">
        <div ref={box} className="display-branches-tree">
          <svg ref={wires} className="display-branches-wires" aria-hidden="true" />
          {nodes}
        </div>
      </div>
    </div>
    {panelOpen && chosen && panel(chosen)}
    </div>
  </div>;
}

export const branches: BuiltInDisplay = {
  id: "branches", name: "Branches", short: "Folders and files as a tree",
  about: "The whole handbook as a tree, from left to right. Click a folder to open or close it and to put its branch in the light.",
  preview: <svg viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">
    <g fill="none" stroke="currentColor" opacity=".4"><path d="M24 32H34V16H46M34 32H46M34 32V48H46" /><path d="M74 16H80V10H88M80 16V22H88" /></g>
    <rect x="6" y="27" width="18" height="10" rx="2" fill="currentColor" opacity=".7" />
    <rect x="46" y="11" width="28" height="10" rx="2" fill="var(--map-1)" /><rect x="46" y="27" width="22" height="10" rx="2" fill="var(--map-2)" /><rect x="46" y="43" width="24" height="10" rx="2" fill="var(--map-3)" />
    <g fill="currentColor" opacity=".55"><rect x="88" y="8" width="22" height="4" rx="2" /><rect x="88" y="20" width="18" height="4" rx="2" /></g>
  </svg>,
  Component: BranchesDisplay,
};
