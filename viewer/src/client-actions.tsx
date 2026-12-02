import { createContext, useContext, useEffect, useId, useState } from "react";
import type { BlockAction } from "../server/contract.ts";
import { answerJson } from "./workspace.tsx";

// The actions of a client on the block of one of its agents: the one part of
// the template of a client that a client file may add (actions of clients/<id>/client.json, src/gateway/agents/clients.ts).
// Each action is a numbered step. A copy step asks its address and copies the answer; a paste step sends the text of
// its box to its address, as the text send of the conventions does. A step turns to ✓ when it is done. One status line
// says what happened: copied, the copy failed (the text then shows in a field to copy by hand, never "Copied"), the
// warning of a paste that looks like a copied text, and the answer of the send. The server logs the calls, so the
// table of calls under the steps shows them (sent: the page reads the view again). An action with an info address gets
// one line under its step: the page asks the address, and shows the answer.

// The line after a send (the viewer review, 2026-11-15, item 12): where the text went. With Automatic capture on,
// gcontext captures it by itself; else the person opens it in Sessions.
const SENT = "Sent.", SENT_AUTOMATIC = "Sent. gcontext captures it now.";
const COPY_FAILED = "The copy failed. Select the text below, and copy it by hand.";

// A copy to the clipboard of a text that the page asks first. The clipboard item takes the request as a promise, so the
// browser keeps the click of the person for the copy. Without it, the text is written after the request, and then
// through a hidden field. false: every way failed.
async function copyFrom(address: string): Promise<{ ok: boolean; text?: string; error?: string }> {
  const request = fetch(address).then(async (response) => {
    const text = await response.text();
    if (!response.ok) { let error = text; try { error = (JSON.parse(text) as { error?: string }).error ?? text; } catch { /* plain text */ } throw new Error(error || `HTTP ${response.status}`); }
    return text;
  });
  try {
    if (typeof ClipboardItem !== "undefined" && navigator.clipboard?.write) {
      await navigator.clipboard.write([new ClipboardItem({ "text/plain": request.then((text) => new Blob([text], { type: "text/plain" })) })]);
      return { ok: true, text: await request };
    }
  } catch { /* the next way */ }
  let text: string;
  try { text = await request; } catch (error) { return { ok: false, error: error instanceof Error ? error.message : String(error) }; }
  try { await navigator.clipboard.writeText(text); return { ok: true, text }; } catch { /* the hidden field */ }
  const field = document.createElement("textarea");
  field.value = text;
  document.body.append(field);
  field.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  field.remove();
  return { ok, text };
}

// sessions: the line ends with the link to Sessions.
type Status = { tone: "ok" | "warn"; text: string; sessions?: boolean } | null;

// The answer of the info address of an action, as one line. An answer that fails gives no line. round: a new value asks
// the address again, after a send.
function useInfo(address: string | undefined, round: number): string | null {
  const [line, setLine] = useState<string | null>(null);
  useEffect(() => {
    if (!address) { setLine(null); return; }
    let live = true;
    fetch(address).then(async (response) => { const text = (await response.text()).trim(); if (live) setLine(response.ok && text ? text.split("\n")[0]! : null); })
      .catch(() => { if (live) setLine(null); });
    return () => { live = false; };
  }, [address, round]);
  return line;
}

function StepNote({ action, round }: { action: BlockAction; round: number }) {
  const info = useInfo(action.info, round);
  if (!action.note && !info) return null;
  return <span className="note" data-info={info === null ? undefined : ""}>{[action.note, info].filter(Boolean).join(" ")}</span>;
}

// The name of the page with the sessions of a handbook, in a sentence of the Agents page. A handbook of the local
// version has it as the tab Review of its top bar (inspection-workspace.tsx sets it). On gcontext serve it is Sessions.
export const SessionsName = createContext("Sessions");

