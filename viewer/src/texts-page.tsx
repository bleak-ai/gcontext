import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { TextEntry, TextGroup, TextsView } from "../server/contract.js";
import { Loading, useAsync } from "./common.tsx";
import { Button } from "./components/ui/button.tsx";
import { Input } from "./components/ui/input.tsx";
import { cn } from "./lib/utils.ts";
import { workspace } from "./workspace.tsx";

// The two text pages of a handbook: This handbook (the mode rules, rules-tab.tsx) and gcontext (the mode gcontext).
// Each server read returns the process group of each text. The open entry IDs stay in this component during Refresh.

export function GcontextTab({ round }: { round: number }) {
  return <TextsPage page="gcontext" title="gcontext" action="gcontext-texts" round={round}
    sub="The texts of gcontext, the same for every handbook, by the step they drive." />;
}

const clock = (date: Date) => date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

type TextGroupView = { group: TextGroup; entries: TextEntry[] };

function grouped(entries: TextEntry[]): TextGroupView[] {
  const found = new Map<string, TextGroupView>();
  for (const entry of entries) {
    const current = found.get(entry.group.id);
    if (current) current.entries.push(entry);
    else found.set(entry.group.id, { group: entry.group, entries: [entry] });
  }
  return [...found.values()].sort((a, b) => a.group.order - b.group.order);
}

const matches = (entry: TextEntry, find: string) => !find
  || entry.title.toLocaleLowerCase().includes(find)
  || entry.path.toLocaleLowerCase().includes(find)
  || entry.text.toLocaleLowerCase().includes(find);

