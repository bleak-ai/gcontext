import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { Client } from "../server/contract.ts";
import { answerJson } from "./workspace.tsx";

type ClientStep = NonNullable<Client["steps"]>[number];

// The steps of a client (steps of clients/<id>/client.json, src/gateway/agents/clients.ts): what a person does where the
// agent runs, for example in a terminal and in Claude Code, as numbered steps with a Copy button for each command.
// The page fills <server>; the server fills <name>.
// A step with the blank <agent> gets a name field above the steps. It fills only that blank: it sends nothing and
// registers nothing, because the agent registers itself. An empty field fills the blank with the name of the
// placeholder, so no step keeps <agent>.
// A step with list shows the waiting list of the client: the
// page asks the list address every 2 seconds. Each item gets an agent name field (the machine and the folder name),
// Connect to <handbook>, which registers the agent with the project folder (POST /agents/<handbook>), and a quiet
// Ignore, which posts the folder to the ignore address. No step shows as done before a Connect: an item can be another
// project of the same machine, and a step such as the plugin install is done in each project folder.
// The list is for the whole server, so a folder that asked
// before this page opened (more than one minute before, on the clock of the server) shows under one folded line with a
// quiet Connect; a folder that asked after shows open (item 4).

// Copy copies the command only. A page on a plain http address of another host has no clipboard API: the text is
// copied through a hidden field then.
export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const field = document.createElement("textarea");
    field.value = text;
    document.body.append(field);
    try {
      field.select();
      return document.execCommand("copy");
    } catch { return false; }
    finally { field.remove(); }
  }
}

export function useSetupCopy(text: string) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  const attempt = useRef(0);
  const [copying, setCopying] = useState(false);
  useEffect(() => {
    setStatus("idle");
    return () => {
      attempt.current++;
      window.clearTimeout(timer.current);
    };
  }, [text]);
  const copy = async () => {
    if (copying) return;
    setCopying(true);
    const current = ++attempt.current;
    window.clearTimeout(timer.current);
    setStatus("idle");
    const ok = await copyText(text);
    setCopying(false);
    if (current !== attempt.current) return;
    setStatus(ok ? "copied" : "failed");
    if (ok) timer.current = window.setTimeout(() => setStatus("idle"), 1200);
  };
  return { status, copying, copy };
}
export function Command({ text }: { text: string }) {
  const { status, copying, copy } = useSetupCopy(text);
  return <div className="conn-cmd"><code data-command>{text}</code><button type="button" className="conn-copy" disabled={copying} onClick={(event) => { event.stopPropagation(); void copy(); }}>{status === "copied" ? "Copied" : "Copy"}</button>
    {status === "failed" && <span role="alert">Copy failed. Select the text to copy it.</span>}</div>;
}

// A text of a client file: a part in backticks shows as code.
export const Coded = ({ text }: { text: string }) => <>{text.split("`").map((part, i) => i % 2 ? <code key={i}>{part}</code> : part)}</>;

// The agent ID of a typed name, as the server takes it: letters, digits, ".", "_", and "-". MacBook Air gives macbook-air.
export const agentOf = (typed: string) => typed.toLowerCase().normalize("NFKD").replace(/[^a-z0-9._-]+/g, "-").replace(/^[-.]+|-+$/g, "").slice(0, 64).replace(/[-.]+$/, "");

// The command of a client to copy, with <server> filled. A command with the blank <agent>, for example the register and
// the test send of curl, gets a name field above it, which fills the blank: it sends nothing, the command registers the
// agent. An empty field fills the blank with the name that the field shows in grey.
const SCRIPT_NAME = "my-script";
export function NamedCommand({ command, server }: { command: string; server: string }) {
  const [typed, setTyped] = useState("");
  const id = useId();
  const agent = agentOf(typed) || SCRIPT_NAME;
  const text = command.replaceAll("<server>", server).replaceAll("<agent>", agent);
  return <div className="conn-named" data-named-command="">
    {command.includes("<agent>") && <div className="conn-add-form">
      <label className="note" htmlFor={id}>Name of the agent</label>
      <input id={id} value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={SCRIPT_NAME} spellCheck={false} data-command-agent="" />
      {typed.trim() && agentOf(typed) !== typed.trim() && <span className="note" data-agent-id="">ID {agent}</span>}
    </div>}
    <Command text={text} />
  </div>;
}

// One item of a waiting list (the list address of a step).
export type WaitingItem = { project: string; machine: string; first?: string; last: string };
// A path in a home folder starts with ~, also a path on the machine of an agent.
export const short = (path: string) => path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
// The agent name that the page proposes for an item: the machine and the folder name, cut to the name rules.
export const proposedAgent = (item: WaitingItem) => agentOf(`${item.machine || "agent"}-${item.project.split("/").filter(Boolean).pop() ?? "project"}`) || "agent";
// How long ago, in words: 8 seconds ago, 3 minutes ago, 2 days ago.
export function ago(iso: string, now = Date.now()): string {
  const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  const unit = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"} ago`;
  if (!Number.isFinite(seconds)) return "some time ago";
  if (seconds < 60) return unit(seconds, "second");
  if (seconds < 3600) return unit(Math.floor(seconds / 60), "minute");
  if (seconds < 86400) return unit(Math.floor(seconds / 3600), "hour");
  return unit(Math.floor(seconds / 86400), "day");
}

