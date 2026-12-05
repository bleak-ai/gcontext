// The questions of the project screen: the measure of the context. Each question must be answerable from the context
// files, with a few words or a file as the expected answer. They run on the current files and on the map from before
// the fixes, so one number says if the fixes helped. New questions come from the sessions (files agents had to search
// for) or are written by hand. The list holds your questions and the suggestions; the pane on the right shows one.
import { useEffect, useState } from "react";
import { Empty, Panes, RowList } from "./simple-items.tsx";
import { day, errorText, plural } from "./simple-types.ts";
import { workspace } from "./workspace.tsx";

export type Verdict = "found" | "missed" | "waiting" | "not-run";
export type Tally = { versionId: string | null; found: number; missed: number; waiting: number; notRun: number; total: number; name: string | null; at?: string };
export type Question = {
  id: string; question: string; expected: string | null; expectedFile: string | null; origin: "session" | "hand" | "generated";
  from: { sessionId: string; intentId: string; goal: string | null } | null; now: Verdict; before: Verdict | null;
  answer: string | null; citedFile: string | null; route: string | null;
};
export type Suggestion = { key: string; question: string; expectedFile: string; sessions: number; sessionId: string; intentId: string; startedAt: string | null; goal: string | null; why: string };
export type Questions = {
  problem: string | null; filesChanged: boolean; now: Tally; before: Tally | null; list: Question[]; suggestions: Suggestion[];
  toRun: { now: number; before: number };
};

const VERDICT: Record<Verdict, string> = { found: "Found", missed: "Missed", waiting: "Needs a judge", "not-run": "Not run" };
const ROUTE: Record<string, string> = { entry: "in a start file", link: "by following links", search: "by searching", guess: "by guessing the path" };
const NEW = "new";

// "3 of 8 found", over the questions that have a result on that map.
export function score(tally: Tally) {
  return { found: tally.found, answered: tally.total - tally.notRun };
}

function Bar({ tally, label, faint }: { tally: Tally; label: string; faint?: boolean }) {
  const { found, answered } = score(tally);
  const part = (n: number) => `${tally.total ? (n / tally.total) * 100 : 0}%`;
  return <div className={faint ? "q-bar q-bar-faint" : "q-bar"}>
    <div className="q-bar-head"><span>{label}</span><b>{answered ? `${found} of ${answered} found` : "not run yet"}</b></div>
    <div className="q-track" aria-hidden>
      <i className="q-found" style={{ width: part(tally.found) }} /><i className="q-missed" style={{ width: part(tally.missed + tally.waiting) }} />
    </div>
    {tally.notRun > 0 && answered > 0 && <small>{tally.notRun} not run on this map yet</small>}
  </div>;
}

type Row = { id: string; question?: Question; suggestion?: Suggestion };

