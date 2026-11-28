import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { opensWhen, type CaptureStop, type CloseReply, type Preview, type SavedInput } from "../server/contract.js";
import { Button } from "./components/ui/button.tsx";
import { Muted, go, onActivate, plural } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { Filter, ListEmpty } from "./list.tsx";
import { clock, firstLine, type Paragraph } from "./loader.ts";
import { PanelContext, SidePanel, Switch, usePanel, type PanelState } from "./shell.tsx";
import { CaptureChoice, errorText, replayLine } from "./records.tsx";
import { workspace } from "./workspace.tsx";

// The preview of one record, in place of the records list (plans/instance-page.md, section 2, points 5 to 7).
// The look is templates/design_handoff_session_detail, direction "Length at right": one row per entry with its length
// and time on the right. A click opens the entry in the side panel, where Edit turns its text into a field. The edits
// live in this page until Save source edits. Preview and save are free. The screens say "entry" for a row of a session
// (plans/sessions-any-rows.md, D4); the code keeps the names of the core.
// The rows, the panel, the excluded groups, and the rules are this page's own: the source step of the capture page
// keeps SourceList, SourcePanel, and LeftOut as they are.

// How many origins an excluded group shows before its "N more" line.
const ORIGINS_SHOWN = 6;

// The text length of an entry on its row: 112, then 1.2k from 1000 characters.
const length = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : String(n));

// The new dot: an entry edited and not saved.
const NewDot = ({ label }: { label?: string }) => (
  <span aria-label={label} aria-hidden={label ? undefined : true} className="inline-block size-[7px] shrink-0 rounded-full bg-new" />
);

// The heading of Details: the title of the adapter, else the session ID (plans/sessions-any-rows.md, D26). Details is
// one session: no ID line under it, and no count line, because the tabs show the counts. The title is text.
export function PreviewName({ id, title }: { id: string; title?: string }) {
  return (
    <h1 id="session-heading" className="mt-4 mb-2 text-[22px] leading-[1.3] font-semibold tracking-[-0.015em] text-pretty break-words" data-preview-heading>
      {title ? <span data-preview-title>{title}</span> : id}
    </h1>
  );
}

