// The side panel of one problem on the Problems page (the approved prototype Main.dc.html, 16 Dec 2026): what it costs,
// where it happened and where it is written, the change, and the actions. /problems/<id> opens it; /problems?fix=<id>
// opens it in Edit, where the new line is a box to type in, with "Ask the AI to rewrite it" (1 model call) and "Send
// as a proposal" (a draft in Versions).
import { useEffect, useState } from "react";
import { SidePane } from "../page-kit.tsx";
import { plainClick } from "../screen/test-expected.tsx";
import { useScreen, type Place } from "../screen/index.tsx";
import { TraceLink, Working, day, modelName, plural } from "../screen/kit.tsx";
import type { ProblemKind, ProblemRow } from "../screen/types.ts";
import { ProblemActions, ProblemDiff, StatusBadge, failureText, fileOf, kindName, points, sessionsOf } from "./parts.tsx";

export function ProblemPanel({ row, edit, onClose }: { row: ProblemRow; edit: boolean; onClose: () => void }) {
  const { act, go, href, sessionHref } = useScreen();
  const notSure = row.tags.includes("not-sure");
  const file = fileOf(row);
  const value = row.status === "held" ? `Gave back ${points(row.points)}` : row.status === "dismissed" ? "Does not count on the score" : points(row.points);
  return <SidePane title={row.title} onClose={onClose} data-problem-panel={row.id}>
    <div className="pb-panel" data-open-id={row.id}>
      <p className="pb-pkind">{kindName(row.kind)}{notSure && <span className="pb-tag">Not sure</span>}</p>
      <dl className="pb-facts">
        <dt>Status</dt><dd><StatusBadge row={row} /></dd>
        {/* "Costs 9 points": the label and the value read as one. */}
        <dt>Costs</dt><dd data-cost="">{value}</dd>
        <dt>Seen in</dt><dd>{sessionsOf(row).map((id) => <div key={id}><a href={sessionHref(id)}>{sessionName(row, id)}</a></div>)}</dd>
        {file && <><dt>Handbook file</dt><dd className="pb-file">{file}</dd></>}
      </dl>
      <section className="pb-part">
        <h3>What happened</h3>
        <p className="pb-why">{row.why}{row.occurrences > 1 ? `, in ${plural(row.occurrences, "session")}` : ""}.</p>
        {notSure && <p className="pb-note">We are not sure this one is a real problem. Read both sides before you fix it.</p>}
        <Proof row={row} />
      </section>
      <section className="pb-part">
        <h3>Proposed change</h3>
        {row.fix && edit && row.status === "open" && !row.proposed ? <EditFix row={row} onDone={() => go({ tab: "problems", open: row.id })} />
          : <>
            {row.fix && row.status !== "dismissed" && <ProblemDiff fix={row.fix} value={row.status === "waiting" && row.applied?.after ? row.applied.after : row.fix.new} />}
            <ProblemActions row={row} act={(action, body) => act(action, body)} onEdit={() => go({ tab: "problems", fix: row.id })} draftHref={(id) => href({ tab: "versions", open: id })} />
          </>}
      </section>
    </div>
  </SidePane>;
}

function sessionName(row: ProblemRow, id: string): string {
  const given = row.happened.find((item) => item.session === id)?.sessionTitle;
  return given ? cutText(given, 70) : `Session ${id.slice(0, 8)}`;
}

// ---------- where it is written, where it happened ----------

// A link of the proof. A plain click keeps the panel in the history, so Back comes back to it.
export function EvidenceLink({ rowId, href, label, title, replace }: {
  rowId: string; href: string; label: string; title: string; replace: (place: Place) => void;
}) {
  return <a className="pb-lnk" href={href} aria-label={`${label} ${title}`}
    onClick={(event) => {
      if (!event.defaultPrevented && plainClick(event)) replace({ tab: "problems", open: rowId });
    }}>{label}</a>;
}

