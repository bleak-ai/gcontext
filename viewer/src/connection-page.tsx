import { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, X } from "lucide-react";
import type { AgentAddReply, Client, ConnectionBlock, ConnectionView, CreateReply, HandbookRemoveReply, StartView } from "../server/contract.ts";
import { routeHash } from "./common.tsx";
import { AgentCard, KindMark, PlainCard, Rows, Seen, short } from "./agent-card.tsx";
import { ClientActions } from "./client-actions.tsx";
import { ClientSteps, useSetupCopy, NamedCommand, NO_PUBLIC } from "./client-steps.tsx";
import { useInspectionData } from "./inspection-data.ts";
import { answerJson, workspace } from "./workspace.tsx";

// The Agents tab of a handbook and Start a handbook. The tab of a handbook of Start a handbook shows the Start box first.
// The tab shows one card for each agent (agent-card.tsx),
// and Add agent above the cards. The texts come from the
// client files (clients/<id>/client.json of the repo); the server fills <name> and the agent (viewer/server/connection.ts),
// and the page fills <server>.

// The address of the server in the commands: the setting of the server, else the address of this page. The plain viewer
// has no address for the agents, so the blank stays.
const serverOf = (view: { address: string | null; serve: boolean }) => view.address ?? (view.serve ? window.location.origin : "<server>");
// The line above the command of a client with steps, when its client file has no commandNote.
const OTHER_WAY = "Other way, with gcontext installed on this machine:";

// true: the page registers the agents of the client by name (the action agent-add): a client with actions, or a client
// that declares public, whose agent is a chat on another site.
const addsByName = (client: Client) => !!client.actions?.length || !!client.public;
// Add an agent with a name, for a client with actions or with public: the page registers the agent (the action
// agent-add). For a public client the field starts with claude-app. The name is not a secret: each chat app signs in
// before the door answers (the login of the public listener).
const PUBLIC_DEFAULT = "claude-app";
function AddByName({ instance, client, added }: { instance: string; client: Client; added: (reply: AgentAddReply) => void }) {
  const [label, setLabel] = useState(() => client.public ? PUBLIC_DEFAULT : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `agent-name-${client.id}`;
  const add = async () => {
    setBusy(true);
    setError(null);
    try { added(await workspace<AgentAddReply>("agent-add", { instance, client: client.id, label })); setLabel(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  };
  return <form className="conn-add-form" data-add-name={client.id} onSubmit={(event) => { event.preventDefault(); void add(); }}>
    <label className="note" htmlFor={id}>Name of the agent</label>
    <input id={id} value={label} onChange={(event) => setLabel(event.target.value)} placeholder="ChatGPT" />
    <button type="submit" className="conn-act main" disabled={busy || !label.trim()}>Add</button>
    {error && <span className="conn-status warn" role="alert">{error}</span>}
    {client.public && <span className="note" data-public-name="">The name is part of the address of the connector. Each chat app signs in before it can read the handbook.</span>}
  </form>;
}

// Remove handbook, at the bottom of the tab (handbook/server/handbooks/remove.md). DELETE /handbooks/<name> with
// the typed name as confirm deletes the state folder, and the handbook folder when gcontext made it. There is no way
// back, so the dialog says it, and Remove turns on only when the typed name matches.
export function removedLine(reply: HandbookRemoveReply): string {
  return reply.handbook === "deleted" ? `The handbook ${reply.removed} is removed. Its files are deleted.`
    : `The handbook ${reply.removed} is removed. Its handbook folder stays in its place: ${reply.handbookPath}`;
}

// folder: the handbook folder of a handbook of the local version. Remove there deletes the state folder of the project
// (its sessions, captures, proposals, and settings) and keeps the handbook folder, which is in the project
// (src/gateway/server/handbook-remove.ts), so the words say that. gcontext serve keeps its words.
const localGone = (folder: string) => <>gcontext forgets this project on this Mac: its sessions, captures, proposals, and settings. The handbook folder stays in your project: <code>{folder}</code>. There is no way back.</>;
// The dialog: what goes, the connected agents with their project folders, and the name field. agents: the agent blocks
// of the Connection view.
export function RemoveHandbookForm({ instance, agents, removed, cancel, folder }: { instance: string; agents: ConnectionBlock[]; removed: (reply: HandbookRemoveReply) => void; cancel: () => void; folder?: string }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `remove-handbook-${instance}`;
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      removed(await answerJson<HandbookRemoveReply>(await fetch(`/handbooks/${encodeURIComponent(instance)}`, {
        method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ confirm: typed.trim() }) }), "The remove failed."));
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); setBusy(false); }
  };
  return <form className="conn-remove-form" data-remove-handbook-form={instance} onSubmit={(event) => { event.preventDefault(); if (typed.trim() === instance) void remove(); }}>
    {folder ? <p className="gone">{localGone(folder)}</p> : <>
      <p>The handbook {instance} leaves this server. Its agents stop working: each call gets "No handbook {instance} on this server."</p>
      <p className="gone">Its files are deleted. There is no way back.</p>
    </>}
    {agents.length ? <>
      <p>Remove does not change a project or a chat app. Turn off these agents there:</p>
      <ul data-remove-agents="">{agents.map((block) => <li key={block.key} title={block.where}><b>{block.title}</b> <small>{block.client.name}{block.where ? ` · ${short(block.where)}` : ""}</small>
        {block.client.off && <span className="off" data-agent-off="">{block.client.off.replaceAll("<name>", instance)}</span>}</li>)}</ul>
    </> : <p data-remove-agents="">No agent is connected.</p>}
    <label htmlFor={id}>Type {instance} to confirm</label>
    <input id={id} value={typed} onChange={(event) => setTyped(event.target.value)} autoComplete="off" spellCheck={false} placeholder={instance} />
    <div className="buttons">
      <button type="submit" className="conn-act main" disabled={busy || typed.trim() !== instance}>Remove handbook</button>
      <button type="button" className="conn-act" disabled={busy} onClick={cancel}>Cancel</button>
    </div>
    {error && <p role="alert" className="inspect-error">{error}</p>}
  </form>;
}

