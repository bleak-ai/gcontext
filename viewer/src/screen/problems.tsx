// Problems: what went wrong in your sessions, with your score on top. The approved prototype problems-v1
// (gcontext-prototypes/problems-v1, 8 Dec 2026). The data is data.problems (health/src/problems.mjs).
//   Your score   the value of 100, the sentence of the needs, a bar (kept in green, one piece per problem in the colour
//                of its kind), the weights written out, the points that wait for a later session, and the status of the check.
//   Four kinds   tabs: Ignored, Out of date, You explained, Not found, each with icon, colour, count and one sentence.
//   A row        the title, why it matters, the points it costs, "Suggest a fix" (or a status), and one toggle that shows
//                where it is written next to where it happened. "Not a problem" takes it out of the score (Undo).
//   The fix      step 1: the change, with the new line editable, and "Ask the AI to rewrite it" (1 model call). Step 2:
//                review, then Apply (a new version, Undo) or Send as a proposal (a draft in Versions).
//   Groups       Fixed, waiting to see (the points come back when a later session confirms the fix); Fixed and
//                confirmed; and the fold "Not a problem" at the end, with Put back.
// Addresses: /problems/<id> opens the proof of that row on its tab; /problems?fix=<id> opens its fix.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { plainClick } from "./test-expected.tsx";
import { useScreen, type Place } from "./index.tsx";
import { CardList, CheckStatus, Compact, Detail, Icon, OpenRow, TextBtn, TraceLink, UndoBar, Working, day, modelName, plural, type IconName } from "./kit.tsx";
import type { ProblemCost, ProblemKind, ProblemRow } from "./types.ts";
import "./problems.css";

// The four kinds, in the order of the prototype, with the sentence of each tab (approved on 8 Dec 2026).
export const KINDS: Array<{ kind: ProblemKind; name: string; help: string; icon: IconName }> = [
  { kind: "ignored", name: "Ignored", help: "Your notes say it. The agent did something else.", icon: "ban" },
  { kind: "out-of-date", name: "Out of date", help: "Your notes say it, but it is no longer true.", icon: "clock" },
  { kind: "you-explained", name: "You explained", help: "Your notes did not say it. You had to explain.", icon: "say" },
  { kind: "not-found", name: "Not found", help: "Your notes say it. The agent searched the code instead.", icon: "search" },
];
const COSTS: Array<{ cost: ProblemCost; key: "steppedIn" | "wrong" | "long"; name: string }> = [
  { cost: "stepped-in", key: "steppedIn", name: "You stepped in" },
  { cost: "wrong", key: "wrong", name: "It did the wrong thing" },
  { cost: "long", key: "long", name: "It took the long way" },
];
// 17.3 stays 17.3, 4.0 is 4.
const num = (n: number) => String(Math.round(n * 10) / 10);
const failureText = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

export function ProblemsView() {
  const { atHandbook, data, href, place } = useScreen();
  if (atHandbook) return <CurrentProblems />;
  const selected = data.problems.list.find(row => row.id === (place.fix ?? place.open));
  return <section className="pb-score" data-score="none">
    <h2 className="pb-sh">Problems</h2>
    <p>This version has no session score. The problem list comes from the current files.</p>
    <a href={href({ tab: "problems", v: undefined, open: selected?.id })}>View problems for the current files</a>
  </section>;
}