function Proof({ row }: { row: ProblemRow }) {
  const { data, href, sessionHref, replace } = useScreen();
  const inMap = (file: string | null) => !!file && !!data.map?.files.some((item) => item.path === file);
  const w = row.where;
  const seenNote = w.state === "stale" ? "You said this is no longer true."
    : w.seen === "start load" ? (row.check === "rule" ? "Loaded at the start of every session." : "Loaded at the start of the session.")
    : w.seen === "read before" ? "The agent read this file before your message."
    : w.state === "file" ? "Written, but the agent did not read it before your message." : null;
  const nameOf = (id: string, given: string | null) => {
    const first = data.sessions.list.find((session) => session.id === id)?.first ?? given;
    return first ? cutText(first, 70) : `Session ${id.slice(0, 8)}`;
  };
  let last: string | null = null;
  return <div className="pb-ev" data-ev={row.id}>
    <div className="pb-col" data-col="happened">
      <h4>Where it happened</h4>
      {row.happened.map((item, index) => {
        const date = day(item.at);
        const multipleMessages = row.check === "told" && item.message != null && (row.happened[index - 1]?.session === item.session || row.happened[index + 1]?.session === item.session);
        const head = item.session !== last ? <div className="pb-hd"><span className="pb-sn">{nameOf(item.session, item.sessionTitle)}</span>
          {!multipleMessages && <EvidenceLink rowId={row.id} href={sessionHref(item.session, item.message ?? undefined)} label="Open the session" title={nameOf(item.session, item.sessionTitle)} replace={replace} />}</div> : null;
        last = item.session;
        const quotes = row.check === "rule" ? row.need.proof.filter((proofItem) => proofItem.session === item.session && proofItem.who === "agent").slice(0, 2) : [];
        return <div key={index} className="pb-happen">
          {head}
          <div className="pb-mo">
            <div className="pb-when">{date}{multipleMessages ? <>{date && " · "}<EvidenceLink rowId={row.id} href={sessionHref(item.session, item.message!)} label={`Open message ${item.message}`} title={nameOf(item.session, item.sessionTitle)} replace={replace} /></> : item.message ? `${date ? ", message" : "Message"} ${item.message}` : ""}
              {item.trace && <>{(date || item.message) && " · "}<TraceLink project={data.key} runId={item.trace.runId} callId={item.trace.callId} className="pb-lnk" data={{ "data-problem-trace": item.trace.callId }} /></>}</div>
            {item.what && <p className="pb-what">{row.check === "told" ? <>The agent said before: <q>{cutText(item.what, 220)}</q></> : item.what}</p>}
            {quotes.map((quote, at) => <p key={at} className="pb-what"><code>{quote.quote}</code></p>)}
            {item.you && <blockquote className="pb-you"><b>You</b> <q>{item.you}</q></blockquote>}
          </div>
        </div>;
      })}
    </div>
    <div className="pb-col" data-col="written">
      <h4>Where it is written</h4>
      {w.state === "nowhere" || !w.file ? <p className="pb-none">Not written anywhere{w.at ? ` on ${day(w.at)}` : ""}.</p>
        : <div className="pb-it">
          <div className="pb-hd"><span className="pb-file">{w.file}{w.line ? <i> · line {w.line}</i> : null}</span>
            {inMap(w.file) && <EvidenceLink rowId={row.id} href={href({ tab: "lanes", mark: w.file })} label="Show on Map" title={w.file} replace={replace} />}</div>
          {w.text != null && <blockquote className="pb-qt">{w.text.replace(/^\s*([-*]|\d+\.)\s+/, "")}</blockquote>}
          {w.excerpt && w.excerpt.lines.length > 1 && <details className="pb-excerpt">
            <summary>Show surrounding lines</summary>
            <p>{w.excerpt.source === "current" ? "From the file when the check ran." : "From the reconstructed file for this session."}</p>
            <ol start={w.excerpt.first}>{w.excerpt.lines.map((text, index) => <li key={index}><code>{text}</code></li>)}</ol>
          </details>}
          {seenNote && <p className="pb-note">{seenNote}</p>}
        </div>}
    </div>
  </div>;
}
const cutText = (text: string, n: number) => text.length > n ? `${text.slice(0, n - 3).trimEnd()}...` : text;