export function RemoveHandbook({ instance, agents, removed, folder }: { instance: string; agents: ConnectionBlock[]; removed: (reply: HandbookRemoveReply) => void; folder?: string }) {
  const [open, setOpen] = useState(false);
  return <section className="conn-remove" data-remove-handbook={instance}>
    <h2>Remove handbook</h2>
    {folder ? <p>{localGone(folder)}</p> : <>
      <p>The handbook leaves this server. Its agents stop working.</p>
      <p>Its files are deleted. There is no way back.</p>
    </>}
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild><button type="button" className="conn-act" data-remove-handbook-open="">Remove handbook…</button></Dialog.Trigger>
      <Dialog.Portal><Dialog.Overlay className="inspect-overlay" /><Dialog.Content className="inspect-dialog" aria-describedby={undefined}>
        <header><Dialog.Title>Remove {instance}</Dialog.Title><Dialog.Close className="inspect-icon" aria-label="Close"><X size={18} /></Dialog.Close></header>
        <RemoveHandbookForm instance={instance} agents={agents} removed={removed} cancel={() => setOpen(false)} folder={folder} />
      </Dialog.Content></Dialog.Portal>
    </Dialog.Root>
  </section>;
}

// The setup of a client for a new agent: the name field and Add for a client that the page registers by name, else the
// steps of the client with the waiting list and its command as the other way, else its command. taken: the agent IDs
// of the handbook. connect: Connect of a waiting list registered an agent.
function SetupFor({ instance, client, view, server, added, connect, taken }: {
  instance: string; client: Client; view: ConnectionView; server: string; added: (reply: AgentAddReply) => void; connect: (agent: string, project: string) => void; taken: string[];
}) {
  if (addsByName(client)) return <>
    <AddByName instance={instance} client={client} added={added} />
    {client.public && !view.public && <p className="conn-line" data-no-public="">{NO_PUBLIC}</p>}
  </>;
  return <>
    {!!client.steps?.length && <ClientSteps client={client.id} name={client.name} steps={client.steps} handbook={instance} server={server}
      pageAddress={view.address === null && view.serve} records={client.sessionType === "claude-code-record"} taken={taken} connected={connect} />}
    {client.command && client.steps?.length ? <p className="conn-line" data-command-note="">{client.commandNote ?? OTHER_WAY}</p> : null}
    {client.command && <NamedCommand command={client.command} server={server} />}
  </>;
}