function CurrentProblems() {
  const { data, place } = useScreen();
  const { list, dismissed } = data.problems;
  const named = list.find((row) => row.id === (place.fix ?? place.open));
  const firstKind = KINDS.find(({ kind }) => list.some((row) => row.kind === kind && row.status === "open"))?.kind
    ?? KINDS.find(({ kind }) => list.some((row) => row.kind === kind))?.kind ?? "ignored";
  const [kind, setKind] = useState<ProblemKind>(named?.kind ?? firstKind);
  const [proofs, setProofs] = useState<Set<string>>(() => new Set(place.open ? [place.open] : []));
  const [fixOpen, setFixOpen] = useState<string | null>(place.fix ?? null);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const note = dismissed.find(row => row.id === dismissedId);
  useEffect(() => {
    if (dismissedId && !note) setDismissedId(null);
  }, [dismissedId, note]);
  // An address that names a row opens its tab, its proof, or its fix.
  useEffect(() => {
    if (named) setKind(named.kind);
    if (place.open) setProofs((now) => new Set([...now, place.open!]));
    if (place.fix) setFixOpen(place.fix);
  }, [place.open, place.fix, named?.kind]);

  const pick = (next: ProblemKind) => { setKind(next); setFixOpen(null); };
  const ofKind = list.filter((row) => row.kind === kind);
  const todo = ofKind.filter((row) => row.status === "open");
  const waiting = ofKind.filter((row) => row.status === "waiting");
  const held = ofKind.filter((row) => row.status === "held");
  // One big action on the list: the first row that can be fixed has the filled "Suggest a fix", the others the quiet
  // form. While a fix is open, its own steps are the action, so no row is filled.
  const leadId = fixOpen && todo.some((row) => row.id === fixOpen) ? null : todo.find((row) => row.fix && !row.proposed)?.id ?? null;
  const toggleProof = (id: string) => setProofs((now) => { const next = new Set(now); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const rowProps = { proofs, toggleProof, fixOpen, setFixOpen, onDismissed: (row: ProblemRow) => setDismissedId(row.id) };

  return <div className="pb">
    {note && <DismissNote key={note.id} note={note} />}
    <ScoreBlock />
    <KindTabs kind={kind} pick={pick} />
    <div className="pb-list" role="tabpanel" id="pb-list" aria-labelledby={`pb-tab-${kind}`} data-kind={kind}>
      {todo.length > 0 ? <><h2 className="pb-sr">To fix</h2><div className="pb-rows" data-group="open">{todo.map((row) => <Problem key={row.id} row={row} lead={row.id === leadId} {...rowProps} />)}</div></>
        : <p className="ps-view-intro" data-group="none">{ofKind.length ? "Nothing left to fix of this kind." : !data.problems.score?.sessions ? "No checked session yet." : "No problem of this kind in your checked sessions."}</p>}
      {waiting.length > 0 && <>
        <div className="pb-grp"><h2><Icon name="check" />Fixed, waiting to see</h2><p>A later session will show if the fix worked. If the problem happens again, it comes back.</p></div>
        <div className="pb-rows" data-group="waiting">{waiting.map((row) => <Problem key={row.id} row={row} {...rowProps} />)}</div>
      </>}
      {held.length > 0 && <>
        <div className="pb-grp"><h2><Icon name="check" />Fixed and confirmed</h2><p>A later session met the fix, and the problem did not happen again. Its points came back.</p></div>
        <div className="pb-rows" data-group="held">{held.map((row) => <Problem key={row.id} row={row} {...rowProps} />)}</div>
      </>}
    </div>
    {dismissed.length > 0 && <NotAProblem rows={dismissed} />}
  </div>;
}

// ---------- the score ----------

function ScoreBlock() {
  const { data } = useScreen();
  const score = data.problems.score;
  const shown = data.problems.list.filter((row) => row.status === "open" || row.status === "waiting");
  if (!score || score.value == null || !(score.needs > 0)) return <section className="pb-score" aria-label="Your score" data-score="none">
    <h2 className="pb-sh">Your score</h2>
    <p className="pb-sr1">No score yet.{score && score.sessions > 0 && score.needs === 0 && ` gcontext checked ${plural(score.sessions, "session")} and found no rule or fact to score.`}</p>
    <CheckStatus />
  </section>;
  const exact = 100 / score.needs;
  const segments = shown.map(row => {
    const key = row.cost === "stepped-in" ? "steppedIn" : row.cost;
    return { row, width: exact * score.weights[key] * row.occurrences };
  });
  const kept = Math.max(0, 100 - segments.reduce((sum, segment) => sum + segment.width, 0));
  const by = COSTS.filter(({ key, cost }) => cost !== "long" || score.times[key] > 0).map(({ key, name }) => {
    const per = Math.round(exact * score.weights[key] * 10) / 10;
    return { key, name, times: score.times[key], per, total: Math.round(score.times[key] * per * 10) / 10 };
  });
  return <section className="pb-score" aria-label="Your score" data-score={score.value}>
    <h2 className="pb-sh">Your score</h2>
    <div className="pb-sb">
      <div className="pb-sn"><b>{score.value}</b><span>of 100</span></div>
      <div className="pb-sx">
        <p className="pb-sr1">{score.sentence}</p>
        <div className="pb-bar" aria-hidden="true">
          <i className="ok" style={{ width: `${kept}%` }} />
          {segments.map(({ row, width }) => <i key={row.id} data-kind={row.kind} style={{ width: `${width}%` }} title={`${row.title}: ${num(row.points)}`} />)}
        </div>
        <ul className="pb-by">{by.map((item) => <li key={item.key} data-cost={item.key}><b>{item.name}</b><span>{item.per === 0 ? `${plural(item.times, "time")}, ${num(score.lost[item.key])} points lost` : `${item.times} × ${num(item.per)} = ${num(item.total)} points`}</span></li>)}</ul>
        {score.waiting > 0 && <p className="pb-sp">{plural(score.waiting, "fix", "fixes")} waiting: <b>+{num(score.pending)} points</b> when a later session confirms {score.waiting === 1 ? "it" : "them"}.</p>}
        {score.returned > 0 && <p className="pb-sp">Confirmed fixes gave back <b>+{num(score.returned)} points</b>.</p>}
      </div>
    </div>
    <CheckStatus />
  </section>;
}

// ---------- the four kinds ----------

function KindTabs({ kind, pick }: { kind: ProblemKind; pick: (kind: ProblemKind) => void }) {
  const { data } = useScreen();
  // The count of a tab: its problems to fix and its fixes that wait, as in the prototype.
  const count = (k: ProblemKind) => data.problems.list.filter((row) => row.kind === k && row.status !== "held").length;
  const keys = (event: KeyboardEvent) => {
    const at = KINDS.findIndex((item) => item.kind === kind), n = KINDS.length;
    const to = ({ ArrowRight: (at + 1) % n, ArrowLeft: (at + n - 1) % n, Home: 0, End: n - 1 } as Record<string, number>)[event.key];
    if (to === undefined) return;
    event.preventDefault();
    pick(KINDS[to]!.kind);
    document.getElementById(`pb-tab-${KINDS[to]!.kind}`)?.focus();
  };
  return <div className="pb-kinds" role="tablist" aria-label="Kind of problem" onKeyDown={keys}>
    {KINDS.map((item) => {
      const on = item.kind === kind;
      return <button key={item.kind} type="button" className="pb-kind" role="tab" id={`pb-tab-${item.kind}`} data-kind={item.kind} aria-selected={on}
        aria-controls="pb-list" tabIndex={on ? 0 : -1} onClick={() => pick(item.kind)}>
        <span className="pb-kh"><Icon name={item.icon} /><span className="pb-kl">{item.name}</span><span className="pb-kn">{count(item.kind)}</span></span>
        <span className="pb-ks">{item.help}</span>
      </button>;
    })}
  </div>;
}

// ---------- one problem ----------

type RowProps = {
  row: ProblemRow; lead?: boolean; proofs: Set<string>; toggleProof: (id: string) => void;
  fixOpen: string | null; setFixOpen: (id: string | null) => void; onDismissed: (row: ProblemRow) => void;
};

function Problem({ row, lead = false, proofs, toggleProof, fixOpen, setFixOpen, onDismissed }: RowProps) {
  const { act, href, place } = useScreen();
  const heading = useRef<HTMLHeadingElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setError(null); setBusy(true);
    try { await work(); } catch (failure) { setError(failureText(failure)); } finally { setBusy(false); }
  };
  const open = row.status === "open";
  const fixed = row.status === "waiting" || row.status === "held";
  const proof = proofs.has(row.id);
  useEffect(() => {
    if (place.open === row.id && proof && document.activeElement === document.body) heading.current?.focus({ preventScroll: true });
  }, [place.open, row.id, proof]);
  const showFix = fixOpen === row.id && open && !!row.fix && !row.proposed;
  const notSure = row.tags.includes("not-sure");
  const chip = row.status === "waiting" ? <span className="pb-sc pend" title="Comes back when a later session confirms the fix">+{num(row.pending ?? row.points)} pending</span>
    : row.status === "held" ? <span className="pb-sc pend" title="Came back when a later session confirmed the fix">+{num(row.points)} back</span>
    : <span className="pb-sc" title="Points this problem costs your score">&minus;{num(row.points)} points</span>;
  const action = row.status === "waiting" ? <span className="pb-status ok">Fix applied</span>
    : row.status === "held" ? <span className="pb-status ok">Confirmed</span>
    : row.proposed ? <span className="pb-status"><Icon name="sent" />Proposal sent</span>
    : !row.fix ? <span className="pb-status">Nothing to fix</span>
    : <button type="button" className={`ps-btn${showFix || !lead ? " ghost" : ""}`} aria-expanded={showFix} data-suggest={row.id}
      onClick={() => setFixOpen(showFix ? null : row.id)}>{showFix ? "Close" : "Suggest a fix"}</button>;
  const undo = () => run(async () => { await act("screen-problem-undo", { id: row.id }); });
  const dismiss = () => run(async () => { await act("screen-dismiss", { id: row.id }); onDismissed(row); });
  const where = row.applied?.file ? `${row.applied.file}${row.applied.line ? ` · line ${row.applied.line}` : ""}` : "The file";
  const strip = row.status === "waiting" ? <p className="pb-strip" data-strip="applied"><span><b>Applied{row.applied?.at ? ` on ${day(row.applied.at)}` : ""}.</b> {where} changed, and saved as a new version.</span>
      {row.applied?.after != null && <button type="button" className="pb-lnk" data-undo={row.id} disabled={busy} onClick={() => void undo()}>Undo</button>}</p>
    : row.status === "held" ? <p className="pb-strip" data-strip="held"><span><b>Confirmed{row.held?.at ? ` on ${day(row.held.at)}` : ""}.</b> A later session met the fix, and the problem did not happen again.</span></p>
    : row.cameBack ? <p className="pb-strip back" data-strip="came-back"><span><b>It came back.</b> It happened again{row.cameBack.at ? ` on ${day(row.cameBack.at)}` : ""}, after your fix{row.applied?.at ? ` of ${day(row.applied.at)}` : ""}.</span></p>
    : row.proposed ? <p className="pb-strip" data-strip="proposed"><span><b>Sent as a proposal.</b> Nothing changed yet. It waits as a draft in Versions.</span>
      {row.proposed.versionId && <a className="pb-lnk" href={href({ tab: "versions", open: row.proposed.versionId })}>Open the draft</a>}</p>
    : null;
  return <article className={`pb-row${fixed ? " wait" : ""}`} data-problem={row.id} data-status={row.status} data-open-id={row.id}>
    <div className="pb-rh">
      <span className="pb-mark" data-kind={row.kind}><Icon name={fixed ? "check" : KINDS.find((item) => item.kind === row.kind)!.icon} /></span>
      <div>
        <h3 className="pb-rt" ref={heading} tabIndex={-1}>{row.title}{notSure && <> <span className="pb-tag">Not sure</span></>}</h3>
        <p className="pb-rs">{row.why}{row.occurrences > 1 ? `, in ${plural(row.occurrences, "session")}` : ""}</p>
        <div className="pb-tgs">
          <button type="button" className="pb-tg" aria-expanded={proof} aria-controls={`pb-ev-${row.id}`} data-proof={row.id} onClick={() => toggleProof(row.id)}>
            <Icon name="chev" /><span>Where it is written and where it happened</span>
          </button>
          {open && <button type="button" className="pb-tg pb-quiet" data-dismiss={row.id} disabled={busy} onClick={() => void dismiss()}><span>Not a problem</span></button>}
        </div>
      </div>
      <div className="pb-ra">{chip}{action}</div>
    </div>
    {strip}
    {row.outsideWindow && row.status === "waiting" && <p className="pb-note pb-in">The original problem is outside the current score window. This fix stays here until a later session checks the fixed line.</p>}
    {error && <p className="ps-error pb-in" role="alert">{error}</p>}
    {proof && <Proof row={row} />}
    {showFix && <FixPanel row={row} onDone={() => setFixOpen(null)} />}
  </article>;
}

// ---------- the proof: where it is written, where it happened ----------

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
    return first ? (first.length > 70 ? `${first.slice(0, 67).trimEnd()}...` : first) : `Session ${id.slice(0, 8)}`;
  };
  const note = row.tags.includes("not-sure") ? "We are not sure this one is a real problem. Read both sides before you fix it." : null;
  let last: string | null = null;
  return <div className="pb-ev" id={`pb-ev-${row.id}`} data-ev={row.id}>
    {note && <p className="pb-evn">{note}</p>}
    <div className="pb-cols">
      <section className="pb-col" data-col="written">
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
      </section>
      <section className="pb-col" data-col="happened">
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
              {item.you && <p className="pb-what pb-you"><b>You</b><q>{item.you}</q></p>}
            </div>
          </div>;
        })}
      </section>
    </div>
  </div>;
}
const cutText = (text: string, n: number) => text.length > n ? `${text.slice(0, n - 3).trimEnd()}...` : text;