// ---------- Edit ----------

const WHY: Record<ProblemKind, string> = {
  "ignored": "Your notes say it, but the agent did something else. The new line says it so that it is hard to miss.",
  "out-of-date": "Your notes say something that is no longer true. The new line says what you told the agent.",
  "you-explained": "Your notes did not say it. This line writes down what you told the agent, so you do not have to say it again.",
  "not-found": "Your notes say it, but the agent did not read it. This line puts it where the agent looks.",
};
const RULE_WHY = "The agent broke this rule. Saying it more exactly makes it hard to miss.";

function EditFix({ row, onDone }: { row: ProblemRow; onDone: () => void }) {
  const { data, act } = useScreen();
  const fix = row.fix!;
  const [text, setText] = useState(fix.new);
  const [ask, setAsk] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // A rewrite of the AI that ended replaces the line in the box.
  useEffect(() => { setText(fix.new); }, [fix.new]);
  const job = data.job?.kind === "problem-rewrite" && data.job.id === row.id ? data.job : null;
  const rewriting = job?.state === "running";
  const otherJob = data.job?.state === "running" && !rewriting;
  const model = modelName(data.score.recheck.model ?? "sonnet");
  const run = async (work: () => Promise<void>) => {
    setError(null); setBusy(true);
    try { await work(); } catch (failure) { setError(failureText(failure)); } finally { setBusy(false); }
  };
  const filled = () => { if (!text.trim()) throw new Error("Write the new line first."); };
  const rewrite = () => run(async () => {
    if (!ask.trim()) throw new Error("Say what you want first, in your own words.");
    await act("screen-problem-rewrite", { id: row.id, ask, new: text });
  });
  const apply = () => run(async () => { filled(); await act("screen-problem-apply", { id: row.id, new: text }); onDone(); });
  const send = () => run(async () => { filled(); await act("screen-problem-propose", { id: row.id, new: text }); onDone(); });
  const aiError = job?.state === "failed" ? job.error : row.rewrite && !row.rewrite.ok ? row.rewrite.error : null;
  return <div className="pb-fix" data-fix={row.id} data-step="edit">
    <p className="pb-fw">{row.rewrite?.used ? "The AI rewrote it from your words. You can still edit it." : row.check === "rule" ? RULE_WHY : WHY[row.kind]}</p>
    <ProblemDiff fix={fix} value={text} onChange={setText} id={row.id} />
    <p className="pb-hint">Type in the green line to change it. What you see is exactly what gets written.</p>
    <div className="pb-askai">
      <label className="pb-ql" htmlFor={`pb-own-${row.id}`}>Or ask the AI to change it</label>
      <textarea className="pb-own" id={`pb-own-${row.id}`} rows={2} value={ask} data-ask={row.id} onChange={(event) => setAsk(event.target.value)}
        placeholder="Say what you want, in your own words. For example: say it as a rule, and name the case where it went wrong." />
      {rewriting ? <Working>The AI rewrites the line. The page updates by itself.</Working>
        : <div className="pb-acts">
          <button type="button" className="ps-btn ghost" data-rewrite={row.id} disabled={busy || otherJob} onClick={() => void rewrite()}>Ask the AI to rewrite it</button>
          <span className="pb-hint" data-rewrite-cost="">{otherJob ? "Another job of this project runs. Ask when it is over." : `1 model call (${model})`}</span>
        </div>}
    </div>
    <div className="pb-acts">
      <button type="button" className="ps-btn" data-apply={row.id} disabled={busy || rewriting} onClick={() => void apply()}>Apply</button>
      <button type="button" className="ps-btn ghost" data-propose={row.id} disabled={busy || rewriting} onClick={() => void send()}>Send as a proposal</button>
      <button type="button" className="pb-lnk" data-cancel="" onClick={onDone}>Cancel</button>
    </div>
    <p className="pb-hint">Apply saves a new version now, and you can undo it. A proposal changes nothing: it waits as a draft in Versions.</p>
    {(error || aiError) && <p className="ps-error" role="alert">{error ?? aiError}</p>}
  </div>;
}