// Add agent: pick the kind (icon, name, one line), see its Read and Write rows, give a name, see the setup steps, and
// Add. picked: the kind at the first render, for the proof that renders the panel on the server.
export function AddAgent({ instance, view, server, added, connect, cancel, picked: first }: {
  instance: string; view: ConnectionView; server: string; added: (reply: AgentAddReply) => void; connect: (agent: string, project: string) => void; cancel: () => void; picked?: string;
}) {
  const [picked, setPicked] = useState<string | null>(first ?? null);
  const client = picked ? view.clients.find((item) => item.id === picked) : undefined;
  const taken = view.blocks.filter((block) => block.state === "agent").map((block) => block.key.slice("agent:".length));
  return <div className="conn-panel" data-add-agent="">
    <div className="conn-panel-head"><h3>Add agent</h3><button type="button" className="conn-quiet" onClick={cancel} data-add-cancel="">Cancel</button></div>
    <h4>1. What kind of agent?</h4>
    <div className="conn-kinds">
      {view.clients.map((item) => <button type="button" key={item.id} className="conn-kind" aria-pressed={picked === item.id} data-card={item.id}
        onClick={() => setPicked(picked === item.id ? null : item.id)}>
        <KindMark mark={item.mark} /><b>{item.name}</b><span>{item.line ?? item.sentences}</span>
      </button>)}
    </div>
    {client && <div key={client.id} data-client={client.id}>
      <h4>2. How it works</h4>
      <Rows read={client.read} write={client.write} seen={false} />
      <h4>{addsByName(client) ? "3. Name" : "3. Set it up"}</h4>
      <SetupFor instance={instance} client={client} view={view} server={server} added={added} connect={connect} taken={taken} />
    </div>}
  </div>;
}

// The line on the first agent card of a client whose setup block went away.
export const setupHint = (client: string) => `The setup of ${client} is now in the menu of this card, How it was set up. Add agent sets up one more.`;