export function QuestionsView({ project, questions, files, running, failed, chosen, onChoose, openSession, onChanged }: {
  project: string; questions: Questions; files: string[]; running: boolean; failed: string | null; chosen: string | null; onChoose: (id: string | null) => void;
  openSession: (id: string) => void; onChanged: (note: string) => Promise<void>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const toRun = questions.toRun.now + questions.toRun.before;
  const rows: Row[] = [...questions.list.map((q) => ({ id: q.id, question: q })), ...questions.suggestions.map((s) => ({ id: `s:${s.key}`, suggestion: s }))];
  const current = chosen === NEW ? NEW : rows.find((row) => row.id === chosen)?.id ?? rows[0]?.id ?? NEW;
  const row = rows.find((item) => item.id === current);
  const run = async () => {
    setBusy(true); setProblem(null);
    try { await workspace("screen-questions-run", { project, confirmed: true, expect: toRun, byMap: true }); setConfirm(false); await onChanged("The questions are running. The page updates by itself when they finish."); }
    catch (failure) { setProblem(errorText(failure)); }
    finally { setBusy(false); }
  };
  const add = async (body: Record<string, unknown>) => {
    setProblem(null);
    try { await workspace("screen-question-add", { project, ...body }); return true; }
    catch (failure) { setProblem(errorText(failure)); return false; }
  };
  const remove = async (id: string) => {
    setProblem(null);
    const at = rows.findIndex((item) => item.id === id);
    try {
      await workspace("screen-question-remove", { project, id });
      // The question after it opens, or the one before when it was the last.
      const next = rows.filter((item) => item.id !== id)[Math.max(0, Math.min(at, rows.length - 2))];
      onChoose(next?.id ?? null);
      await onChanged("Question deleted, with its results.");
    } catch (failure) { setProblem(errorText(failure)); }
  };
  const fromSession = (item: Suggestion, question = item.question) => ({ question, expectedFile: item.expectedFile, session: `${item.sessionId}:${item.intentId}`, goal: item.goal ?? "" });
  const addAll = async () => {
    let added = 0;
    for (const item of questions.suggestions) if (await add(fromSession(item))) added += 1;
    await onChanged(`Added ${plural(added, "question")} from your sessions. Run them to measure.`);
  };

  return <div className="q">
    <div className="q-measure">
      <Bar tally={questions.now} label={questions.filesChanged ? "Last run (your files changed since)" : "Now"} />
      {questions.before ? <Bar tally={questions.before} label={`Before your fixes (${questions.before.name})`} faint />
        : <p className="s-muted s-small q-nobefore">After you apply a fix, the questions also run on the map from before it, so you see the change.</p>}
      <div className="q-run">
        {running ? <button type="button" className="s-button" disabled data-run-questions>Running the questions…</button>
          : !confirm ? <button type="button" className="s-button" disabled={!toRun || busy} onClick={() => setConfirm(true)} data-run-questions>
            {toRun ? `Run ${plural(toRun, "missing answer")}` : "All answers are up to date"}</button>
          : <div className="q-confirm" role="group" aria-label="Confirm the run">
            <p>An agent (Sonnet) gives {plural(toRun, "answer")}, using only the context files: {questions.toRun.now} on the current files{questions.before ? `, ${questions.toRun.before} on the map before your fixes` : ""}. About {toRun} to {toRun * 7} model calls.</p>
            <button type="button" className="s-button" disabled={busy} onClick={run}>Run now</button>
            <button type="button" className="s-button s-button-quiet" onClick={() => setConfirm(false)}>Cancel</button>
          </div>}
      </div>
    </div>
    {failed && <p className="s-error">The last run failed: {failed}</p>}
    {problem && <p className="s-error">{problem}</p>}
    {questions.problem && <p className="s-error">{questions.problem}</p>}

    <Panes showing={chosen !== null} onBack={() => onChoose(null)}
      list={<RowList label="Questions" rows={rows} chosen={current === NEW ? null : current} onChoose={onChoose}
        head={<div className="p-list-head">
          <button type="button" className={current === NEW ? "s-button" : "s-button s-button-quiet"} onClick={() => onChoose(NEW)}>Add a question</button>
          {questions.suggestions.length > 0 && <button type="button" className="s-button s-button-quiet" onClick={addAll} data-add-all>Add the {questions.suggestions.length} suggested</button>}
        </div>}
        row={(item) => item.question ? <>
          <span className="p-row-text"><b>{item.question.question}</b><small>{item.question.expectedFile ?? `"${item.question.expected}"`}</small></span>
          <span className="q-verdicts"><span className={`q-chip q-${item.question.now}`}>{VERDICT[item.question.now]}</span>
            {item.question.before && item.question.before !== "not-run" && item.question.before !== item.question.now && <small>was {VERDICT[item.question.before]}</small>}</span>
        </> : <>
          <span className="p-row-text"><span className="p-row-kind p-suggested">Suggested from a session</span><b>{item.suggestion!.question}</b></span>
        </>} />}
      detail={current === NEW || !row ? <AddQuestion files={files} onAdd={async (body) => { if (await add(body)) { await onChanged("Question added. Run it to measure."); return true; } return false; }} />
        : row.question ? <QuestionDetail key={row.id} q={row.question} before={!!questions.before} running={running} openSession={openSession} onDelete={() => remove(row.id)} />
        : <SuggestionDetail key={row.id} item={row.suggestion!} openSession={openSession}
            onAdd={async (text) => { if (await add(fromSession(row.suggestion!, text))) await onChanged("Question added. Run it to measure."); }} />} />
    {!rows.length && <Empty title="No question yet.">A question is something an agent must be able to answer from your context files. Your sessions suggest some after the first check.</Empty>}
  </div>;
}

function QuestionDetail({ q, before, running, openSession, onDelete }: { q: Question; before: boolean; running: boolean; openSession: (id: string) => void; onDelete: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  return <article className="p-detail" data-question={q.id}>
    <header className="p-detail-head"><div>
      <span className="p-row-kind">{q.origin === "session" ? "From a session" : q.origin === "generated" ? "Written by a model" : "Written by you"}</span>
      <h2>{q.question}</h2>
      <p>Expected answer: {q.expectedFile ? <code>{q.expectedFile}</code> : <q>{q.expected}</q>}</p>
    </div></header>
    <section className="p-block"><h3>Result</h3>
      <div className="q-results">
        {before && <div><span className="s-muted">Before your fixes</span><span className={`q-chip q-${q.before ?? "not-run"}`}>{VERDICT[q.before ?? "not-run"]}</span></div>}
        <div><span className="s-muted">Now</span><span className={`q-chip q-${q.now}`}>{VERDICT[q.now]}</span></div>
      </div>
      {q.now !== "not-run" && (q.citedFile || q.answer) ? <p className="q-answer">The agent answered{q.citedFile && <> with <code>{q.citedFile}</code></>}{q.route && ROUTE[q.route] ? `, found ${ROUTE[q.route]}` : ""}{q.answer ? <>: <q>{q.answer.slice(0, 300)}</q></> : "."}</p>
        : <p className="s-muted">Not run on the current files yet.</p>}
    </section>
    {q.from && <section className="p-block"><h3>Where it comes from</h3>
      <p>{q.from.goal ?? "A past session."} <button type="button" className="p-session" onClick={() => openSession(q.from!.sessionId)}>Session {q.from.sessionId.slice(0, 8)}</button></p>
    </section>}
    <footer className="p-actions">
      {!confirm ? <button type="button" className="s-button s-button-quiet" disabled={running} onClick={() => setConfirm(true)} data-delete-question>Delete question</button>
        : <>
          <span className="p-confirm-text">Delete this question and its results on every map? The measure then counts one question less.</span>
          <button type="button" className="s-button s-button-danger" disabled={busy} onClick={async () => { setBusy(true); await onDelete(); setBusy(false); }} data-confirm-delete>Delete</button>
          <button type="button" className="s-button s-button-quiet" onClick={() => setConfirm(false)}>Cancel</button>
        </>}
      {running && <span className="s-muted s-small">You can delete it when the questions finish running.</span>}
    </footer>
  </article>;
}

function SuggestionDetail({ item, openSession, onAdd }: { item: Suggestion; openSession: (id: string) => void; onAdd: (question: string) => Promise<void> }) {
  const [text, setText] = useState(item.question);
  const [busy, setBusy] = useState(false);
  return <article className="p-detail" data-suggestion={item.key}>
    <header className="p-detail-head"><div>
      <span className="p-row-kind p-suggested">Suggested from a session</span>
      <h2>{item.question}</h2>
      <p>{item.why}</p>
    </div></header>
    <section className="p-block"><h3>The question</h3>
      <form className="q-form" onSubmit={async (event) => { event.preventDefault(); setBusy(true); await onAdd(text.trim()); setBusy(false); }}>
        <label>Words<input value={text} onChange={(event) => setText(event.target.value)} /></label>
        <p className="s-muted s-small">Expected answer: <code>{item.expectedFile}</code>, the file the session needed.</p>
        <div className="p-actions"><button type="submit" className="s-button" disabled={busy || !text.trim()}>Add question</button></div>
      </form>
    </section>
    <section className="p-block"><h3>Where it comes from</h3>
      <p>{item.goal ?? "A past session."} <button type="button" className="p-session" onClick={() => openSession(item.sessionId)}>Session {item.sessionId.slice(0, 8)}{item.startedAt ? `, ${day(item.startedAt)}` : ""}</button>
        {item.sessions > 1 && <span className="s-muted"> and {plural(item.sessions - 1, "other session")}</span>}</p>
    </section>
  </article>;
}

function AddQuestion({ files, onAdd }: { files: string[]; onAdd: (body: Record<string, unknown>) => Promise<boolean> }) {
  const [question, setQuestion] = useState("");
  const [kind, setKind] = useState<"file" | "words">("file");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAnswer(""); }, [kind]);
  return <article className="p-detail">
    <header className="p-detail-head"><div>
      <h2>Add a question</h2>
      <p>Something an agent must be able to answer from your context files. The answer is a file, or a few words the answer must contain.</p>
    </div></header>
    <form className="q-form" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true);
      if (await onAdd({ question: question.trim(), ...(kind === "file" ? { expectedFile: answer.trim() } : { expected: answer.trim() }) })) { setQuestion(""); setAnswer(""); }
      setBusy(false);
    }}>
      <label>Question<input placeholder="For example: how do I run the tests?" value={question} onChange={(event) => setQuestion(event.target.value)} /></label>
      <div className="m-switch" role="group" aria-label="Kind of answer">
        <button type="button" aria-pressed={kind === "file"} onClick={() => setKind("file")}>The answer is a file</button>
        <button type="button" aria-pressed={kind === "words"} onClick={() => setKind("words")}>The answer has these words</button>
      </div>
      <label>{kind === "file" ? "File" : "Words"}<input list={kind === "file" ? "q-files" : undefined} value={answer} onChange={(event) => setAnswer(event.target.value)}
        placeholder={kind === "file" ? "Start typing a path, for example handbook/index.md" : "A few words, for example npm test"} /></label>
      <datalist id="q-files">{files.map((file) => <option key={file} value={file} />)}</datalist>
      <div className="p-actions"><button type="submit" className="s-button" disabled={busy || !question.trim() || !answer.trim()}>Add question</button></div>
    </form>
  </article>;
}
