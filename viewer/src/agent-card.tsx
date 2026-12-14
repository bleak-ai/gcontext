import { useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Client, ConnectionBlock, ConnectionCall, ConnectionCheck, ConnectionFlow, ConnectionRow, ConnectionView, SeenTime } from "../server/contract.ts";
import { ClientActions, SessionsName } from "./client-actions.tsx";
import { ClientSteps, Coded, Command, StepsList } from "./client-steps.tsx";
import { fullTime, reportTime } from "./page-kit.tsx";
import { answerJson, workspace } from "./workspace.tsx";

// The card of one agent on the Agents tab. The top line: the icon of its kind, the name, and one sentence of
// where it works. Then two hairline rows, the same for every kind: Read and Write, each with what happens, the way it
// happens, and the last time that the server saw the call of the row, or never. No status word: the server sees only
// calls and their times. One quiet menu: How it was set up, Test the connection, Remove agent. Every text of a kind
// comes from its client file (where, read, write, mark of clients/<id>/client.json), through the Connection view
// (viewer/server/connection.ts). The card never checks a client by its name.

const two = (n: number) => String(n).padStart(2, "0");
// A time as every page of a project writes it (reportTime of page-kit.tsx): 11 Nov, 12:40, or today, 12:40. The time
// of the Test: 10:42.
export const when = (iso: string): string => reportTime(iso);
export const clock = (iso: string) => { const date = new Date(iso); return `${two(date.getHours())}:${two(date.getMinutes())}`; };
// A path in a home folder starts with ~, also a path on the machine of an agent.
export const short = (path: string) => path.replace(/^\/(?:Users|home)\/[^/]+(?=\/|$)/, "~");
const seenHint = (seen: SeenTime) => seen.from === "log" ? `${seen.count ?? 1} ${seen.count === 1 ? "call" : "calls"}, last ${fullTime(seen.last)}`
  : `the time of the file, ${fullTime(seen.last)}`;

// What "never" means next to a row: the server has not seen its call yet.
const neverHint = "gcontext has not seen a call of this row yet";

// The time of a call in the Details table, or waiting.
export function Seen({ seen }: { seen?: SeenTime }) {
  if (!seen) return <span className="never">waiting</span>;
  return <span title={seenHint(seen)} data-seen={seen.from}>{when(seen.last)}</span>;
}

// The icon of a kind: the paths of its client file, in the hue of the kind, on a neutral tile. A kind with no mark
// gets a plain ring.
const RING = ["M12 5a7 7 0 1 0 0 14a7 7 0 1 0 0-14z"];
export function KindMark({ mark }: { mark?: Client["mark"] }) {
  return <span className="conn-mark" aria-hidden="true" style={mark?.hue === undefined ? undefined : { color: `oklch(0.78 0.11 ${mark.hue})` }}>
    <svg viewBox="0 0 24 24">{(mark?.paths ?? RING).map((d, i) => <path key={i} d={d} />)}</svg>
  </span>;
}

type Side = "read" | "write";
const SIDES: Array<{ side: Side; label: string; arrow: string; off: string }> = [
  { side: "read", label: "Read", arrow: "←", off: "Does not read the handbook" },
  { side: "write", label: "Write", arrow: "→", off: "Does not write to the handbook" },
];
const Label = ({ label, arrow }: { label: string; arrow: string }) => <span className="lab"><span className="a" aria-hidden="true">{arrow}</span>{label}</span>;