// removed: after Remove handbook, the page goes to the list of handbooks with one line. sessions: the address of
// Sessions of the handbook, for the line after a send.
// agent: the agent of the address (a link from the header of a session): its card scrolls into view once.
// folder: the handbook folder of a handbook of the local version, for its own words (Remove, the inbox card).
// inbox: on a local handbook, the folder where gcontext keeps the sessions of the agents, for the card that says so.
export function ConnectionPage({ instance, version, removed, sessions, agent, folder, inbox }: { instance: string; version: number; removed: (reply: HandbookRemoveReply) => void; sessions?: string; agent?: string; folder?: string; inbox?: string }) {
  // A closed Test reads the view again, so the tab shows the calls of the test.
  const [round, setRound] = useState(0);
  const state = useInspectionData(`connection:${instance}`, `${version}:${round}`, () => workspace<ConnectionView>("connection", { instance }));
  const [adding, setAdding] = useState(false);
  const [testing, setTesting] = useState<string | null>(null);
  // The project folder of the agent that Connect of a waiting list just registered, by the key of its block.
  const [connected, setConnected] = useState<{ key: string; project: string } | null>(null);
  // The card of the agent that Add agent just registered: a card with steps (a public client) opens How it was set up.
  const [fresh, setFresh] = useState<string | null>(null);
  useEffect(() => { setTesting(null); setConnected(null); setAdding(false); setFresh(null); }, [instance]);
  const view = state.data;
  const server = view ? serverOf(view) : "<server>";
  const again = () => setRound((n) => n + 1);
  const added = (reply: AgentAddReply) => { setAdding(false); setFresh(`agent:${reply.agent}`); again(); };
  // Connect of a waiting list: the card shows, and its Test opens.
  const connect = (agent: string, project: string) => { setAdding(false); setConnected({ key: `agent:${agent}`, project }); setTesting(`agent:${agent}`); again(); };
  const taken = (view?.blocks ?? []).filter((block) => block.state === "agent").map((block) => block.key.slice("agent:".length));
  // The first agent of a client that the person picked at New handbook: the setup block of the client goes away, so the
  // card of that agent says once where the setup went. hinted: the clients whose waiting block went away on this page.
  const waitingBefore = useRef<Set<string> | null>(null);
  const [hinted, setHinted] = useState<Set<string>>(new Set());
  useEffect(() => { waitingBefore.current = null; setHinted(new Set()); }, [instance]);
  useEffect(() => {
    if (!view) return;
    const waitingNow = new Set(view.blocks.filter((block) => block.state === "waiting").map((block) => block.client.id));
    const gone = [...(waitingBefore.current ?? [])].filter((id) => !waitingNow.has(id) && view.blocks.some((block) => block.state === "agent" && block.client.id === id));
    if (gone.length) setHinted((now) => new Set([...now, ...gone]));
    waitingBefore.current = waitingNow;
  }, [view]);
  // A new card (Add agent, Connect of a waiting list) scrolls into view once.
  const shownCard = useRef<string | null>(null);
  const target = connected?.key ?? fresh ?? (agent ? `agent:${agent}` : null);
  useEffect(() => {
    if (!view || !target || shownCard.current === target) return;
    const card = Array.from(document.querySelectorAll<HTMLElement>("[data-block]")).find((item) => item.dataset.block === target);
    if (!card) return;
    shownCard.current = target;
    card.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
  }, [view, target]);
  const firstOf = (block: ConnectionBlock) => view?.blocks.find((item) => item.state === "agent" && item.client.id === block.client.id)?.key === block.key;
  return <section className="inspect-connection" data-connection={instance}>
    <div className="conn-agents-head"><h1>Agents</h1>
      {view && <button type="button" className="conn-act main" aria-expanded={adding} data-add-open="" onClick={() => setAdding(!adding)}>Add agent</button>}</div>
    {state.error && <div role="alert" className="inspect-error-block"><p>{state.error}</p><button type="button" onClick={again}>Try again</button></div>}
    {!view ? !state.error && <div className="inspect-loading" role="status" aria-label="Loading"><span className="inspect-spinner" aria-hidden="true" /></div>
      : <>
        <StartBox instance={instance} server={server} changed={again} />
        {adding && <AddAgent instance={instance} view={view} server={server} added={added} connect={connect} cancel={() => setAdding(false)} />}
        {view.lines.map((line) => <p key={line.text} className="conn-line" title={line.detail} data-line>{line.text}</p>)}
        <div className="conn-agent-list">
          {view.blocks.map((block) => {
            if (block.state === "agent") return <AgentCard key={block.key} instance={instance} block={block} client={view.clients.find((client) => client.id === block.client.id)}
              server={server} publicAddress={view.public} testing={testing === block.key} connected={connected?.key === block.key ? connected.project : undefined}
              test={() => { setConnected(null); setTesting(block.key); }} endTest={() => { setTesting(null); setConnected(null); again(); }} changed={again}
              initial={fresh === block.key && block.steps ? { setup: true } : undefined} sessions={sessions}
              hint={hinted.has(block.client.id) && firstOf(block) ? setupHint(block.client.name) : undefined} />;
            const client = block.state === "waiting" ? view.clients.find((item) => item.id === block.client.id) : undefined;
            if (client) return <PlainCard key={block.key} block={block} line="No agent yet. Set it up here.">
              <SetupFor instance={instance} client={client} view={view} server={server} added={added} connect={connect} taken={taken} />
            </PlainCard>;
            // On a local handbook the inbox of packages is where gcontext keeps the sessions of the project.
            // The card says where the sessions are, and the time at its right says what it is.
            if (folder && block.client.id === "package-inbox") return <PlainCard key={block.key} block={{ ...block, title: "Sessions on this Mac" }} line="gcontext saves each session of your agents in this project in its own folder on this Mac, not in your project. Each one shows in Review."
              right={block.newest || block.calls[0]?.seen ? <span data-newest="">Newest session <Seen seen={block.calls[0]?.seen ?? { last: block.newest!, from: "file" }} /></span> : undefined}>
              {inbox && <p className="conn-inbox" data-inbox=""><code>{short(inbox)}</code></p>}
              {block.actions && <ClientActions key={block.key} actions={block.actions} evidence={block.evidence} sent={again} sessions={sessions} />}
            </PlainCard>;
            return <PlainCard key={block.key} block={block} line={block.where ? short(block.where) : block.client.sentences}
              right={block.newest || block.calls[0]?.seen ? <Seen seen={block.calls[0]?.seen ?? { last: block.newest!, from: "file" }} /> : undefined}>
              {block.actions && <ClientActions key={block.key} actions={block.actions} evidence={block.evidence} sent={again} sessions={sessions} />}
            </PlainCard>;
          })}
        </div>
        {view.left.map((item) => <p key={item.file} className="conn-line" data-left={item.file}>{item.file} is left out: {item.reason}.</p>)}
        <RemoveHandbook instance={instance} agents={view.blocks.filter((block) => block.state === "agent")} removed={removed} folder={folder} />
      </>}
  </section>;
}