const POLL_EVERY = 2000;
// A folder whose last ask came this long before the page opened still counts as new: the plugin writes the last time of
// an entry again only after one minute (TOUCH_AFTER of clients/claude-code/waiting.ts), so a session that starts just
// after the page opened may keep an older time.
const FRESH_BEFORE = 60_000;
type Waiting = { items: WaitingItem[] | null; error: string | null; again: () => void; opened?: string };
// The waiting list of a list address, asked every 2 seconds while the steps show. again: ask now. opened: the time of the
// first answer, on the clock of the server ("now" of the answer), else of the page.
function useWaiting(address: string | undefined): Waiting {
  const [items, setItems] = useState<WaitingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opened, setOpened] = useState<string | undefined>(undefined);
  const [round, setRound] = useState(0);
  useEffect(() => {
    if (!address) return;
    let live = true, timer = 0;
    const ask = async () => {
      try {
        const value = await answerJson<{ waiting?: WaitingItem[]; now?: string }>(await fetch(address, { cache: "no-store" }), "The list did not answer.");
        if (live) {
          setItems(Array.isArray(value.waiting) ? value.waiting : []); setError(null);
          setOpened((first) => first ?? (typeof value.now === "string" && Number.isFinite(Date.parse(value.now)) ? value.now : new Date().toISOString()));
        }
      } catch (failure) { if (live) setError(failure instanceof Error ? failure.message : String(failure)); }
      if (live) timer = window.setTimeout(() => void ask(), POLL_EVERY);
    };
    void ask();
    return () => { live = false; window.clearTimeout(timer); };
  }, [address, round]);
  return { items, error, opened, again: useCallback(() => setRound((n) => n + 1), []) };
}

// One item of the waiting list: the folder, the machine and the time, the agent name, Connect, and Ignore. quiet: a
// folder that asked before the page opened. It needs a name field only if its proposed name is taken.
function Found({ item, clientId, clientName, handbook, records, taken, ignoreAddress, connected, changed, quiet = false }: {
  item: WaitingItem; clientId: string; clientName: string; handbook: string; records: boolean; taken: string[]; ignoreAddress?: string;
  connected?: (agent: string, project: string) => void; changed: () => void; quiet?: boolean;
}) {
  const proposed = proposedAgent(item);
  const [typed, setTyped] = useState(proposed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = useId();
  const agent = agentOf(typed);
  const connect = async () => {
    if (!agent) { setError("Give the agent a name: letters, digits, \".\", \"_\", and \"-\"."); return; }
    if (taken.includes(agent)) { setError(`The handbook has an agent ${agent} already. Give another name.`); return; }
    setBusy(true);
    setError(null);
    try {
      await answerJson(await fetch(`/agents/${encodeURIComponent(handbook)}`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: agent, label: agent, client: clientId, does: "both", ...(records && { project: item.project }) }) }), "The connect failed.");
      changed();
      connected?.(agent, item.project);
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  };
  const ignore = async () => {
    if (!ignoreAddress) return;
    setBusy(true);
    setError(null);
    try {
      await answerJson(await fetch(ignoreAddress, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ project: item.project }) }), "The ignore failed.");
      changed();
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  };
  return <div className={`conn-found${quiet ? " older" : ""}`} data-found={item.project} data-older={quiet ? "" : undefined}>
    <div className="row">
      <div className="what"><b>{short(item.project)}</b><div>{clientName} on {item.machine || "an unknown machine"} · opened {ago(item.last)} · not connected</div></div>
      <div className="buttons">
        <button type="button" className={quiet ? "conn-act" : "conn-act main"} disabled={busy} onClick={() => void connect()} data-connect="">{quiet ? "Connect" : `Connect to ${handbook}`}</button>
        {ignoreAddress && <button type="button" className="conn-quiet" disabled={busy} onClick={() => void ignore()} data-ignore="">Ignore</button>}
      </div>
    </div>
    {(!quiet || taken.includes(proposed)) && <label htmlFor={id}>Agent name <input id={id} value={typed} onChange={(event) => setTyped(event.target.value)} spellCheck={false} data-found-agent="" />
      {typed.trim() && agent !== typed.trim() && <span data-agent-id="">ID {agent || "none"}</span>}</label>}
    {error && <span className="conn-status warn" role="alert">{error}</span>}
  </div>;
}