// The two rows. seen: true on a card, so each row shows "last <time>" or "never"; false in Add agent.
// switches: the switches Read and Write of a card. Each row
// then has its switch at the right, after "last <time>". A row that is off shows "Off: <what stops>" and the grey line
// of the client file, else the core line, and no time.
type RowText = { text: string; via: string; seen?: SeenTime };
export type FlowSwitch = { flow: ConnectionFlow; on: boolean; busy: boolean; error: string | null; flip: () => void; label: string };
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
export function Rows({ read, write, seen, switches }: { read?: RowText; write?: RowText; seen: boolean; switches?: Record<Side, FlowSwitch> }) {
  const rows = { read, write };
  return <div className="conn-rw">
    {SIDES.map(({ side, label, arrow, off }) => {
      const flow = switches?.[side];
      if (flow) return <FlowRow key={side} side={side} label={label} arrow={arrow} off={off} flow={flow} />;
      const row = rows[side];
      return <div key={side} className="conn-row" data-row={side}>
        <Label label={label} arrow={arrow} />
        {row ? <span className="txt">{row.text}<span className="via">{row.via}</span></span> : <span className="txt off" data-off="">{off}</span>}
        {seen && row ? row.seen ? <span className="last" data-last={row.seen.last} title={seenHint(row.seen)}>last {when(row.seen.last)}</span>
          : <span className="last never" data-never="" title={neverHint}>never</span> : <span />}
      </div>;
    })}
  </div>;
}

// One row with its switch. The row of the flow when it is on comes from the view also while it is off, so a flip shows
// it at once; its time shows only when it is on.
function FlowRow({ side, label, arrow, off, flow }: { side: Side; label: string; arrow: string; off: string; flow: FlowSwitch }) {
  const row = flow.flow.row;
  return <div className={`conn-row conn-flow${flow.on ? "" : " off"}`} data-row={side} data-flow={flow.on ? "on" : "off"}>
    <Label label={label} arrow={arrow} />
    <span className="txt">
      {flow.on ? row ? <>{row.text}<span className="via">{row.via}</span></> : label
        : <span data-off="">Off: {flow.flow.off?.text ?? lowerFirst(off)}{flow.flow.off?.more && <span className="via">{flow.flow.off.more}</span>}</span>}
      {flow.error && <span className="err" role="alert">{flow.error}</span>}
    </span>
    <span className="side">
      {flow.on && (row?.seen ? <span className="last" data-last={row.seen.last} title={seenHint(row.seen)}>last {when(row.seen.last)}</span>
        : <span className="last never" data-never="" title={neverHint}>never</span>)}
      <button type="button" role="switch" aria-checked={flow.on} aria-label={flow.label} className="conn-switch" disabled={flow.busy} onClick={flow.flip}
        {...{ [`data-${side}-switch`]: flow.on ? "on" : "off" }}><span className="knob" aria-hidden="true" /></button>
    </span>
  </div>;
}

// One flip of a switch Read or Write: show moves the switch at once, then save writes it. A refused save moves the switch
// back and gives the error line under the row. done runs after a save that passed.
export async function flipFlow(was: boolean, save: (on: boolean) => Promise<unknown>, show: (on: boolean, error: string | null) => void, done: () => void): Promise<void> {
  show(!was, null);
  try { await save(!was); done(); }
  catch (failure) { show(was, `Not saved: ${(failure instanceof Error ? failure.message : String(failure)).replace(/\.?$/, ".")} The switch is back in its old position.`); }
}

// The state of the switches Read and Write of a card: a flip moves at once and saves the does of the agent (agent-flow).
// A refused save puts the switch back, with the error under its row.
function useFlows(instance: string, block: ConnectionBlock, changed: () => void): Record<Side, FlowSwitch> | undefined {
  const agent = agentOf(block);
  const savedRead = block.flows?.read.on ?? false, savedWrite = block.flows?.write.on ?? false;
  const [on, setOn] = useState({ read: savedRead, write: savedWrite });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Partial<Record<Side, string>>>({});
  useEffect(() => { setOn({ read: savedRead, write: savedWrite }); }, [savedRead, savedWrite]);
  if (!block.flows) return undefined;
  const flows = block.flows;
  const flip = async (side: Side) => {
    setBusy(true);
    await flipFlow(on[side], (value) => workspace("agent-flow", { instance, agent, flow: side === "read" ? "read" : "send", on: value }), (value, failure) => {
      setOn((now) => ({ ...now, [side]: value }));
      setError((now) => ({ ...now, [side]: failure ?? undefined }));
    }, changed);
    setBusy(false);
  };
  const one = (side: Side, label: string): FlowSwitch => ({ flow: flows[side], on: on[side], busy, error: error[side] ?? null, flip: () => void flip(side), label: `${label} for ${block.title}` });
  return { read: one("read", "Read"), write: one("write", "Write") };
}

