// The small pieces that every page of a project shares: the Dashboard, the page of a session, the Context map, the
// History, and the first screen of a handbook. One form for numbers and dates, one copy of a text for the agent, one
// link with an arrow, one sentence for a part with nothing in it, one error of a page, and one page while it loads.
// Their styles are the page-* rules of inspection.css. A new page takes them from here, so it has the look of the others.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import type { Companion, Workspace } from "../server/contract.js";
import { routeHash } from "./common.tsx";
import { copyText } from "./client-steps.tsx";
import { usePlaceState } from "./keep-place.ts";
import { workspace } from "./workspace.tsx";
import agentLines from "./agent-lines.md?raw";
import sessionWords from "./session-states.md?raw";

type Data = Record<`data-${string}`, string | number | undefined>;

// ---------- numbers and dates ----------

// 1,234 and "1,234 sessions".
export const count = (value: number) => value.toLocaleString("en-US");
export const plural = (value: number, one: string, many: string) => `${count(value)} ${value === 1 ? one : many}`;
const two = (value: number) => String(value).padStart(2, "0");
// The local day and time: "24 Nov, 12:34", "today, 12:34", and the year when it is not this one.
export function reportTime(time: string, now = new Date()): string {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return "";
  const day = at.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(at.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
  return `${at.toDateString() === now.toDateString() ? "today" : day}, ${two(at.getHours())}:${two(at.getMinutes())}`;
}
// The clock today, else the day and the clock, 24 h: "00:04", "14 Dec, 00:04", with the year when it is not this one.
// For a dock line or a list of captures.
export function clockTime(time: string | null | undefined): string | null {
  if (!time) return null;
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return null;
  if (at.toDateString() === new Date().toDateString()) return `${two(at.getHours())}:${two(at.getMinutes())}`;
  return at.toLocaleString("en-GB", { day: "numeric", month: "short", ...(at.getFullYear() !== new Date().getFullYear() && { year: "numeric" }), hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
// A day and a time with the year, for a detail line or a tooltip: "14 Dec 2026, 00:04".
export function fullTime(time: string | number | Date): string {
  const at = new Date(time);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
}
// The local day alone, in the form of reportTime: "today", "24 Nov", and the year when it is not this one. For the head
// of a group of rows by day.
export function reportDay(time: string, now = new Date()): string {
  const at = new Date(time);
  if (Number.isNaN(at.getTime())) return "";
  return at.toDateString() === now.toDateString() ? "today" : at.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(at.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
}
export const message = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

// The name of the folder of the project in the name of a handbook of the local version: local-<folder>-<12 hex>. The
// long name is an ID: no page shows it as the name.
export const shortName = (name: string) => /^local-(.+)-[0-9a-f]{12}$/.exec(name)?.[1] ?? name;

// The count of To do of a handbook: the same count as its row on the home page (catalog, pendingRow). It reads again
// when stamp changes. null: not read, or no handbook of this name.
export function useHandbookTodo(name: string | null, stamp?: string): number | null {
  const [todo, setTodo] = useState<number | null>(null);
  useEffect(() => {
    if (!name) return;
    let live = true;
    workspace<Workspace>("catalog").then((catalog) => { if (live) setTodo(catalog.instances.find((item) => item.name === name)?.todo ?? null); }, () => undefined);
    return () => { live = false; };
  }, [name, stamp]);
  return todo;
}

// ---------- a phone ----------

// A phone: a window of 560 px or less, the last step of the page-* rules. There a list shows fewer rows at first, and a
// part that is not the point of the page is closed (Fold). Why: the Dashboard was 4,200 px long on a phone. Everything
// stays one tap away. A render with no window (a proof) is never a phone.
export const PHONE = "(max-width: 560px)";
const media = () => typeof window !== "undefined" && typeof window.matchMedia === "function" ? window.matchMedia(PHONE) : null;
export function usePhone(): boolean {
  const [phone, setPhone] = useState(() => media()?.matches ?? false);
  useEffect(() => {
    const query = media();
    if (!query) return;
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}
// A part that a phone shows closed at first: its name is the handle, with the arrow of a closed part, and the part
// opens in its place. In a wider window the part is always open and its name is a plain head. place: the name of the
// part on its page (keep-place.ts), so a part that the person opened is open again on the way back. right: the words or
// the link at the right of the head.
export function Fold({ id, title, place, right, children }: { id?: string; title: ReactNode; place: string; right?: ReactNode; children: ReactNode }) {
  const phone = usePhone(), [open, setOpen] = usePlaceState(`fold ${place}`, false);
  if (!phone) return <><div className="page-head"><h2 id={id}>{title}</h2>{right}</div>{children}</>;
  return <><div className="page-head" data-fold={open ? "open" : "closed"}><h2 id={id}><button type="button" className="page-fold" aria-expanded={open} onClick={() => setOpen(!open)}>{title}</button></h2>{right}</div>{open && children}</>;
}

// ---------- the copy of a text for the agent ----------

// The sentences for the agent live in agent-lines.md, one part for each, with {{...}} blanks.
const LINES = new Map(Array.from(agentLines.matchAll(/^## ([\w-]+)\n([\s\S]*?)(?=\n## |\s*(?![\s\S]))/gm), (match) => [match[1]!, match[2]!.trim()] as const));
export function agentLine(name: string, blanks: Record<string, string> = {}): string {
  const text = LINES.get(name);
  if (!text) throw new Error(`No sentence ${name} in agent-lines.md.`);
  return text.replace(/\{\{(\w+)\}\}/g, (all, blank: string) => blanks[blank] ?? all);
}

// A copy to the clipboard. copied goes after 6 seconds. failed: the browser refused, and the page says so.
export type Copying = { copied: boolean; failed: boolean; copy: () => Promise<void> };
export function useCopy(text: string, done?: () => void): Copying {
  const [state, setState] = useState<"" | "copied" | "failed">(""), timer = useRef<number | undefined>(undefined);
  const attempt = useRef(0);
  useEffect(() => {
    setState("");
    return () => {
      attempt.current++;
      window.clearTimeout(timer.current);
    };
  }, [text]);
  const copy = async () => {
    const current = ++attempt.current;
    window.clearTimeout(timer.current);
    setState("");
    const next = await copyText(text) ? "copied" : "failed";
    if (current !== attempt.current) return;
    if (next === "copied") done?.();
    setState(next);
    timer.current = window.setTimeout(() => setState(""), next === "copied" ? 6000 : 9000);
  };
  return { copied: state === "copied", failed: state === "failed", copy };
}
// A sentence for the agent with its copy button, in place of a command for the person. main: the copy is the main
// action of its page.
export function CopyLine({ text, main = false, button = {}, ...data }: { text: string; main?: boolean; button?: Data } & Data) {
  const { copied, failed, copy } = useCopy(text);
  return <div className="page-copy" {...data}><code>{text}</code><button type="button" className={main ? "page-main-act" : "page-act"} onClick={() => void copy()} {...button}>{copied ? "Copied" : "Copy for your agent"}</button>
    {failed && <p className="page-problem" role="alert">The browser did not allow the copy. Select the sentence and copy it by hand.</p>}</div>;
}

// ---------- a companion tool that is not on this machine ----------

// The sentence that installs the missing companion tools, for the agent of the person (the READMEs of the tools). Only
// show-context missing gives the words of the page of a session (INSTALL of session-page.tsx).
export function installLine(missing: Companion[] = []): string {
  const health = missing.includes("context-health"), show = missing.includes("show-context");
  if (health && show) return agentLine("install-both");
  return agentLine("install-one", { tool: show ? "show-context" : "context-health" });
}
// What needs context-health, and the sentence for the agent. It is shown only when context-health is missing, so
// context-health is always named. show-context is named too when it is missing as well. list: the words of the list of
// projects, which first say what a score is, and the copy is not the main action there (the rows are). Else the words
// of a page of a project. The page reads again by itself (useAgain), so the words can promise the numbers with no reload.
export function ToolMissing({ missing = [], list = false, ...data }: { missing?: Companion[]; list?: boolean } & Data) {
  const both = missing.includes("show-context"), subject = list ? "The scores need" : "This page needs";
  return <div className="page-tool" {...data}>
    <p>{list && "Each project gets a score from 0 to 100 for how well your agent finds what it needs in its files. "}{both ? `${subject} context-health, and the page of a session needs show-context. Neither is on this Mac yet. To add them, give this sentence to your agent.`
      : `${subject} context-health, which is not on this Mac yet. To add it, give this sentence to your agent.`} {list ? "The scores show here when it is done." : "The numbers show here when it is done."}</p>
    <CopyLine text={installLine(both ? ["context-health", "show-context"] : ["context-health"])} main={!list} button={{ "data-tool-copy": "" }} />
  </div>;
}
// A page that waits for a tool reads again by itself: every 30 s and when the window gets the focus, as the list of
// projects does. on: the page waits.
export function useAgain(on: boolean, read: () => unknown) {
  const latest = useRef(read);
  latest.current = read;
  useEffect(() => {
    if (!on) return;
    const again = () => { if (document.visibilityState !== "hidden") void latest.current(); };
    const timer = window.setInterval(again, 30000);
    window.addEventListener("focus", again);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", again); };
  }, [on]);
}

// ---------- links, empty parts, errors, loading ----------

// A way to another page: quiet words, and an arrow that moves on hover.
export function ArrowLink({ href, children, ...data }: { href: string; children: ReactNode } & Data) {
  return <a className="page-link" href={href} {...data}>{children}<ArrowRight size={14} aria-hidden="true" /></a>;
}
export const AllProjects = () => <ArrowLink href={routeHash({ screen: "instances" })}>All projects</ArrowLink>;

// The marks of a row are one family of three, with one meaning each:
// - a green dot (page-mark): the session is in the score. The line over the list says so one time.
// - a word in warn (Word, tone warn): more than usual, so look at it: a heavy session, a heavy read, a file that
//   loads and was never needed.
// - a calm word (Word): a state or a kind, said one time: Not ended yet, context file, a change that names a gone file.
// A mark has no frame and no fill. Why: a dot for heavy looked like the dot of the score, and a framed word looked like a button.
export function Word({ tone, children, ...data }: { tone?: "warn"; children: ReactNode; title?: string } & Data) {
  return <small className="page-word" data-tone={tone} {...data}>{children}</small>;
}
// The word of a session that has not ended, on every page: the word of Review (session-states.md).
export const NOT_ENDED = /^\| open \| (.+?) \|$/m.exec(sessionWords)?.[1] ?? "Not ended yet";

// A part with nothing in it says so in one calm sentence. It never shows an empty frame.
export function Empty({ children, ...data }: { children: ReactNode } & Data) {
  return <p className="page-empty" {...data}>{children}</p>;
}

// An error that a new try can not fix: the project has no report folder, or the address names no project.
export const lasting = (error: string) => /^No report of this project|^Name the project|project name/i.test(error);
// A page that could not open: one sentence, then what the person can do, and the way to all projects. more: what
// comes between them, for example a sentence for the agent.
export function PageError({ children, more, actions, ...data }: { children: ReactNode; more?: ReactNode; actions?: ReactNode } & Data) {
  return <div role="alert" className="page-error" {...data}>
    <p>{children}</p>
    {more}
    <div>{actions}<AllProjects /></div>
  </div>;
}

// A page while it loads: the spinner of the viewer in the center, with no loading text.
export const PageLoading = () => <div className="inspect-loading" role="status" aria-label="Loading"><span className="inspect-spinner" aria-hidden="true" /></div>;

// Results are newest first. Number only labels that would otherwise look identical.
export function distinctResultLabels(labels: string[]) {
  const remaining = new Map<string, number>();
  for (const label of labels) remaining.set(label, (remaining.get(label) ?? 0) + 1);
  const totals = new Map(remaining);
  return labels.map(label => {
    const position = remaining.get(label)!;
    remaining.set(label, position - 1);
    const total = totals.get(label)!;
    return total > 1 ? `${label}, ${position} of ${total}` : label;
  });
}

// ---------- the pieces of the plain shell (handbook/viewer/design/choices/approved/plain-shell.md) ----------
// Their styles are the kit-* rules of app-shell.css. The tables use the class kit-table on a plain <table>, in a
// kit-table-frame that scrolls sideways on a phone.

// A small square word for a status only: Open, Fixed, waiting, Confirmed, Dismissed. tone picks its color. title: a
// tooltip, for a badge that a narrow column shows as a dot.
export const Badge = ({ tone = "plain", title, children, ...data }: { tone?: "plain" | "ok" | "warn" | "bad" | "blue"; title?: string; children: ReactNode } & Data) =>
  <span className="kit-badge" data-tone={tone} title={title} {...data}>{children}</span>;

// Two to four choices side by side, one of them on: a filter or a view of a list.
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<{ value: T; label: ReactNode }>; onChange: (value: T) => void }) {
  return <div className="kit-segmented" role="group" aria-label={label}>
    {options.map((option) => <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>;
}

// One number of a row of numbers: its label, the number, a short note at its right, and a way to more.
export const Metric = ({ label, value, note, more }: { label: ReactNode; value: ReactNode; note?: ReactNode; more?: ReactNode }) =>
  <div className="kit-metric"><div className="kit-metric-label">{label}</div><div className="kit-metric-value"><b>{value}</b>{note && <span>{note}</span>}</div>{more && <div className="kit-metric-more">{more}</div>}</div>;
export const Metrics = ({ children }: { children: ReactNode }) => <div className="kit-metrics">{children}</div>;

// A real side panel at the right of the page, with its title and a Close button. On a phone it is a full page. It is not
// the centered modal of shell.tsx.
export function SidePane({ title, onClose, children, ...data }: { title: ReactNode; onClose: () => void; children: ReactNode } & Data) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return <aside className="kit-side-pane" aria-label={typeof title === "string" ? title : undefined} {...data}>
    <header><h2>{title}</h2><button type="button" className="kit-side-close" onClick={onClose}>Close</button></header>
    <div className="kit-side-body">{children}</div>
  </aside>;
}
