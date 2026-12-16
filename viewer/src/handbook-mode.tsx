import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DisplayList, HandbookListing, HandbookText, Job, RequestReply, SavedDisplay, WorkspaceInstance } from "../server/contract.js";
import { History, PenLine } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "./components/ui/button.tsx";
import { go, plural, redrawRoute, replaceRoute, routeHash, useAsync, type Route } from "./common.tsx";
import { Input } from "./components/ui/input.tsx";
import { DEFAULT_DISPLAY, builtIn, matchFiles } from "./displays/index.ts";
import { DisplayMenu, NewDisplay } from "./displays/menu.tsx";
import { PersonDisplay } from "./displays/person.tsx";
import { cn } from "./lib/utils.ts";
import { Markdown, RawText, ReadRaw, type MarkNote } from "./markdown.tsx";
import { homePath } from "./records.tsx";
import { EscHint, SidePanel } from "./shell.tsx";
import { FactIndexButton, FactIndexPanel, useFactIndex } from "./fact-index.tsx";
import { workspace } from "./workspace.tsx";
import { BehindLine, ChangesDialog, type ChangesFilter, EditPromptForm, useDirectChanges } from "./direct-changes.tsx";

export { HandbookTree, matchFiles } from "./displays/index.ts";
export const emptyHandbook = <>No handbook pages to show. Add a file such as <code>guide.md</code> to this folder. Files excluded from the handbook stay hidden.</>;