// What you allow (item 3): the switches of a card, under a hairline
// and the small label "You allow", apart from the observed rows Read and Write. Each switch has its full name, on or
// off, and one line of what it does. A flip moves at once; a refused save puts the switch back in its old position and
// shows the error under the row. The words of the triggers come from the client file (ready of client.json).

// Where the Undo of a direct change is. One place for the words, so a move of the list changes one line.
export const UNDO_PLACE = "Handbook, Changes";
// The texts of the three switches. Automatic capture names the agent's triggers and the changes it applies.
export const SWITCH_TEXT = {
  automatic: {
    name: "Capture and accept by itself",
    on: (reasons: string[]) => `gcontext reads new messages and uses the handbook rules to decide what to keep. It applies the changes without review. It starts when ${list(reasons.map(startWords))}.`,
    off: "You capture and accept each session in Sessions.",
  },
  changeFiles: {
    name: "Change files directly",
    on: `The agent writes handbook files at once, with no proposal. Each change has an Undo in ${UNDO_PLACE}.`,
    off: "The agent only reads the handbook. Its changes come as proposals.",
  },
  copy: {
    name: "Copy in the project folder",
    on: "A read-only copy of the handbook in the folder gcontext-handbook/ of the project, new at the start and after each answer. gcontext-handbook/CHANGES.md lists the last change.",
    off: "No copy of the handbook in the project folder.",
  },
} as const;
// "a", "a and b", "a, b, and c". word: "or" gives "a or b", "a, b, or c".
export function list(items: string[], word: "and" | "or" = "and"): string {
  if (items.length < 3) return items.join(` ${word} `);
  return `${items.slice(0, -1).join(", ")}, ${word} ${items.at(-1)}`;
}
// The words of a reason of the client after "It starts when": "the conversation ended" reads "the conversation ends".
const startWords = (reason: string) => reason.replace(/^the conversation ended$/, "the conversation ends");

// One switch row: the name with on or off, the line of what it does, the error of a refused save, and the switch.
// blocked: the line of a switch whose flow (Read or Write) is off: the switch goes grey and is disabled, and its saved
// value stays.
// save: the server action that writes the agent file; it throws on a refusal. data: the name of the data attributes of
// the row and the switch, for the proofs. tag: a quiet word after the name in place of on or off (the client of an agent
// in the Change dialog). label: the name of the switch for a screen reader, else the name.
export function SwitchRow({ name, tag, onText, offText, on: saved, save, changed, data, label, blocked }: {
  name: string; tag?: string; onText: string; offText: string; on: boolean; save: (on: boolean) => Promise<unknown>; changed?: () => void; data: string; label?: string; blocked?: string;
}) {
  const [on, setOn] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { setOn(saved); }, [saved]);
  const flip = async () => {
    const was = on;
    setOn(!was);
    setBusy(true);
    setError(null);
    try { await save(!was); changed?.(); }
    catch (failure) { setOn(was); setError(`Not saved: ${(failure instanceof Error ? failure.message : String(failure)).replace(/\.?$/, ".")} The switch is back in its old position.`); }
    finally { setBusy(false); }
  };
  return <div className={`conn-srow${blocked ? " blocked" : ""}`} data-row={data} {...{ [`data-${data}`]: on ? "on" : "off" }} {...(blocked && { "data-blocked": "" })}>
    <span className="txt"><b>{name} <em>{tag ?? (on ? "on" : "off")}</em></b>
      <span className="st">{blocked ?? (on ? onText : offText)}</span>
      {error && <span className="err" role="alert">{error}</span>}</span>
    <button type="button" role="switch" aria-checked={on} aria-label={label ?? name} className="conn-switch" disabled={busy || !!blocked} onClick={() => void flip()} {...{ [`data-${data}-switch`]: on ? "on" : "off" }}>
      <span className="knob" aria-hidden="true" />
    </button>
  </div>;
}