// ---------- the fix: the change, then the review ----------

const WHY: Record<ProblemKind, string> = {
  "ignored": "Your notes say it, but the agent did something else. The new line says it so that it is hard to miss.",
  "out-of-date": "Your notes say something that is no longer true. The new line says what you told the agent.",
  "you-explained": "Your notes did not say it. This line writes down what you told the agent, so you do not have to say it again.",
  "not-found": "Your notes say it, but the agent did not read it. This line puts it where the agent looks.",
};
const RULE_WHY = "The agent broke this rule. Saying it more exactly makes it hard to miss.";

function placeOf(fix: NonNullable<ProblemRow["fix"]>): string {
  return fix.how === "append" ? `${fix.file} · end of the file` : fix.how === "after" ? `${fix.file} · after line ${fix.line}` : `${fix.file} · line ${fix.line}`;
}

function FixPanel({ row, onDone }: { row: ProblemRow; onDone: () => void }) {
  const { data, act } = useScreen();
  const fix = row.fix!;
  const [text, setText] = useState(fix.new);
  const [ask, setAsk] = useState("");
  const [step, setStep] = useState<"edit" | "review">("edit");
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
  const review = () => { if (!text.trim()) { setError("Write the new line first."); return; } setError(null); setStep("review"); };
  const rewrite = () => run(async () => {
    if (!ask.trim()) throw new Error("Say what you want first, in your own words.");
    await act("screen-problem-rewrite", { id: row.id, ask, new: text });
  });
  const apply = () => run(async () => { await act("screen-problem-apply", { id: row.id, new: text }); onDone(); });
  const send = () => run(async () => { await act("screen-problem-propose", { id: row.id, new: text }); onDone(); });
  const aiError = job?.state === "failed" ? job.error : row.rewrite && !row.rewrite.ok ? row.rewrite.error : null;
  const errorLine = (error || aiError) && <p className="ps-error" role="alert">{error ?? aiError}</p>;

  if (step === "review") return <div className="pb-fix" id={`pb-fix-${row.id}`} data-fix={row.id} data-step="review">
    <div className="pb-fh"><h4>Review the change</h4><span className="pb-stp">Step 2 of 2</span></div>
    <Change fix={fix} value={text} />
    <div className="pb-acts">
      <button type="button" className="ps-btn" data-apply={row.id} disabled={busy} onClick={() => void apply()}>Apply</button>
      <button type="button" className="ps-btn ghost" data-propose={row.id} disabled={busy} onClick={() => void send()}>Send as a proposal</button>
      <button type="button" className="pb-lnk" data-back="" onClick={() => setStep("edit")}>Back</button>
    </div>
    <p className="pb-hint">Apply saves a new version now, and you can undo it. A proposal changes nothing: it waits as a draft in Versions.</p>
    {errorLine}
  </div>;

  return <div className="pb-fix" id={`pb-fix-${row.id}`} data-fix={row.id} data-step="edit">
    <div className="pb-fh"><h4>The change</h4><span className="pb-stp">Step 1 of 2</span></div>
    <p className="pb-ft">{fix.how === "replace" ? "Change the line" : fix.how === "after" ? "Add a line after it" : `Add a line to ${fix.file}`}</p>
    <p className="pb-fw">{row.rewrite?.used ? "The AI rewrote it from your words. You can still edit it." : row.check === "rule" ? RULE_WHY : WHY[row.kind]}</p>
    <Change fix={fix} value={text} onChange={setText} id={row.id} />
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
      <button type="button" className="ps-btn" data-review={row.id} disabled={rewriting} onClick={review}>Review the change</button>
      <span className="pb-hint">Nothing is saved yet.</span>
    </div>
    {errorLine}
  </div>;
}