// One read-only text page. The last answer stays on screen during Refresh. Find filters in the browser only.
export function TextsPage({ page, title, sub, action, body = {}, round }: {
  page: string; title: string; sub: string; action: string; body?: object; round: number;
}) {
  const [refreshes, setRefreshes] = useState(0);
  const [find, setFind] = useState("");
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [partsOpen, setPartsOpen] = useState<Set<string>>(() => new Set());
  const key = `${JSON.stringify(body)}\n${round}\n${refreshes}`;
  const state = useAsync(key, async () => ({ view: await workspace<TextsView>(action, body), at: new Date() }));
  const kept = useRef(state.data);
  if (state.data) kept.current = state.data;
  const data = state.data ?? (state.error ? null : kept.current);
  const reading = !state.data && !state.error;
  const query = find.trim().toLocaleLowerCase();
  const groups = useMemo(() => grouped(data?.view.entries ?? []).map(({ group, entries }) => ({
    group, entries: entries.filter((entry) => matches(entry, query)), allEntries: entries,
  })).filter(({ entries }) => entries.length), [data, query]);
  const [active, setActive] = useState("");

  useEffect(() => {
    const ids = groups.map(({ group }) => group.id);
    if (!ids.length) { setActive(""); return; }
    setActive((value) => ids.includes(value) ? value : ids[0]!);
    const observer = new IntersectionObserver((events) => {
      const visible = events.filter((event) => event.isIntersecting)
        .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      const id = visible[0]?.target.getAttribute("data-texts-group");
      if (id) setActive(id);
    }, { rootMargin: "-80px 0px -65% 0px", threshold: [0, 1] });
    for (const id of ids) {
      const element = document.querySelector(`[data-texts-page="${page}"] [data-texts-group="${id}"]`);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [groups, page]);

  const toggle = (id: string) => setOpen((now) => {
    const next = new Set(now);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleParts = (id: string) => setPartsOpen((now) => {
    const next = new Set(now);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  return (
    <section aria-labelledby={`${page}-heading`} data-texts-page={page}>
      <div className="flex items-start gap-4">
        <div className="min-w-0">
          <h1 id={`${page}-heading`} className="text-[22px] leading-[1.3] font-semibold tracking-[-0.015em]">{title}</h1>
          <p className="mt-1 text-muted-foreground">{sub}</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          {data && <span className="text-[12px] text-muted-foreground tabular-nums" data-texts-refreshed>
            {reading ? "Reading the files" : `refreshed ${clock(data.at)}`}
          </span>}
          <Button variant="ghost" onClick={() => setRefreshes((value) => value + 1)} disabled={reading} data-texts-refresh>
            <RefreshCw aria-hidden />Refresh
          </Button>
        </div>
      </div>
      {!data ? <Loading error={state.error} inline /> : (
        <>
          <div className="mt-7 max-w-[560px]">
            <Input value={find} onChange={(event) => setFind(event.target.value)} placeholder="Find a word" aria-label="Find a word" data-texts-find />
          </div>
          {groups.length ? (
            <div className="mt-8 grid items-start gap-8 lg:grid-cols-[210px_minmax(0,1fr)] lg:gap-12">
              <nav aria-label="Text groups" className="lg:sticky lg:top-20" data-texts-index>
                <ol className="space-y-0.5">
                  {groups.map(({ group }) => (
                    <li key={group.id}>
                      <button type="button" aria-current={active === group.id ? "location" : undefined}
                        className={cn("w-full rounded-[6px] px-2.5 py-1.5 text-left text-[13px] text-muted-foreground hover:bg-card hover:text-foreground",
                          active === group.id && "bg-muted text-foreground")}
                        onClick={() => document.querySelector(`[data-texts-page="${page}"] [data-texts-group="${group.id}"]`)?.scrollIntoView({ block: "start" })}>
                        {group.title}
                      </button>
                    </li>
                  ))}
                </ol>
              </nav>
              <div className="min-w-0 space-y-12">
                {groups.map(({ group, entries, allEntries }) => (
                  <Group key={group.id} group={group} entries={entries} allEntries={allEntries} open={open} partsOpen={partsOpen}
                    toggle={toggle} toggleParts={toggleParts} />
                ))}
              </div>
            </div>
          ) : <p className="mt-8 text-muted-foreground">No text holds this word.</p>}
        </>
      )}
    </section>
  );
}

function Group({ group, entries, allEntries, open, partsOpen, toggle, toggleParts }: {
  group: TextGroup; entries: TextEntry[]; allEntries: TextEntry[]; open: Set<string>; partsOpen: Set<string>;
  toggle: (id: string) => void; toggleParts: (id: string) => void;
}) {
  const visible = new Set(entries.map((entry) => entry.id));
  const main = allEntries.filter((entry) => !entry.parent);
  const children = new Map<string, TextEntry[]>();
  for (const entry of allEntries) if (entry.parent) children.set(entry.parent, [...children.get(entry.parent) ?? [], entry]);
  return (
    <section className="scroll-mt-20" aria-labelledby={`texts-group-${group.id}`} data-texts-group={group.id} data-texts-step={group.step}>
      <h2 id={`texts-group-${group.id}`} className="text-[17px] font-semibold tracking-[-0.01em]">{group.title}</h2>
      <p className="mt-1 text-muted-foreground">{group.decides}</p>
      <div className="mt-4 border-t border-line-strong">
        {main.map((entry) => {
          const parts = (children.get(entry.id) ?? []).filter((part) => visible.has(part.id));
          return (
            <div key={entry.id}>
              {visible.has(entry.id) && <Entry entry={entry} expanded={open.has(entry.id)} toggle={() => toggle(entry.id)} />}
              {!!parts.length && <Parts parent={entry.id} entries={parts} expanded={partsOpen.has(entry.id)} toggle={() => toggleParts(entry.id)}
                open={open} toggleEntry={toggle} />}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Parts({ parent, entries, expanded, toggle, open, toggleEntry }: {
  parent: string; entries: TextEntry[]; expanded: boolean; toggle: () => void; open: Set<string>; toggleEntry: (id: string) => void;
}) {
  return (
    <div className="border-b border-line pl-6" data-texts-parts={parent}>
      <button type="button" className="flex min-h-10 w-full items-center gap-2 py-2 text-left text-[13px] text-muted-foreground hover:text-foreground"
        aria-expanded={expanded} onClick={toggle}>
        <span aria-hidden className="w-3 text-[10px]">{expanded ? "▼" : "▶"}</span>
        <span>Its parts ({entries.length})</span>
      </button>
      {expanded && <div className="border-t border-line">
        {entries.map((entry) => <Entry key={entry.id} entry={entry} expanded={open.has(entry.id)} toggle={() => toggleEntry(entry.id)} nested />)}
      </div>}
    </div>
  );
}

function Entry({ entry, expanded, toggle, nested = false }: { entry: TextEntry; expanded: boolean; toggle: () => void; nested?: boolean }) {
  return (
    <article className={cn("border-b border-line", nested && "pl-5")} data-texts-entry={entry.id} data-texts-kind={entry.kind}
      data-texts-missing={entry.missing ? "" : undefined}>
      <button type="button" className="w-full py-3 text-left" aria-expanded={expanded} onClick={toggle}>
        <span className="grid items-start gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(220px,1fr)]">
          <span className="flex min-w-0 items-start gap-2 font-medium">
            <span aria-hidden className="mt-[3px] w-3 shrink-0 text-[10px] text-muted-foreground">{expanded ? "▼" : "▶"}</span>
            <span>{entry.title}</span>
          </span>
          {entry.path && <span className="font-mono text-[12px] break-all text-muted-foreground select-all sm:text-right" data-texts-path>{entry.path}</span>}
        </span>
        <span className="mt-1.5 block pl-5 text-[12px] leading-[1.55] text-muted-foreground" data-texts-reach>
          <span className="block">{entry.readBy}</span>
          <span className="block">{entry.reaches}</span>
        </span>
        {entry.note && <span className="mt-1 block pl-5 text-[12px] leading-[1.55] text-muted-foreground" data-texts-note>{entry.note}</span>}
        {entry.missing && <span className="mt-1 block pl-5 text-[12px] text-muted-foreground">not found</span>}
      </button>
      {expanded && !entry.missing && <Text entry={entry} />}
    </article>
  );
}

const BOX = "mb-4 overflow-x-auto rounded-[8px] border border-line bg-card p-4 font-mono text-[12px] leading-[1.6] text-foreground";

// The whole text, with no cut. A code text gets a line number on each line.
function Text({ entry }: { entry: TextEntry }) {
  if (entry.kind !== "code") return <pre className={cn(BOX, "whitespace-pre-wrap break-words")} data-texts-text>{entry.text}</pre>;
  const lines = entry.text.replace(/\n$/, "").split("\n");
  const width = `${String(lines.length).length}ch`;
  return (
    <pre className={BOX} data-texts-text>
      {lines.map((line, index) => (
        <span key={index} className="flex">
          <span aria-hidden className="shrink-0 pr-4 text-right text-faint select-none" style={{ minWidth: `calc(${width} + 1rem)` }}>{index + 1}</span>
          <span className="min-w-0 whitespace-pre-wrap break-words">{line || " "}</span>
        </span>
      ))}
    </pre>
  );
}