// automatic: the agent has Automatic capture on. sessions: the address of Sessions of the handbook.
export function ClientActions({ actions, evidence, sent, automatic = false, sessions }: { actions: BlockAction[]; evidence?: boolean; sent: () => void; automatic?: boolean; sessions?: string }) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const [status, setStatus] = useState<Status>(null);
  const [manual, setManual] = useState<string | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [texts, setTexts] = useState<Record<number, string>>({});
  const statusId = useId(), page = useContext(SessionsName);
  // The status line sits next to the button of the paste step, as in the mockup; with no paste step, under the steps.
  const pasting = !evidence && actions.some((action) => action.paste);
  const statusLine = <span className={`conn-status${status?.tone === "warn" ? " warn" : ""}`} role="status" id={statusId}>{status?.text ?? ""}{status?.sessions && <> Open it in {sessions ? <a href={sessions} data-sessions-link="">{page}</a> : page} to capture it.</>}</span>;
  // The answer of a copy shows next to its Copy button, not under the paste step (the viewer review, 2026-11-15, bugs).
  const [copied, setCopied] = useState<(NonNullable<Status> & { at: number }) | null>(null);
  const mark = (index: number) => setDone((now) => new Set(now).add(index));
  const copy = async (index: number, action: BlockAction) => {
    setBusy(index);
    setManual(null);
    setCopied(null);
    const result = await copyFrom(action.copy!);
    setBusy(null);
    if (result.ok) { mark(index); setCopied({ at: index, tone: "ok", text: `Copied. ${action.note ?? ""}`.trim() }); return; }
    if (result.text === undefined) { setCopied({ at: index, tone: "warn", text: `The copy failed: ${result.error}` }); return; }
    setManual(result.text);
    setCopied({ at: index, tone: "warn", text: COPY_FAILED });
  };
  const paste = async (index: number, action: BlockAction) => {
    const text = texts[index] ?? "";
    setBusy(index);
    try {
      await answerJson(await fetch(action.paste!, { method: "POST", headers: { "Content-Type": "text/plain; charset=utf-8" }, body: text }), "The send failed.");
      setTexts((now) => ({ ...now, [index]: "" }));
      mark(index);
      setStatus(automatic ? { tone: "ok", text: SENT_AUTOMATIC } : { tone: "ok", text: SENT, sessions: true });
      sent();
    } catch (failure) { setStatus({ tone: "warn", text: failure instanceof Error ? failure.message : String(failure) }); }
    finally { setBusy(null); }
  };
  const typed = (index: number, action: BlockAction, value: string) => {
    setTexts((now) => ({ ...now, [index]: value }));
    if (action.warn && value.trimStart().startsWith(action.warn.start)) setStatus({ tone: "warn", text: action.warn.text });
    else if (status?.text === action.warn?.text) setStatus(null);
  };
  return <div data-actions="">
    {actions.map((action, index) => <div key={index}>
      <ol className="conn-steps" start={index + 1}>
        <li className={done.has(index) ? "done" : undefined} data-action={index + 1}>
          <span className="num" aria-hidden="true">{done.has(index) ? "✓" : index + 1}</span>
          <div className="step-line"><b>{action.title}</b>
            {action.copy && <button type="button" className={`conn-act${index === 0 ? " main" : ""}`} disabled={busy === index} onClick={() => void copy(index, action)}>{action.button}</button>}
            {copied?.at === index && <span className={`conn-status${copied.tone === "warn" ? " warn" : ""}`} role="status" data-copy-status="">{copied.text}</span>}</div>
          {action.copy && <StepNote action={action} round={done.size} />}
          {action.paste && (evidence
            ? <span className="note" data-evidence="">This handbook has evidence in its settings. It takes no plain text, so it cannot take this text.</span>
            : <>
              {action.note && <label className="note" htmlFor={`paste-${index}`}>{action.note}</label>}
              <div>
                <textarea id={`paste-${index}`} className="conn-paste" rows={5} value={texts[index] ?? ""} onChange={(event) => typed(index, action, event.target.value)} aria-describedby={statusId} />
                <div className="conn-send"><button type="button" className="conn-act main" disabled={busy === index || !(texts[index] ?? "").trim()} onClick={() => void paste(index, action)}>{action.button}</button>{statusLine}</div>
              </div>
            </>)}
        </li>
      </ol>
      {action.after && <p className="conn-between">{action.after}</p>}
    </div>)}
    {!pasting && <p>{statusLine}</p>}
    {manual !== null && <textarea className="conn-paste" readOnly rows={6} value={manual} onFocus={(event) => event.currentTarget.select()} aria-label="The text to copy by hand" />}
  </div>;
}