// The lines of a switch that waits for its flow.
export const NEEDS = { read: "Turn on Read to use this.", write: "Turn on Write to use this." } as const;
// The group of a card: the label "You allow" and one row for each switch that the agent has. Nothing when it has none.
// flows: Read and Write on or off, as the card shows them. Capture and accept by itself needs Write; Change files
// directly and Copy in the project folder need Read. No flows: every switch is free.
export function AllowGroup({ instance, block, changed, flows }: { instance: string; block: ConnectionBlock; changed: () => void; flows?: Record<Side, boolean> }) {
  const read = flows && !flows.read ? NEEDS.read : undefined, write = flows && !flows.write ? NEEDS.write : undefined;
  const agent = agentOf(block);
  const save = (action: string) => (on: boolean) => workspace(action, { instance, agent, on });
  if (!block.automatic && !block.changeFiles && !block.copy) return null;
  return <div className="conn-allow" data-allow="">
    <div className="conn-allow-label">You allow</div>
    {block.automatic && <SwitchRow name={SWITCH_TEXT.automatic.name} onText={SWITCH_TEXT.automatic.on(block.automatic.reasons)} offText={SWITCH_TEXT.automatic.off}
      on={block.automatic.on} save={save("agent-automatic")} changed={changed} data="automatic" blocked={write} />}
    {block.changeFiles && <SwitchRow name={SWITCH_TEXT.changeFiles.name} onText={SWITCH_TEXT.changeFiles.on} offText={SWITCH_TEXT.changeFiles.off}
      on={block.changeFiles.on} save={save("agent-change-files")} changed={changed} data="change-files" blocked={read} />}
    {block.copy && <SwitchRow name={SWITCH_TEXT.copy.name} onText={SWITCH_TEXT.copy.on} offText={SWITCH_TEXT.copy.off}
      on={block.copy.on} save={save("agent-copy")} changed={changed} data="copy" blocked={read} />}
  </div>;
}

// The quiet menu of a card. A click outside the menu closes it.
function Menu({ label, open, setOpen, children }: { label: string; open: boolean; setOpen: (open: boolean) => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("mousedown", outside); document.removeEventListener("keydown", escape); };
  }, [open, setOpen]);
  return <div className="conn-menu-wrap" ref={ref}>
    <button type="button" className="conn-menu-btn" aria-label={label} aria-haspopup="menu" aria-expanded={open} data-menu="" onClick={() => setOpen(!open)}>⋯</button>
    {open && <div className="conn-menu" role="menu">{children}</div>}
  </div>;
}

// The Test of an agent, inside its card. The server first checks its own part (connection-check), which also gives the
// start of the test on the clock of the server. A row is done when the server saw its call after the start. A row with
// nothing 60 seconds after the start shows its help; it still turns done when the call comes later. While the test is
// open, the card asks the Connection view every 2 seconds, and it stops when every row came. The view includes the
// calls that wait in memory for the log file.
const LATE_AFTER = 60_000;
const POLL_EVERY = 2000;
type Mark = "wait" | "done" | "stuck";
const agentOf = (block: ConnectionBlock) => block.key.slice("agent:".length);
const rowList = (block: ConnectionBlock) => SIDES.flatMap((item) => block.rows?.[item.side] ? [{ ...item, row: block.rows[item.side]! }] : []);