// client, name: the ID and the name of the client. steps: the steps with <name> filled. handbook: the name of the
// handbook. server: the address for <server>. pageAddress: true when <server> is the address of this page, not
// GCONTEXT_CONNECT_ADDRESS of the server. records: true when the agents of the client send Claude Code records, so
// Connect sends the project folder. taken: the agent IDs of the handbook. connected: Connect registered an agent.
// publicAddress: GCONTEXT_PUBLIC_ADDRESS of the server for the blank <public>, or null: a command that keeps <public>
// shows the line NO_PUBLIC instead.
type StepsProps = {
  client: string; name: string; steps: ClientStep[]; handbook: string; server: string; pageAddress: boolean;
  records?: boolean; taken?: string[]; connected?: (agent: string, project: string) => void; publicAddress?: string | null;
};
// The line of a step whose command needs the public address, on a server with none.
export const NO_PUBLIC = "This server has no public address. Set GCONTEXT_PUBLIC_ADDRESS, GCONTEXT_PUBLIC_PORT, and the login values for gcontext serve, then restart it. See manual/advanced/server.md, The public listener.";
export function ClientSteps(props: StepsProps) {
  const listAt = props.steps.findIndex((step) => step.list);
  const waiting = useWaiting(listAt >= 0 ? props.steps[listAt]!.list : undefined);
  return <StepsView {...props} waiting={waiting} />;
}

// The steps as a plain record, for How it was set up on the card of an agent that is connected: the title, the command
// with its Copy button, and the note of each step, with the blanks filled by fill. A waiting list does not show: the
// agent is connected already.
export function StepsList({ steps, fill }: { steps: ClientStep[]; fill: (text: string) => string }) {
  return <ol className="conn-steps" data-steps-list="">
    {steps.map((step, index) => <li key={index} data-step-number={index + 1}>
      <span className="num" aria-hidden="true">{index + 1}</span>
      <div className="step-line"><b>{step.title}</b></div>
      {step.command && (fill(step.command).includes("<public>") ? <span className="note" data-no-public="">{NO_PUBLIC}</span> : <Command text={fill(step.command)} />)}
      {step.note && <span className="note"><Coded text={fill(step.note)} /></span>}
    </li>)}
  </ol>;
}

// The steps with the waiting list as it is now: items null before the first answer. The proof renders it with items.
export function StepsView({ client, name, steps, handbook, server, pageAddress, records = false, taken = [], connected, waiting, publicAddress = null }: StepsProps & {
  waiting: Waiting;
}) {
  const [typed, setTyped] = useState("");
  const id = useId();
  const placeholder = agentOf(`macbook-${handbook}`) || "macbook";
  const agent = agentOf(typed) || placeholder;
  const fill = (text: string) => { const filled = text.replaceAll("<server>", server).replaceAll("<agent>", agent); return publicAddress ? filled.replaceAll("<public>", publicAddress) : filled; };
  const named = steps.some((step) => `${step.command ?? ""}${step.note ?? ""}`.includes("<agent>"));
  const items = waiting.items ?? [];
  const since = waiting.opened ? Date.parse(waiting.opened) - FRESH_BEFORE : -Infinity;
  const fresh = items.filter((item) => !(Date.parse(item.last) < since)), older = items.filter((item) => Date.parse(item.last) < since);
  const found = (item: WaitingItem, ignore: string | undefined, quiet: boolean) => <Found key={item.project} item={item} clientId={client} clientName={name} handbook={handbook}
    records={records} taken={taken} ignoreAddress={ignore} connected={connected} changed={waiting.again} quiet={quiet} />;
  return <div data-steps={client} onClick={(event) => event.stopPropagation()}>
    {named && <div className="conn-add-form">
      <label className="note" htmlFor={id}>Agent name</label>
      <input id={id} value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={placeholder} spellCheck={false} data-agent-name="" />
      {typed.trim() && agentOf(typed) !== typed.trim() && <span className="note" data-agent-id="">ID {agent}</span>}
    </div>}
    <ol className="conn-steps">
      {steps.map((step, index) => <li key={index} data-step-number={index + 1}>
        <span className="num" aria-hidden="true">{index + 1}</span>
        <div className="step-line"><b>{step.title}</b></div>
        {step.command && (fill(step.command).includes("<public>") ? <span className="note" data-no-public="">{NO_PUBLIC}</span> : <Command text={fill(step.command)} />)}
        {step.note && !step.list && <span className="note"><Coded text={fill(step.note)} /></span>}
        {step.list && <>
          {fresh.length ? <div>{fresh.map((item) => found(item, step.ignore, false))}</div>
            : <div className="conn-waiting" data-waiting="" role="status">{waiting.error
              ? <>The list does not answer: {waiting.error}</>
              : <><span className="conn-spin" aria-hidden="true" />Waiting for {name} in your project. Open a new conversation there.</>}</div>}
          {older.length > 0 && <details className="conn-older" data-older-list="">
            <summary>{older.length === 1 ? "1 other folder has the plugin" : `${older.length} other folders have the plugin`}</summary>
            {older.map((item) => found(item, step.ignore, true))}
          </details>}
        </>}
      </li>)}
    </ol>
    {pageAddress && <p className="conn-line" data-page-address="">This is the address of this page. {name} may reach the server at another address.</p>}
  </div>;
}
