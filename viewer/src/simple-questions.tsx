// The questions of the project screen: the measure of the context. Each question must be answerable from the context
// files, with a few words or a file as the expected answer. They run on the current files and on the map from before
// the fixes, so one number says if the fixes helped. New questions come from the sessions (files agents had to search
// for) or are written by hand.
import { useState } from "react";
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
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
const ROUTE: Record<string, string> = { entry: "in a start file", link: "by following links", search: "by searching", guess: "by guessing the path" };

// "3 of 8 found", over the questions that have a result on that map.
export function score(tally: Tally) {
  const answered = tally.total - tally.notRun;
  return { found: tally.found, answered };
}

export function Bar({ tally, label, faint }: { tally: Tally; label: string; faint?: boolean }) {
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

export function QuestionsSection({ project, questions, files, running, openSession, onChanged }: {
  project: string; questions: Questions; files: string[]; running: boolean; openSession: (id: string) => void; onChanged: (note: string) => Promise<void>;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const toRun = questions.toRun.now + questions.toRun.before;
  const run = async () => {
    setBusy(true); setProblem(null);
    try { await workspace("screen-questions-run", { project, confirmed: true, expect: toRun }); setConfirm(false); await onChanged("The questions are running. The page updates by itself when they finish."); }
    catch (failure) { setProblem(errorText(failure)); }
    finally { setBusy(false); }
  };
  const add = async (body: Record<string, unknown>, note: string) => {
    setProblem(null);
    try { await workspace("screen-question-add", { project, ...body }); await onChanged(note); return true; }
    catch (failure) { setProblem(errorText(failure)); return false; }
  };

  return <div className="q">
    <div className="q-measure">
      <Bar tally={questions.now} label={questions.filesChanged ? "Last run (your files changed since)" : "Now"} />
      {questions.before ? <Bar tally={questions.before} label={`Before your fixes (${questions.before.name})`} faint />
        : <p className="s-muted s-small q-nobefore">After you apply a fix, the questions also run on the map from before it, so you see the change.</p>}
      <div className="q-run">
        {running ? <button type="button" className="s-button" disabled data-run-questions>Running the questions…</button>
          : !confirm ? <button type="button" className="s-button" disabled={!toRun || busy} onClick={() => setConfirm(true)} data-run-questions>
            {toRun ? `Run ${toRun} missing answer${toRun === 1 ? "" : "s"}` : "All answers are up to date"}</button>
          : <div className="q-confirm" role="group" aria-label="Confirm the run">
            <p>An agent (Sonnet) gives {toRun} answer{toRun === 1 ? "" : "s"}, using only the context files: {questions.toRun.now} on the current files{questions.before ? `, ${questions.toRun.before} on the map before your fixes` : ""}. About {toRun} to {toRun * 7} model calls.</p>
            <button type="button" className="s-button" disabled={busy} onClick={run}>Run now</button>
            <button type="button" className="s-button s-button-quiet" onClick={() => setConfirm(false)}>Cancel</button>
          </div>}
      </div>
    </div>
    {problem && <p className="s-error">{problem}</p>}
    {questions.problem && <p className="s-error">{questions.problem}</p>}

    {questions.list.length > 0 && <table className="q-table">
      <thead><tr><th>Question</th><th>Expected answer</th>{questions.before && <th>Before</th>}<th>Now</th></tr></thead>
      <tbody>{questions.list.map((q) => <tr key={q.id} data-question={q.id}>
        <td>
          <b>{q.question}</b>
          <small>{q.origin === "session" && q.from ? <>From <button type="button" className="s-link" onClick={() => openSession(q.from!.sessionId)}>session {q.from.sessionId.slice(0, 8)}</button>{q.from.goal ? `: ${q.from.goal}` : ""}</>
            : q.origin === "generated" ? "Written by a model from your sessions" : "Written by you"}</small>
          {q.now !== "not-run" && (q.citedFile || q.answer) && <small className="q-answer">The agent answered {q.citedFile && <>with <code>{q.citedFile}</code></>}{q.route && ROUTE[q.route] ? `, found ${ROUTE[q.route]}` : ""}{q.answer && !q.citedFile ? `: "${q.answer.slice(0, 160)}"` : ""}.</small>}
        </td>
        <td>{q.expectedFile ? <code>{q.expectedFile}</code> : <span>"{q.expected}"</span>}</td>
        {questions.before && <td><span className={`q-chip q-${q.before ?? "not-run"}`}>{VERDICT[q.before ?? "not-run"]}</span></td>}
        <td><span className={`q-chip q-${q.now}`}>{VERDICT[q.now]}</span></td>
      </tr>)}</tbody>
    </table>}
    {!questions.list.length && <div className="s-empty"><p><b>No question yet.</b> A question is something an agent must be able to answer from your context files. Start with the ones your sessions suggest below.</p></div>}

    {questions.suggestions.length > 0 && <div className="q-suggest" data-suggestions>
      <div className="q-suggest-head">
        <h3>Suggested from your sessions</h3>
        <button type="button" className="s-button s-button-quiet" onClick={async () => {
          let added = 0;
          for (const item of questions.suggestions) if (await add({ question: item.question, expectedFile: item.expectedFile, session: `${item.sessionId}:${item.intentId}`, goal: item.goal ?? "" }, "")) added += 1;
          await onChanged(`Added ${added} question${added === 1 ? "" : "s"} from your sessions.`);
        }}>Add all {questions.suggestions.length}</button>
      </div>
      <p className="s-muted s-small">Files agents needed but did not reach through a link. Each one becomes a question with the file as its answer. You can change the words first.</p>
      <ul>{questions.suggestions.map((item) => <SuggestionRow key={item.key} item={item} openSession={openSession}
        onAdd={(question) => add({ question, expectedFile: item.expectedFile, session: `${item.sessionId}:${item.intentId}`, goal: item.goal ?? "" }, "Question added.")} />)}</ul>
    </div>}

    <AddQuestion files={files} onAdd={(body) => add(body, "Question added.")} />
  </div>;
}

function SuggestionRow({ item, openSession, onAdd }: { item: Suggestion; openSession: (id: string) => void; onAdd: (question: string) => Promise<boolean> }) {
  const [text, setText] = useState(item.question);
  const [busy, setBusy] = useState(false);
  return <li data-suggestion={item.key}>
    <input aria-label={`Question for ${item.expectedFile}`} value={text} onChange={(event) => setText(event.target.value)} />
    <span className="q-suggest-file">Answer: <code>{item.expectedFile}</code></span>
    <small>{item.why} <button type="button" className="s-link" onClick={() => openSession(item.sessionId)}>Session {item.sessionId.slice(0, 8)}</button>{item.sessions > 1 ? ` and ${item.sessions - 1} more` : ""}{item.goal ? `: ${item.goal}` : ""}</small>
    <button type="button" className="s-button s-button-quiet" disabled={busy || !text.trim()} onClick={async () => { setBusy(true); await onAdd(text.trim()); setBusy(false); }}>Add</button>
  </li>;
}

function AddQuestion({ files, onAdd }: { files: string[]; onAdd: (body: Record<string, unknown>) => Promise<boolean> }) {
  const [question, setQuestion] = useState("");
  const [kind, setKind] = useState<"file" | "words">("file");
  const [answer, setAnswer] = useState("");
  return <form className="q-add" onSubmit={async (event) => {
    event.preventDefault();
    if (await onAdd({ question: question.trim(), ...(kind === "file" ? { expectedFile: answer.trim() } : { expected: answer.trim() }) })) { setQuestion(""); setAnswer(""); }
  }}>
    <h3>Add a question</h3>
    <input aria-label="Question" placeholder="For example: how do I run the tests?" value={question} onChange={(event) => setQuestion(event.target.value)} />
    <div className="q-add-answer">
      <div className="m-switch" role="group" aria-label="Kind of answer">
        <button type="button" aria-pressed={kind === "file"} onClick={() => setKind("file")}>A file</button>
        <button type="button" aria-pressed={kind === "words"} onClick={() => setKind("words")}>A few words</button>
      </div>
      <input aria-label="Expected answer" list={kind === "file" ? "q-files" : undefined} value={answer} onChange={(event) => setAnswer(event.target.value)}
        placeholder={kind === "file" ? "The file that holds the answer" : "Words the answer must contain"} />
      <datalist id="q-files">{files.map((file) => <option key={file} value={file} />)}</datalist>
      <button type="submit" className="s-button s-button-quiet" disabled={!question.trim() || !answer.trim()}>Add question</button>
    </div>
  </form>;
}