// Start a handbook: one name field and Create. Create makes the
// handbook with no rules (the start empty) for the client that declares start in its client file; the agent of the
// person does the rest from the prompt of the Start box. created: the answer of Create; the page then opens the Agents
// tab of the new handbook.
export function StartHandbookPage({ created }: { created: (reply: CreateReply) => void }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const create = async () => {
    setBusy(true);
    setError(null);
    try { created(await workspace<CreateReply>("handbook-create", { name: name.trim(), start: "empty" })); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); setBusy(false); }
  };
  return <main className="inspect-secondary inspect-new" data-new-handbook>
    <h1>Start a handbook</h1>
    <form className="conn-form" onSubmit={(event) => { event.preventDefault(); if (name.trim() && !busy) void create(); }}>
      <input value={name} disabled={busy} onChange={(event) => { setName(event.target.value); setError(null); }} placeholder="myproject" aria-label="Name" spellCheck={false} />
      <button type="submit" className="conn-create" disabled={busy || !name.trim()}>Create</button>
    </form>
    <p className="conn-new-note" data-new-note="">Makes an empty handbook on this server. No model call. Then you connect your first agent.</p>
    {error && <div role="alert" className="inspect-error-block"><p>{error}</p></div>}
  </main>;
}

// The Start box at the top of the Agents tab of a handbook of Start a handbook: the prompt for the agent with Copy, and
// the checks of the start as a vertical list (the action handbook-start, viewer/server/start.ts). The page asks the
// action every 2 seconds, as the waiting list. The box shows only while a check is open; then the page stops asking.
// changed: a check turned done, so the cards read again.
const START_EVERY = 2000;
export const startOpen = (view: StartView | null) => !!view && view.prompt !== null && view.checks.some((check) => !check.done);
export function StartBox({ instance, server, changed }: { instance: string; server: string; changed: () => void }) {
  const [view, setView] = useState<StartView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = useRef<string | null>(null);
  useEffect(() => {
    let live = true, timer = 0;
    setView(null);
    setError(null);
    done.current = null;
    const ask = async () => {
      let next: StartView | null = null;
      try { next = await workspace<StartView>("handbook-start", { instance, server }); if (live) { setView(next); setError(null); } }
      catch (failure) { if (live) setError(failure instanceof Error ? failure.message : String(failure)); }
      if (!live) return;
      const mark = next ? next.checks.map((check) => check.done ? 1 : 0).join("") : null;
      if (mark !== null && done.current !== null && mark !== done.current) changed();
      if (mark !== null) done.current = mark;
      if (!next || startOpen(next)) timer = window.setTimeout(() => void ask(), START_EVERY);
    };
    void ask();
    return () => { live = false; window.clearTimeout(timer); };
  }, [instance, server]);
  return <>
    {error && <div role="alert" className="inspect-error-block" data-start-error=""><p>{error}</p></div>}
    {view && startOpen(view) && <StartBoxView view={view} />}
  </>;
}

// The box as it is now, for the page and for the proof that renders it on the server.
export function StartBoxView({ view }: { view: StartView }) {
  const { status, copying, copy } = useSetupCopy(view.prompt ?? "");
  const step = view.firstContentStep;
  return <section className="conn-start" data-start-box="">
    <h2>Start</h2>
    <div className="conn-start-cols">
      <div>
        <div className="conn-start-head"><h3>For your agent</h3><button type="button" className="conn-create" disabled={copying} onClick={() => void copy()} data-start-copy="">{status === "copied" ? "Copied" : "Copy"}</button></div>
        <pre data-start-prompt="">{view.prompt}</pre>
        {status === "failed" && <p role="alert">Copy failed. Select the text to copy it.</p>}
      </div>
      <div>
        <div className="conn-start-head"><h3>Checks</h3></div>
        <ol className="conn-start-checks">{view.checks.map((check) => <li key={check.label} className={check.done ? "done" : "wait"} data-check={check.label} data-done={check.done ? "" : undefined}>
          <span className="conn-start-dot" aria-hidden="true">{check.done && <Check size={12} strokeWidth={3} />}</span>{check.label}
          <span className="visually-hidden">{check.done ? ", done" : ", waiting"}</span></li>)}</ol>
        {step && <p className="inspect-note">{step.capture
          ? <a href={routeHash({ screen: "capture", instance: step.traces, dir: step.capture, piece: null, step: null })}>Review the proposal</a>
          : step.proposals > 0
            ? <a href={routeHash({ screen: "instance", instance: step.traces, mode: "sessions" })}>Review proposals in Sessions</a>
            : "In your kickoff chat, ask your agent to write the first handbook file or propose it for review."}</p>}
        {view.kickoffHint && <p className="inspect-note">{view.kickoffHint}</p>}
      </div>
    </div>
  </section>;
}