export function SourcePreview({ instance, traces, input, path, provider, running, back, captureNew, captureEdited }: {
  instance: string; traces: string; input: SavedInput; path: string; provider: string; running: boolean;
  back: () => void; captureNew: (path: string, to?: CaptureStop) => void; captureEdited: (path: string, revision: string, name: string, to?: CaptureStop) => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [texts, setTexts] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("parts");
  const [details, setDetails] = useState(false);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  // The capture picked with the chevron of the foot: the full capture, or the stop after the extraction (D23).
  const [stop, setStop] = useState<CaptureStop | undefined>(undefined);
  // round: a new value reads the preview again, after Close session.
  const [round, setRound] = useState(0);
  useEffect(() => {
    let active = true;
    workspace<Preview>("preview", { instance, input: input.id, path }).then(
      (result) => { if (active) { setPreview(result); setTexts(result.source.paragraphs.map((part) => part.text)); } },
      (problem) => { if (active) setError(errorText(problem)); },
    );
    return () => { active = false; };
  }, [instance, input.id, path, round]);
  const parts = preview?.source.paragraphs ?? [];
  const edited = useMemo(() => new Set(parts.flatMap((part, at) => texts[at] !== undefined && texts[at] !== part.text ? [part.index] : [])), [parts, texts]);
  const dirty = edited.size > 0;
  // The rows show the text as it is now, with the unsaved edits.
  const rows: Paragraph[] = parts.map((part, index) => {
    const text = texts[index] ?? part.text;
    return { index: part.index, kind: part.kind ?? null, text, firstLine: firstLine(text), at: part.at ?? null, origin: part.origin };
  });
  const close = useCallback(() => { setOpenKey(null); setEditing(false); }, []);
  const panel: PanelState = useMemo(() => ({ show: (content) => { setOpenKey(content.key); setEditing(false); }, close, current: openKey }), [openKey, close]);
  const openIndex = openKey?.startsWith("source:") ? Number(openKey.slice("source:".length)) : null;
  const openAt = openIndex !== null ? rows.findIndex((row) => row.index === openIndex) : -1;
  const open = openAt >= 0 ? rows[openAt]! : null;
  // A captured session: a done capture, or a capture with a proposal (proposed, accepted, or rejected) on the handbook path.
  const captured = preview?.packageLabel === "captured" || preview?.previous?.status === "done" || ["proposed", "accepted", "rejected"].includes(preview?.addition?.status ?? "");
  const canEdit = !!preview;
  const leave = () => {
    if (dirty && !window.confirm(`${plural(edited.size, "entry is", "entries are")} edited and not saved. Drop the edits?`)) return;
    back();
  };
  const save = async () => {
    if (!preview) return;
    setBusy(true); setError(null);
    try {
      const result = await workspace<Preview>("edit", { instance, input: input.id, path, revision: preview.revision, texts });
      setPreview(result); setTexts(result.source.paragraphs.map((part) => part.text));
    } catch (problem) { setError(errorText(problem)); }
    finally { setBusy(false); }
  };
  // Close session: an open claude-code/2 session ends now and is done. The preview reads again, so Capture turns on.
  // Free, no model call, no undo.
  const closeSession = async () => {
    setBusy(true); setError(null);
    try { await workspace<CloseReply>("close", { instance, input: input.id, path }); setRound((value) => value + 1); }
    catch (problem) { setError(errorText(problem)); }
    finally { setBusy(false); }
  };
  const excludedCount = preview?.source.excluded.reduce((sum, group) => sum + group.origins.length, 0) ?? 0;
  const empty = !!open && open.text.trim() === "";
  return (
    <PanelContext.Provider value={panel}>
      <div>
        <div data-preview-head>
          <Button variant="ghost" size="sm" className="-ml-1.5 rounded-[7px] pr-2.5 pl-1.5" onClick={leave} data-preview-back><ArrowLeft aria-hidden />Sessions</Button>
          <PreviewName id={preview?.source.id ?? path.split("/").pop() ?? ""} title={preview?.title} />
        </div>
        {error && <p role="alert" className="mt-2 break-words text-bad">{error}</p>}
        {!preview ? (!error && <p className="py-3 text-muted-foreground" aria-busy="true">Reading the source</p>) : (
          <>
            {/* The filter stays under the top bar while the list scrolls. */}
            <div className="sticky top-14 z-[5] mt-7 flex min-h-[52px] items-center justify-between gap-4 border-b border-line bg-background py-2.5">
              <Filter value={filter} onChange={setFilter} options={[
                { value: "parts", label: "Entries", count: parts.length },
                { value: "excluded", label: "Excluded", count: excludedCount },
                { value: "brief", label: "Rules" },
              ]} />
              {filter === "parts" && <Switch pill on={details} onChange={setDetails} label="Details" />}
            </div>
            <div data-preview-list={filter}>
              {filter === "parts" && (rows.length
                ? <div className="mt-2">{rows.map((row) => <PartRow key={row.index} paragraph={row} details={details} edited={edited.has(row.index)} />)}</div>
                : <ListEmpty>The source has no entries</ListEmpty>)}
              {filter === "excluded" && <Excluded groups={preview.source.excluded} />}
              {filter === "brief" && <Brief preview={preview} />}
            </div>
            <Foot preview={preview} provider={provider} parts={parts.length} dirty={dirty} edits={edited.size} busy={busy} running={running} captured={captured}
              stop={captured ? undefined : stop} pick={setStop}
              save={() => void save()} close={() => void closeSession()} capture={() => captured ? captureEdited(path, preview.revision, preview.source.id, captured ? undefined : stop) : captureNew(path, stop)}
              openCapture={() => go({ screen: "capture", instance: traces, dir: preview.previous!.dir, step: null, piece: null })} />
          </>
        )}
      </div>
      <SidePanel open={!!open} title={open ? `#${open.index}` : ""} onClose={close}
        heading={open && <span className="inline-flex items-center gap-2 font-mono">#{open.index}{edited.has(open.index) && <NewDot label="edited, not saved" />}</span>}
        actions={open && canEdit && (editing
          ? <Button variant="outline" size="sm" className="px-3" disabled={empty} onClick={() => setEditing(false)} data-part-done>Done</Button>
          : <Button variant="outline" size="sm" className="px-3" onClick={() => setEditing(true)} data-part-edit>Edit</Button>)}>
        {open && (
          <>
            <div className="border-b border-line pt-2.5 pb-5">
              {editing ? (
                <>
                  <label className="block">
                    <span className="sr-only">The text of entry {open.index}</span>
                    <textarea autoFocus disabled={busy} value={open.text} rows={Math.min(30, Math.max(12, open.text.split("\n").length + 1))}
                      className="block max-h-[60vh] min-h-[260px] w-full resize-y rounded-md border border-line-strong bg-background px-3 py-2.5 text-[14px] leading-[1.55] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-new disabled:opacity-50"
                      onChange={(event) => setTexts((items) => items.map((text, i) => (i === openAt ? event.target.value : text)))} />
                  </label>
                  {empty && <p className="mt-2 text-[13px] text-bad">An entry needs text.</p>}
                </>
              ) : <p className="text-[14px] leading-[1.55] break-words whitespace-pre-wrap">{open.text || <Muted>empty</Muted>}</p>}
            </div>
            <PartFacts paragraph={open} />
          </>
        )}
      </SidePanel>
    </PanelContext.Provider>
  );
}

// One entry: the index (with the new dot when edited and not saved), the first line, then the length and the time.
// With Details on, the kind and the origin go under the first line. A click or Enter opens the entry in the side panel.
function PartRow({ paragraph, details, edited }: { paragraph: Paragraph; details: boolean; edited: boolean }) {
  const panel = usePanel();
  const key = `source:${paragraph.index}`;
  const selected = panel.current === key;
  const open = () => panel.show({ key, title: `#${paragraph.index}`, body: null });
  return (
    <div id={`para-${paragraph.index}`} role="button" tabIndex={0} aria-pressed={selected} data-row={key} data-selected={selected || undefined}
      onClick={open} onKeyDown={(event) => { if (event.target === event.currentTarget) onActivate(open)(event); }}
      className={cn("-mx-3 grid cursor-pointer grid-cols-[44px_minmax(0,1fr)_auto] items-baseline gap-x-3.5 rounded-[10px] border-t border-line px-3 py-2.5 hover:bg-card",
        selected && "bg-muted hover:bg-muted")}>
      <span className="inline-flex items-center gap-1.5 font-mono text-[12px] text-faint tabular-nums">#{paragraph.index}{edited && <NewDot label="edited, not saved" />}</span>
      <span className="flex min-w-0 flex-col gap-[3px]">
        <span className="truncate text-[14px]">{paragraph.firstLine || <Muted>empty</Muted>}</span>
        {details && (paragraph.kind || paragraph.origin) && (
          <span className="flex min-w-0 gap-2.5 text-[12px] text-faint" data-row-details>
            {paragraph.kind && <span className="shrink-0">{paragraph.kind}</span>}
            {paragraph.origin && <span className="min-w-0 truncate font-mono">{paragraph.origin}</span>}
          </span>
        )}
      </span>
      <span className="flex gap-3.5 text-[13px] text-faint tabular-nums">
        <span className="min-w-[34px] text-right">{length(paragraph.text.length)}</span>
        <span>{clock(paragraph.at) || "no time"}</span>
      </span>
    </div>
  );
}

// The facts of the open entry. An entry with no kind has no kind row.
function PartFacts({ paragraph }: { paragraph: Paragraph }) {
  const rows: [string, ReactNode][] = [
    ...(paragraph.kind ? [["Kind", paragraph.kind] as [string, ReactNode]] : []),
    ["Time", clock(paragraph.at) ? <span className="tabular-nums">{clock(paragraph.at)}</span> : <Muted>no time</Muted>],
    ["Origin", paragraph.origin ? <span className="font-mono text-[12px] [overflow-wrap:anywhere]">{paragraph.origin}</span> : <Muted>no origin</Muted>],
  ];
  return (
    <div className="grid grid-cols-[90px_minmax(0,1fr)] gap-x-3 gap-y-1.5 pt-5 text-[13px]">
      {rows.map(([name, value]) => (
        <span key={name} className="contents">
          <span className="text-muted-foreground">{name}</span>
          <span className="min-w-0">{value}</span>
        </span>
      ))}
    </div>
  );
}

// What the reader left out: one section per rule with its count, then the origins. A long group shows the first
// origins and a line "N more" that shows the rest.
function Excluded({ groups }: { groups: Preview["source"]["excluded"] }) {
  const [shown, setShown] = useState<Set<string>>(new Set());
  if (!groups.length) return <ListEmpty>The reader left nothing out</ListEmpty>;
  return groups.map((group) => {
    const all = shown.has(group.rule) || group.origins.length <= ORIGINS_SHOWN;
    const origins = all ? group.origins : group.origins.slice(0, ORIGINS_SHOWN);
    return (
      <section key={group.rule} className="mt-8" data-left-out={group.rule}>
        <h3 className="mb-2 text-[14px] font-normal text-pretty">{group.rule} <span className="text-faint tabular-nums">{group.origins.length}</span></h3>
        <div className="flex flex-col gap-1 font-mono text-[12px] text-muted-foreground">
          {origins.map((origin) => <span key={origin} className="truncate" title={origin}>{origin}</span>)}
          {!all && (
            <button type="button" onClick={() => setShown((items) => new Set(items).add(group.rule))}
              className="cursor-pointer self-start rounded-sm font-sans text-[13px] text-faint hover:text-foreground">
              {group.origins.length - ORIGINS_SHOWN} more
            </button>
          )}
        </div>
      </section>
    );
  });
}

// The keep lines and drop lines of the rules of the handbook, as the extraction gets them.
function Brief({ preview }: { preview: Preview }) {
  if (!preview.keep.length && !preview.ban.length) return <ListEmpty>The rules have no keep lines and no drop lines</ListEmpty>;
  const group = (title: string, lines: Preview["keep"], none: string) => (
    <section className="mt-8">
      <h3 className="mb-1.5 text-[13px] font-medium text-faint">{title} <span className="tabular-nums">{lines.length}</span></h3>
      {lines.length ? lines.map((line) => (
        <div key={line.id} className="-mx-3 grid grid-cols-[150px_minmax(0,1fr)] items-baseline gap-x-3.5 border-t border-line px-3 py-3">
          <span className="min-w-0 font-mono text-[12px] break-words text-muted-foreground">{line.id}</span>
          <span className="min-w-0 text-pretty">{line.text}</span>
        </div>
      )) : <ListEmpty>{none}</ListEmpty>}
    </section>
  );
  return (
    <>
      {group("Keep lines", preview.keep, "The rules have no keep lines")}
      {group("Drop lines", preview.ban, "The rules have no drop lines")}
    </>
  );
}

// The line above the capture button: what the capture reads and does, said once (D23). On the handbook path every
// capture extracts, then proposes; the stop after the extraction changes nothing.
export const captureLine = (entries: number, _stop?: CaptureStop) =>
  `The capture reads the ${plural(entries, "entry", "entries")}, extracts the pieces with the rules, and proposes the change to the handbook. The handbook changes only when you accept.`;

// The foot: the save of the edits, then the one capture button with its cost said once before it. The capture of an
// edited source of a captured session makes a new capture, and a new proposal.
// close: Close session of an open claude-code/2 session, next to the line that says it is still active.
export function Foot({ preview, provider, parts, dirty, edits, busy, running, captured, stop, pick, save, capture, openCapture, close }: {
  preview: Preview; provider: string; parts: number; dirty: boolean; edits: number; busy: boolean; running: boolean; captured: boolean;
  stop?: CaptureStop; pick: (to?: CaptureStop) => void; save: () => void; capture: () => void; openCapture: () => void; close?: () => void;
}) {
  const row = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2";
  // stillOpen: the session is still active (a final-session reader). Its capture opens later, so Capture is off. The
  // server refuses the capture too. A claude-code/2 session can be closed by hand: then it is done at once. The close
  // reads the preview again, so it waits for the edits to be saved.
  const stillOpen = preview.packageState === "open";
  const canClose = stillOpen && (preview.adapter === "claude-code/2" || preview.adapter === "claude-code/3") && !!close;
  return (
    <div className="mt-10 flex flex-col gap-3.5 border-t border-line pt-5 text-[13px] text-muted-foreground" data-preview-foot>
      {dirty ? (
        <div className={row}>
          <p className="flex min-w-0 flex-1 items-center gap-2"><NewDot />{plural(edits, "entry", "entries")} edited, not saved. Save the edits before you capture.</p>
          <Button variant="outline" disabled={busy} onClick={save} data-save-edits>{busy ? "Saving" : "Save source edits"}</Button>
        </div>
      ) : preview.edited ? <p>Edits saved. A capture reads the edited source.</p> : null}
      {captured && !preview.edited && !dirty ? (
        <div className={row}>
          <p className="min-w-0 flex-1">The source has no saved edits.</p>
          <Button variant="outline" onClick={openCapture} data-open-capture>Open capture</Button>
        </div>
      ) : (
        <>
          <div className={row}>
            <p className="min-w-0 flex-1 text-pretty">{[
              captureLine(parts, stop),
              replayLine(provider), captured ? "A new capture makes a new proposal." : "",
              stillOpen ? `Still active. ${opensWhen(preview.adapter)}` : "",
            ].filter(Boolean).join(" ")}</p>
            <div className="flex shrink-0 gap-2">
              {canClose && <Button variant="outline" disabled={busy || dirty || running} onClick={close} data-close-session>Close session</Button>}
              {preview.previous && !captured && <Button variant="outline" onClick={openCapture}>Open the failed capture</Button>}
              <span className="flex">
                <Button className={cn("disabled:bg-faint disabled:opacity-100", !captured && "rounded-r-none")} disabled={busy || dirty || running || stillOpen} onClick={capture} data-capture>{captured ? "Capture edited source" : "Capture this session"}</Button>
                {!captured && <CaptureChoice disabled={busy || dirty || running || stillOpen} pick={pick} />}
              </span>
            </div>
          </div>
          {preview.previous?.status === "failed" && <p className="text-bad">The last capture of this session failed.</p>}
        </>
      )}
    </div>
  );
}