// The Handbook page: the frame (the title with the Display button, the path, Find a file, and the file panel) around
// one display of the files. The displays are in displays/. The
// display and the open file are in the address, so a link opens the same view.
// asked: the Ask box made a request and started its capture. The page then goes to Sessions, to the row of the request.
export function HandbookMode({ instance, traces, file, display, changes = false, changeFilter = "all", round, home, asked }: { instance: WorkspaceInstance; traces: string; file?: string; display?: string; changes?: boolean; changeFilter?: ChangesFilter; round: number; home?: string; asked?: (request: RequestReply, job: Job) => void }) {
  // changed: a count that goes up after the Undo of a direct change, so the files read again.
  const [changed, setChanged] = useState(0);
  const retryFiles = () => setChanged(value => value + 1);
  const revision = `${round}\n${changed}\n${instance.name}`;
  const { data, error } = useAsync(revision, () => workspace<HandbookListing>("handbook-files", { instance: instance.name }));
  const [mine, setMine] = useState<SavedDisplay[] | null>(null);
  const [mineError, setMineError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    workspace<DisplayList>("displays", { instance: instance.name }).then((list) => {
      if (!live) return;
      setMine(list.displays);
      setMineError(null);
    }, (failure: unknown) => {
      if (!live) return;
      setMine([]);
      setMineError(failure instanceof Error ? failure.message : String(failure));
    });
    return () => { live = false; };
  }, [instance.name, round]);
  const [filter, setFilter] = useState("");
  // asking: the Change button opened the Ask box. It is closed by default, so the page shows the handbook first.
  const [asking, setAsking] = useState(false);
  const [chosen, setChosen] = useState(display ?? DEFAULT_DISPLAY);
  useEffect(() => { setChosen(display ?? DEFAULT_DISPLAY); }, [display]);
  const [shown, setShown] = useState<string | null>(file ?? null);
  useEffect(() => { setShown(file ?? null); }, [file]);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !shown) {
      const target = opener.current?.isConnected ? opener.current : heading.current;
      target?.focus({ preventScroll: true });
      opener.current = null;
    }
    wasOpen.current = !!shown;
  }, [shown]);
  const [adding, setAdding] = useState(false);
  // The Fact index panel opens on a click on its button; it is closed by default, so the handbook stays the focus.
  const [indexOpen, setIndexOpen] = useState(false);
  const index = useFactIndex(instance.name, indexOpen);
  // Changes (direct-changes.tsx, item 2 of the viewer review): history: the dialog Changes is open, the one list of what
  // changed, with the Undo of each direct change. Edit with an agent opens in the Change dialog.
  const direct = useDirectChanges(instance.name, round);
  const files = useMemo(() => matchFiles(data?.files ?? [], filter), [data, filter]);
  const pending = data?.files.filter((item) => item.pending.length).length ?? 0;
  const fileRoute = (next: { display: string; file: string | null; changes?: ChangesFilter }): Route => ({ screen: "instance", instance: traces, mode: "handbook",
    ...(next.display !== DEFAULT_DISPLAY ? { display: next.display } : {}), ...(next.file ? { file: next.file } : {}), ...(next.changes && { changes: true, ...(next.changes !== "all" && { changeFilter: next.changes }) }) });
  const showChanges = (filter?: ChangesFilter) => redrawRoute(fileRoute({ display: chosen, file: shown, changes: filter }));
  const openFile = (path: string) => {
    if (!shown && document.activeElement instanceof HTMLElement && document.activeElement !== document.body) opener.current = document.activeElement;
    setShown(path);
    go(fileRoute({ display: chosen, file: path }));
  };
  const closeFile = () => { setShown(null); go(fileRoute({ display: chosen, file: null })); };
  const pick = (id: string) => { setChosen(id); replaceRoute(fileRoute({ display: id, file: shown })); };
  // The display of the address: a built-in one, or one of the person. An id that is in neither list shows the default, Branches.
  const person = mine?.find((item) => item.id === chosen) ?? null;
  const current = builtIn(chosen) ?? (person ? null : mine === null ? null : builtIn(DEFAULT_DISPLAY)!);
  const active = current?.id ?? person?.id ?? chosen;
  const activeName = current?.name ?? person?.name ?? "";
  const add = async (name: string, code: string) => {
    const list = await workspace<DisplayList>("display-save", { instance: instance.name, name, code });
    setMine(list.displays); setAdding(false);
    if (list.saved) pick(list.saved.id);
  };
  const remove = async (id: string) => {
    try {
      const list = await workspace<DisplayList>("display-remove", { instance: instance.name, id });
      setMine(list.displays); setMineError(null);
      if (chosen === id) pick(DEFAULT_DISPLAY);
    } catch (failure) { setMineError(failure instanceof Error ? failure.message : String(failure)); }
  };
  const entry = data?.files.find((item) => item.path === shown) ?? null;
  const Shown = current?.Component;
  return (
    <section aria-labelledby="handbook" data-handbook data-display={active} className={cn("handbook-tree-column", (active !== "tree" || indexOpen) && "handbook-wide")}>
      <header className="mb-5 flex min-w-0 flex-wrap items-end gap-x-6 gap-y-3">
        <div className="min-w-0 flex-[1_1_260px]">
          <h2 ref={heading} tabIndex={-1} id="handbook" className="text-[15px] font-semibold">Handbook{data && <span className="ml-2 font-normal text-faint tabular-nums">{filter.trim() ? `${files.length} of ${plural(data.files.length, "file", "files")}` : plural(data.files.length, "file", "files")}</span>}</h2>
          <p className="mt-0.5 truncate font-mono text-[12px] text-faint [direction:rtl] text-left" title={instance.handbook}><bdi dir="ltr">{homePath(instance.handbook, home)}</bdi></p>
          {pending > 0 && <p className="mt-1 text-[13px] text-muted-foreground"><span className="text-new">{plural(pending, "file", "files")}</span> with a proposal to review.</p>}
        </div>
        <div className="flex items-center gap-2">
          {asked && <button type="button" className="display-button" aria-expanded={asking} onClick={() => setAsking(!asking)} data-ask-open>
            <PenLine size={14} className="text-muted-foreground" aria-hidden="true" /><span>Change</span>
          </button>}
          <button type="button" className="display-button" aria-expanded={changes} onClick={() => showChanges("all")} data-changes-open>
            <History size={14} className="text-muted-foreground" aria-hidden="true" /><span>Changes</span>
          </button>
          <DisplayMenu current={{ id: active, name: activeName }} mine={mine} onPick={pick} onRemove={(id) => void remove(id)} onNew={() => setAdding(true)} />
          <FactIndexButton index={index} open={indexOpen} onClick={() => { if (!indexOpen) index.refresh(); setIndexOpen(!indexOpen); }} />
        </div>
      </header>
      {direct.state && direct.state.behind > 0 && <BehindLine instance={instance.name} files={direct.state.behind} index={index} onDone={direct.refresh} />}
      {asked && asking && <AskBox instance={instance.name} asked={asked} onClose={() => setAsking(false)}
        edit={direct.state ? { open: direct.refresh, panel: <EditPromptForm instance={instance.name} prompt={direct.state.prompt} agents={direct.state.agents} changed={direct.refresh} /> } : undefined} />}
      {changes && <ChangesDialog filter={changeFilter} onFilter={showChanges} instance={instance.name} traces={traces} onClose={() => showChanges()} onUndone={() => { setChanged((value) => value + 1); direct.refresh(); index.refresh(); }} />}
      <IndexSplit open={indexOpen} panel={<FactIndexPanel index={index} onClose={() => setIndexOpen(false)} />}>
        <Input aria-label="Find a file" placeholder="Find a file" value={filter} onChange={(event) => setFilter(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape" && filter) { event.preventDefault(); setFilter(""); } }} className="mb-3 h-9 w-full text-[13px]" data-find-file />
        <p className="mb-5 text-[13px] text-faint" data-display-about>{current?.about ?? (person ? "Your display. It is React code that you added, and it gets the same data as the others." : "")}</p>
        {mineError && <p role="alert" className="mb-3 text-bad">{mineError}</p>}
        {error && <><p role="alert" className="text-bad">{error}</p><button className="page-act" onClick={retryFiles}>Try again</button></>}
        {!data && !error && <p className="text-muted-foreground" aria-busy="true">Reading the handbook</p>}
        {data && !files.length && <p className="text-muted-foreground" data-empty>{data.files.length ? "No file name or title has these words." : emptyHandbook}</p>}
        {data && files.length > 0 && (Shown ? <Shown key={active} files={files} all={data.files} filter={filter} clearFilter={() => setFilter("")} shown={shown} openFile={openFile} name={instance.name} />
          : person ? <PersonDisplay key={person.id} display={person} files={files} openFile={openFile} />
          : <p className="text-muted-foreground" aria-busy="true">Reading the display</p>)}
      </IndexSplit>
      <SidePanel open={!!shown} title={shown ?? ""} onClose={closeFile} width={760} bare>
        {shown && <FileText key={shown} retry={retryFiles} revision={revision} instance={instance.name} path={shown} traces={traces} pending={entry?.pending ?? []} onOpen={openFile} onClose={closeFile} />}
      </SidePanel>
      <NewDisplay open={adding} onClose={() => setAdding(false)} onAdd={add} />
    </section>
  );
}

// The handbook with the Fact index panel on its right while the panel is open. Closed: the handbook alone. The same
// wrappers in both, so the display keeps its state when the panel opens.
function IndexSplit({ open, panel, children }: { open: boolean; panel: ReactNode; children: ReactNode }) {
  return <div className={open ? "index-split" : undefined}><div className="min-w-0">{children}</div>{open && panel}</div>;
}

// Ask: the owner writes a change, and Ask makes a request, a
// session with these words, and starts its capture at once. The click is the yes of the person for that one model call.
// The request skips Preanalyse and extraction, and its proposal is reviewed in Sessions as any other.
// edit: Edit with an agent: open reads the agents again, panel is the list with the switches and the prompt.
export function AskBox({ instance, asked, onClose, edit, onHistory }: { instance: string; asked: (request: RequestReply, job: Job) => void; onClose: () => void; edit?: { open: () => void; panel: ReactNode }; onHistory?: () => void }) {
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ask = async () => {
    if (busy || !text.trim()) return;
    setBusy(true); setProblem(null);
    try {
      const request = await workspace<RequestReply>("request-create", { instance, text });
      const job = await workspace<Job>("capture", { instance, input: request.input, path: request.path, revision: request.revision, confirmed: true });
      setText("");
      asked(request, job);
    } catch (failure) { setProblem(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  };
  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="inspect-overlay" />
        <Dialog.Content className="inspect-dialog ask-dialog" aria-describedby={undefined}>
          <AskForm title={<Dialog.Title className="mb-3 text-[15px] font-semibold">Change the handbook</Dialog.Title>} text={text} busy={busy} problem={problem} onText={setText} onAsk={() => void ask()} onClose={onClose}
            onEdit={edit ? () => { if (!editing) edit.open(); setEditing(!editing); } : undefined} editing={editing} editPanel={edit?.panel} onHistory={onHistory} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// The inside of the Ask dialog: the title, the text, Cancel and Propose changes. Nothing more (the maintainer, 2026-11-14: minimal). onEdit:
// the link on the left, Edit with an agent. onHistory: an older link to
// Direct changes; the Handbook tab no longer passes it, since its button Changes holds that list (item 2 of the review). editing: Edit with an agent is open, and editPanel shows under the
// buttons (item 8).
export function AskForm({ title, text, busy, problem, onText, onAsk, onClose, onEdit, onHistory, editing = false, editPanel }: { title?: ReactNode; text: string; busy: boolean; problem: string | null; onText: (text: string) => void; onAsk: () => void; onClose: () => void; onEdit?: () => void; onHistory?: () => void; editing?: boolean; editPanel?: ReactNode }) {
  return (
    <div data-ask>
      {title ?? <h2 className="mb-3 text-[15px] font-semibold">Change the handbook</h2>}
      <textarea id="ask-text" aria-label="Change the handbook" placeholder="What should change in the handbook?" rows={4} autoFocus value={text} disabled={busy} onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) { event.preventDefault(); onAsk(); } }}
        className="w-full resize-none rounded-lg border border-line-strong bg-background px-3 py-2.5 text-[14px] text-foreground outline-none placeholder:text-faint focus:border-faint" data-ask-text />
      {problem && <p role="alert" className="mt-2 text-[13px] text-bad" data-ask-problem>{problem}</p>}
      <div className="mt-3 flex flex-wrap items-center justify-end gap-x-3.5 gap-y-2">
        {onEdit && <Button variant="link" className="edit-link" disabled={busy} onClick={onEdit} aria-expanded={editing} data-edit-start>Edit with an agent</Button>}
        {onHistory && <Button variant="link" className="edit-link" disabled={busy} onClick={onHistory} data-changes-open>Direct changes</Button>}
        {(onEdit || onHistory) && <span className="flex-1" />}
        <Button variant="ghost" disabled={busy} onClick={onClose} data-ask-cancel>Cancel</Button>
        <Button disabled={busy || !text.trim()} onClick={onAsk} data-ask-button>{busy ? "Preparing a proposal" : "Propose changes"}</Button>
      </div>
      {editing && editPanel}
    </div>
  );
}

// The text of a file, as it is in the handbook now, with the proposals that change it above it. A new file starts in Read.
function FileText({ instance, path, traces, pending, onOpen, onClose, revision, retry }: { retry: () => void; revision: string; instance: string; path: string; traces: string; pending: string[]; onOpen: (path: string) => void; onClose: () => void }) {
  const { data, error } = useAsync(`${revision}\n${path}`, () => workspace<HandbookText>("handbook-file", { instance, path }));
  const [raw, setRaw] = useState(false);
  return <FileView path={path} text={data?.text ?? null} error={error} retry={retry} raw={raw} onRaw={setRaw} traces={traces} pending={pending} onOpen={onOpen} onClose={onClose} showLineCount />;
}

// The file as a page: its path, Read and Raw, and its Markdown. A link to another .md
// file of the handbook opens that file in this panel. Raw shows the exact text. text: null while it reads.
// The Files page (files-page.tsx) also gives: added, the lines of a change (1 is the first line), word, what the text is
// when it is not the file of now, and onClose, a Close button in place of the line about the keys. notes: the marked
// paragraphs of the page (Read only; Raw marks the added lines). tools: more buttons in the head, such as Edit. lead: a
// line above the text, such as the purpose of the folder. hint: the line about the keys under the text.
export function FileView({ path, text, error = null, retry, raw, onRaw, traces, pending, onOpen, fileHref, added, word, onClose, showLineCount = !onClose, notes, tools, lead, hint = !onClose }: {
  path: string; text: string | null; error?: string | null; retry?: () => void; raw: boolean; onRaw: (raw: boolean) => void; traces: string; pending: string[]; onOpen?: (path: string) => void;
  fileHref?: (path: string) => string; added?: number[]; word?: string; onClose?: () => void; showLineCount?: boolean; notes?: readonly MarkNote[]; tools?: ReactNode; lead?: ReactNode; hint?: boolean;
}) {
  const crumbs = path.split("/");
  const links = { from: path, href: fileHref ?? ((file: string) => routeHash({ screen: "instance", instance: traces, mode: "handbook", file })), open: onOpen };
  return (
    <div className="flex min-h-0 flex-col" data-file-text={path}>
      <div className="file-head">
        <h2 className="file-crumbs" title={path}>{crumbs.map((part, index) => index === crumbs.length - 1 ? <b key={index}>{part}</b> : <Fragment key={index}>{part}<span aria-hidden="true"> / </span></Fragment>)}</h2>
        <span className="flex-1" />
        {word && <span className="text-[12.5px] text-faint" data-file-word="">{word}</span>}
        {text !== null && showLineCount && <span className="text-[12px] text-faint tabular-nums">{plural(text.split("\n").length, "line", "lines")}</span>}
        <ReadRaw raw={raw} onRaw={onRaw} />
        {tools}
        {onClose && <button type="button" className="page-act" onClick={onClose} data-file-close="">Close</button>}
      </div>
      {pending.length > 0 && (
        <div className="mx-7 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-muted-foreground" data-file-pending>
          <span className="text-new">{pending.length === 1 ? "A proposal to review changes this file." : `${pending.length} proposals to review change this file.`}</span>
          {pending.map((dir) => (
            <button key={dir} type="button" className={cn("cursor-pointer rounded-sm underline decoration-line-strong underline-offset-[3px] hover:text-foreground")}
              onClick={() => go({ screen: "capture", instance: traces, dir, piece: null, step: null })} data-open-proposal={dir}>
              Open the proposal{pending.length > 1 ? ` of ${dir.split("/").pop()}` : ""}
            </button>
          ))}
        </div>
      )}
      <div className="file-body">
        {error ? <><p role="alert" className="text-bad">{error}</p>{retry && <button className="page-act" onClick={retry}>Try again</button>}</>
          : text === null ? <p className="text-muted-foreground" aria-busy="true">Reading the file</p>
          : <>{lead}{raw ? <RawText text={text} added={added} /> : <Markdown text={text} links={links} added={notes?.length ? undefined : added} notes={notes} />}</>}
      </div>
      {hint && <div className="px-7 pt-2 pb-5"><EscHint /></div>}
    </div>
  );
}