type TestState = { statusUnavailable?: boolean; check: ConnectionCheck | null; failure: string | null; live: ConnectionBlock; late: boolean };
function useAgentTest(instance: string, block: ConnectionBlock, active: boolean, initial?: ConnectionCheck): TestState {
  const agent = agentOf(block);
  const [check, setCheck] = useState<ConnectionCheck | null>(initial ?? null);
  const [failure, setFailure] = useState<string | null>(null);
  const [live, setLive] = useState(block);
  const [statusUnavailable, setStatusUnavailable] = useState(false);
  const [late, setLate] = useState(false);
  useEffect(() => { setLive(block); }, [block]);
  useEffect(() => {
    if (!active) { setCheck(initial ?? null); setFailure(null); setLate(false); setStatusUnavailable(false); return; }
    let on = true;
    workspace<ConnectionCheck>("connection-check", { instance, agent }).then(
      (value) => { if (on) setCheck(value); },
      (error: unknown) => { if (on) setFailure(error instanceof Error ? error.message : String(error)); });
    return () => { on = false; };
  }, [active, instance, agent, initial]);
  useEffect(() => {
    if (!active || !check) return;
    const timer = window.setTimeout(() => setLate(true), LATE_AFTER);
    return () => window.clearTimeout(timer);
  }, [active, check]);
  const allCame = !!check && rowList(live).every(({ row }) => came(row, check));
  useEffect(() => {
    if (!active || !check || allCame) return;
    let on = true;
    let timer = 0;
    const poll = async () => {
      try {
        const next = (await workspace<ConnectionView>("connection", { instance })).blocks.find((item) => item.key === block.key);
        if (on) {
          setStatusUnavailable(!next);
          if (next) setLive(next);
        }
      } catch { if (on) setStatusUnavailable(true); }
      if (on) timer = window.setTimeout(() => void poll(), POLL_EVERY);
    };
    void poll();
    return () => { on = false; window.clearTimeout(timer); };
  }, [active, check, allCame, instance, block.key]);
  return { check, failure, live, late, statusUnavailable };
}
const came = (row: ConnectionRow, check: ConnectionCheck | null) => !!check && !!row.seen && Date.parse(row.seen.last) > Date.parse(check.now);

// connected: the project folder when Connect of a waiting list opened this test: the line on top says what to do.
export function TestPanel({ block, test, server, connected, sessions, close }: { block: ConnectionBlock; test: TestState; server: string; connected?: string; sessions?: string; close: () => void }) {
  const { check, failure, live, late, statusUnavailable } = test;
  const page = useContext(SessionsName);
  const rows = rowList(live);
  const problems = failure ? [{ reason: failure, detail: undefined }] : (check?.checks ?? []).filter((item) => !item.ok);
  const markOf = (row: ConnectionRow): Mark => came(row, check) ? "done" : check && late && !statusUnavailable ? "stuck" : "wait";
  const allCame = !!check && !problems.length && rows.every(({ row }) => came(row, check));
  const withServer = (text: string) => text.replaceAll("<server>", server);
  // The line on top. The test send of a row with a command writes nothing, and the line says so.
  const note = problems.length ? "The server side has a problem:"
    : allCame ? <>{rows.length > 1 ? "Both came. The connection works now." : "It came. The connection works now."}
      {rows.some(({ row }) => row.testCommand) ? ` The test text did not go into ${page}.`
        : connected && live.rows?.write && sessions && <> Open <a href={sessions}>{page}</a> to see your sessions.</>}</>
    : connected ? `Connected. Open a new ${block.client.name} conversation in ${short(connected)}.`
    : "Do each step. A line turns green when the server sees the call.";
  return <div className="conn-test" data-test={agentOf(block)} data-result={problems.length ? "bad" : allCame ? "ok" : "wait"}>
    <div className="conn-test-head"><b>Test</b><span className="note" role="status">{note}</span>
      <button type="button" className="conn-act" data-test-close="" onClick={close}>{allCame ? "Close" : "Stop"}</button></div>
    {statusUnavailable && !allCame && <p role="status" className="conn-status warn">Could not read the latest calls. Retrying.</p>}
    {!!problems.length && <div className="conn-status warn" role="alert">{problems.map((item) => <div key={item.reason} title={item.detail}>{item.reason}</div>)}</div>}
    <ol className="conn-test-rows">
      {rows.map(({ side, label, arrow, row }) => {
        const mark = markOf(row);
        return <li key={side} className={`conn-test-row ${mark}`} data-test-row={side} data-mark={mark}>
          <Label label={label} arrow={arrow} />
          <span className="txt">{row.test ? <Coded text={withServer(row.test)} /> : row.via}
            {row.testCommand && <Command text={withServer(row.testCommand)} />}
            {mark === "stuck" && row.help && <span className="help"><Coded text={withServer(row.help)} /></span>}</span>
          <span className="state">{mark === "done" ? `✓ came ${clock(row.seen!.last)}` : mark === "stuck" ? "nothing after 1 min"
            : <><span className="conn-spin" aria-hidden="true" />waiting</>}</span>
        </li>;
      })}
    </ol>
  </div>;
}