// The change: the file and its place, Now (the line it replaces), and New (editable in step 1).
function Change({ fix, value, onChange, id }: { fix: NonNullable<ProblemRow["fix"]>; value: string; onChange?: (text: string) => void; id?: string }) {
  const label = fix.how === "replace" ? "New" : "Add";
  return <div className="pb-chg" data-how={fix.how}>
    <div className="pb-cf">{placeOf(fix)}</div>
    {fix.how === "replace" && fix.now != null && <div className="pb-cl del"><span className="pb-cw">Now</span><span>{fix.now}</span></div>}
    <div className="pb-cl add"><span className="pb-cw">{label}</span>
      {onChange ? <textarea className="pb-ed" rows={2} value={value} data-new={id} aria-label="The new line. You can edit it."
        onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, " "))}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
        : <span data-final="">{value}</span>}
    </div>
  </div>;
}

// ---------- Not a problem ----------

function DismissNote({ note }: { note: { id: string; title: string } }) {
  const { act } = useScreen();
  const [error, setError] = useState<string | null>(null);
  const undo = async () => {
    try { await act("screen-dismiss", { id: note.id, undo: true }); } catch (failure) { setError(failureText(failure)); }
  };
  return <>
    <UndoBar onUndo={() => void undo()}>Not a problem: {note.title}. It left your score.</UndoBar>
    {error && <p className="ps-error" role="alert">{error}</p>}
  </>;
}

function NotAProblem({ rows }: { rows: ProblemRow[] }) {
  const { act } = useScreen();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const names = useMemo(() => new Map(KINDS.map((item) => [item.kind, item.name])), []);
  const putBack = async (row: ProblemRow) => {
    setError(null);
    try { await act("screen-dismiss", { id: row.id, undo: true }); } catch (failure) { setError(failureText(failure)); }
  };
  const body: ReactNode = rows.map((row) => <Compact key={row.id} id={row.id} title={row.title} where={names.get(row.kind) ?? ""}
    text={row.at ? `Marked on ${day(row.at)}.` : ""} action={<TextBtn onClick={() => void putBack(row)} data={{ "data-put-back": row.id }}>Put back</TextBtn>} />);
  return <>
    <CardList className="ps-folds pb-folds"><div className="ps-row-block" data-fold="not-a-problem">
      <OpenRow id="fold-not-a-problem" open={open} onToggle={() => setOpen(!open)} className="ps-fold-row" title="Not a problem" side={String(rows.length)} controls="pb-fold-dismissed" />
      <Detail open={open} id="pb-fold-dismissed" className="ps-fold-body">{body}</Detail>
    </div></CardList>
    {error && <p className="ps-error" role="alert">{error}</p>}
  </>;
}