// The confirm step of Remove, in the card of the agent: DELETE /agents/<name>/<agent> removes its agent file and its log.
// The sessions that it sent stay.
export function RemoveAgent({ instance, block, done, cancel }: { instance: string; block: ConnectionBlock; done: () => void; cancel: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const agent = agentOf(block), page = useContext(SessionsName);
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await answerJson(await fetch(`/agents/${encodeURIComponent(instance)}/${encodeURIComponent(agent)}`, { method: "DELETE" }), "The remove failed.");
      done();
    } catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); setBusy(false); }
  };
  return <div className="conn-confirm" role="group" aria-label={`Remove ${block.title}`} data-remove-confirm={agent}>
    <span>Remove the agent {block.title}? The sessions it sent stay in {page}.</span>
    <button type="button" className="conn-act main" disabled={busy} onClick={() => void remove()}>Remove</button>
    <button type="button" className="conn-act" disabled={busy} onClick={cancel}>Cancel</button>
    {error && <span className="conn-status warn" role="alert">{error}</span>}
  </div>;
}

// The calls of an agent with their addresses and times: the Details of How it was set up, for debugging.
function Details({ calls }: { calls: ConnectionCall[] }) {
  if (!calls.length) return null;
  return <details className="conn-details" data-details="">
    <summary>Details</summary>
    <table className="conn-calls"><tbody>{calls.map((call) => <tr key={`${call.method} ${call.address} ${call.does}`} data-call={call.kind}>
      <td className="m">{call.method}</td><td><code>{call.address}</code></td><td className="what">{call.does}</td><td className="seen"><Seen seen={call.seen} /></td>
    </tr>)}</tbody></table>
  </details>;
}

// How it was set up: the steps of the client with the agent filled (a public client gives them filled in its block),
// the command for an agent that the command set up (gcontext connect), else the steps of the client, else its command, else a line for a client whose steps are on the card. Then the Details.
function Setup({ instance, block, client, server, publicAddress }: { instance: string; block: ConnectionBlock; client?: Client; server: string; publicAddress: string | null }) {
  const agent = agentOf(block);
  const fill = (text: string) => { const value = text.replaceAll("<server>", server).replaceAll("<agent>", agent); return publicAddress ? value.replaceAll("<public>", publicAddress) : value; };
  return <div className="conn-setup" data-setup={agent}>
    <h4>How it was set up</h4>
    {block.steps ? <ClientSteps key={block.key} client={block.client.id} name={block.client.name} steps={block.steps} handbook={instance} server={server} pageAddress={false} publicAddress={publicAddress} />
      : block.byCommand && client?.command ? <><p className="conn-line" data-setup-command="">Set up with this command, in the project folder:</p><Command text={fill(client.command)} /></>
      : client?.steps?.length ? <StepsList steps={client.steps} fill={fill} />
      : client?.command ? <Command text={fill(client.command)} />
      : <p className="conn-line">Nothing to install. The steps on this card are the setup.</p>}
    {block.steps && block.evidence && <p className="conn-line" data-evidence="">This handbook has evidence in its settings.json, so it takes no text: the chat gets no report tool.</p>}
    <Details calls={block.calls} />
  </div>;
}

// initial: the state of the card at the first render, for the proof (tests/e2e/connection.ts) that renders the card
// on the server: the menu open, the setup open, or a test with its start.
export type CardStart = { menu?: boolean; setup?: boolean; check?: ConnectionCheck };
// sessions: the address of Sessions of the handbook, for the line after a send.
// hint: one line under the switches, for the first agent of a client whose setup block went away
// (connection-page.tsx).
export function AgentCard({ instance, block, client, server, publicAddress, testing, connected, test, endTest, changed, initial, sessions, hint }: {
  instance: string; block: ConnectionBlock; client?: Client; server: string; publicAddress: string | null; testing: boolean; connected?: string;
  test: () => void; endTest: () => void; changed: () => void; initial?: CardStart; sessions?: string; hint?: string;
}) {
  const [menu, setMenu] = useState(initial?.menu ?? false);
  const [setup, setSetup] = useState(initial?.setup ?? false);
  const [removing, setRemoving] = useState(false);
  const [first] = useState(initial?.check);
  const state = useAgentTest(instance, block, testing, first);
  const live = testing ? state.live : block;
  const flows = useFlows(instance, block, changed);
  const paused = !!flows && !flows.read.on && !flows.write.on;
  const pick = (then: () => void) => () => { setMenu(false); then(); };
  return <article className="conn-agent" data-block={block.key} data-agent-card={agentOf(block)}>
    <div className="conn-agent-top">
      <KindMark mark={block.client.mark} />
      <div className="conn-agent-id"><h3>{block.title}{block.id && <span className="id" data-agent-id="">{block.id}</span>}{paused && <span className="conn-chip" data-paused="">Paused</span>}</h3>{block.whereLine && <div className="where" data-where="">{block.whereLine}</div>}</div>
      <Menu label={`More for ${block.title}`} open={menu} setOpen={setMenu}>
        <button type="button" role="menuitem" data-menu-item="setup" onClick={pick(() => setSetup(!setup))}>{setup ? "Hide the setup" : "How it was set up"}</button>
        <button type="button" role="menuitem" data-menu-item="test" data-test-open="" onClick={pick(test)}>Test the connection</button>
        <button type="button" role="menuitem" data-menu-item="remove" data-remove-open="" className="danger" onClick={pick(() => setRemoving(true))}>Remove agent</button>
      </Menu>
    </div>
    <Rows read={live.rows?.read} write={live.rows?.write} seen switches={flows && {
      read: { ...flows.read, flow: live.flows?.read ?? flows.read.flow }, write: { ...flows.write, flow: live.flows?.write ?? flows.write.flow } }} />
    <AllowGroup instance={instance} block={block} changed={changed} flows={flows && { read: flows.read.on, write: flows.write.on }} />
    {hint && <p className="conn-line conn-hint" data-setup-hint="">{hint}</p>}
    {testing && <TestPanel block={block} test={state} server={server} connected={connected} sessions={sessions} close={endTest} />}
    {removing && <RemoveAgent instance={instance} block={block} cancel={() => setRemoving(false)} done={() => { setRemoving(false); changed(); }} />}
    {block.actions && <div className="conn-agent-actions"><ClientActions key={block.key} actions={block.actions} evidence={block.evidence} sent={changed} automatic={!!block.automatic?.on} sessions={sessions} /></div>}
    {setup && <Setup instance={instance} block={block} client={client} server={server} publicAddress={publicAddress} />}
  </article>;
}

// The card of a block that is not a registered agent: a client that the person picked at New handbook with no agent
// yet (its setup is the body), or the block of a reader (the package inbox, Claude Code on this machine).
export function PlainCard({ block, line, right, children }: { block: ConnectionBlock; line?: string; right?: ReactNode; children?: ReactNode }) {
  return <article className="conn-agent" data-block={block.key}>
    <div className="conn-agent-top">
      <KindMark mark={block.client.mark} />
      <div className="conn-agent-id"><h3>{block.title}</h3>{line && <div className="where">{line}</div>}</div>
      {right && <span className="last">{right}</span>}
    </div>
    {children && <div className="conn-plain-body">{children}</div>}
  </article>;
}
