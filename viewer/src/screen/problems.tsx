// Problems: where the handbook did not help the agent. The open problems in groups by type (Not followed, Out of date,
// Contradicts, Missing, Hard to find), each with one line of help ("{place}" is "handbook" or "project", kit.tsx placeName). A row opens in place: what happened with its dated
// evidence, where it is, the rule, the intents, and the fix with one button that says what it costs. At the end three
// folds, closed: Fixed, waiting to see; Works; Dismissed. Problems is the one place that writes a fix.
import { useEffect, useState, type ReactNode } from "react";
import { workspace } from "../workspace.tsx";
import { useScreen } from "./index.tsx";
import { Act, ActEnd, Btn, CardList, Cost, Detail, Diff, FileLink, Icon, Links, Notice, OpenRow, Row, Sub, TextBtn, UndoBar, WithCode, Working, day, placeName, shortPath, useOpenRow, type IconName } from "./kit.tsx";
import type { Problem, ProblemType, Settled, Version } from "./types.ts";
import "./problems.css";

// The types in the order of the prototype. Buried and Said twice are not measured, so they are not here.
const TYPES: Array<{ type: ProblemType; name: string; help: string; icon: IconName }> = [
  { type: "not-followed", name: "Not followed", help: "The rule was in the agent's context, and the agent broke it.", icon: "ban" },
  { type: "out-of-date", name: "Out of date", help: "The {place} says something you changed later.", icon: "clock" },
  { type: "contradicts", name: "Contradicts", help: "Two places say different things.", icon: "split" },
  { type: "missing", name: "Missing", help: "The {place} does not have it, so you had to explain it.", icon: "file-plus" },
  { type: "hard-to-find", name: "Hard to find", help: "The file exists, but no link leads to it, or the link does not say what the file holds, so agents searched.", icon: "search" },
];

type Fold = "fixed" | "works" | "dismissed";
type Note = { kind: "written"; file: string; versionId: string | null } | { kind: "dismissed"; id: string; title: string };
const failureText = (failure: unknown) => failure instanceof Error ? failure.message : String(failure);

export function ProblemsView() {
  const { data, place, viewed, replace } = useScreen();
  const [open, toggle] = useOpenRow();
  const [note, setNote] = useState<Note | null>(null);
  const { open: problems, fixed, works, dismissed } = data.problems;
  // A settled item named by the address opens its fold.
  const foldOf = (id: string | undefined): Fold | null => !id ? null
    : fixed.some((item) => item.id === id) ? "fixed" : works.some((item) => item.id === id) ? "works" : dismissed.some((item) => item.id === id) ? "dismissed" : null;
  const [folds, setFolds] = useState<Record<Fold, boolean>>(() => {
    const named = foldOf(place.open);
    return { fixed: named === "fixed", works: named === "works", dismissed: named === "dismissed" };
  });
  useEffect(() => {
    const named = foldOf(place.open);
    if (named) setFolds((now) => ({ ...now, [named]: true }));
  }, [place.open]);

  // A draft holds some fixes: on that draft those problems are fixed, not open.
  const draft: Version | undefined = data.versions.list.find((version) => version.id === viewed && version.draft);
  const inDraft = new Set(draft?.fixes.map((fix) => fix.id) ?? []);
  const shown = problems.filter((problem) => !inDraft.has(problem.id));
  const draftFixed = problems.filter((problem) => inDraft.has(problem.id));

  const written = (file: string, versionId: string | null) => {
    setNote({ kind: "written", file, versionId });
    setFolds((now) => ({ ...now, fixed: true }));
    if (place.open) replace({ ...place, open: undefined });
    window.scrollTo({ top: 0 });
  };
  const wasDismissed = (problem: Problem) => setNote({ kind: "dismissed", id: problem.id, title: problem.title });

  return <>
    {note && <NoteBar note={note} onDone={() => setNote(null)} />}
    {draft && draftFixed.length > 0 && <section data-draft-fixed>
      <h2 className="ps-h2">Fixed in this draft</h2>
      <CardList>{draftFixed.map((problem) => <Compact key={problem.id} id={problem.id} title={problem.title} where={problem.where} text={`In ${draft.name}`} />)}</CardList>
    </section>}
    {!shown.length && <p className="ps-view-intro">No open problem.</p>}
    {TYPES.map(({ type, name, help, icon }) => {
      const list = shown.filter((problem) => problem.type === type);
      if (!list.length) return null;
      return <section key={type} data-type={type}>
        <div className="ps-type-head"><Icon name={icon} /><div><div className="ps-type-name">{name}</div><div className="ps-type-help">{help.replace("{place}", placeName(data))}</div></div></div>
        <CardList>{list.map((problem) => <Row key={problem.id} id={problem.id} open={open === problem.id} onToggle={() => toggle(problem.id)}
          title={problem.title} meta={<><span className="ps-file">{problem.where}</span>{problem.newestAt ? ` · ${day(problem.newestAt)}` : ""}</>}>
          <ProblemDetail problem={problem} onWritten={written} onDismissed={wasDismissed} />
        </Row>)}</CardList>
      </section>;
    })}
    <Folds open={folds} onToggle={(fold) => setFolds((now) => ({ ...now, [fold]: !now[fold] }))} />
  </>;
}

// The green line after a write, or the bar with Undo after a dismiss.
function NoteBar({ note, onDone }: { note: Note; onDone: () => void }) {
  const { data, act, href } = useScreen();
  const [error, setError] = useState<string | null>(null);
  if (note.kind === "written") return <Notice>
    Written to <code>{shortPath(note.file)}</code>. It is in "Fixed, waiting to see" now. The {placeName(data)} is saved as a new version, so you can go back.
    {note.versionId && <> <a href={href({ tab: "versions", open: note.versionId })}>See the version</a></>}
  </Notice>;
  const undo = async () => {
    try { await act("screen-dismiss", { id: note.id, undo: true }); onDone(); } catch (failure) { setError(failureText(failure)); }
  };
  return <>
    <UndoBar onUndo={() => void undo()}>Dismissed: {note.title}. It is in "Dismissed" now.</UndoBar>
    {error && <p className="ps-error" role="alert">{error}</p>}
  </>;
}

function ProblemDetail({ problem, onWritten, onDismissed }: { problem: Problem; onWritten: (file: string, versionId: string | null) => void; onDismissed: (problem: Problem) => void }) {
  const { data, href, sessionHref } = useScreen();
  // Each file with its part of "where" ("handbook/index.md, line 14"), else the path.
  const parts = problem.where.split(/, (?=[^ ,]+\.\w+)/);
  // A broken rule quotes what the agent did (code). The other types quote your words.
  const words = problem.type !== "not-followed";
  const intents = problem.intents.map((id) => data.intents.list.find((intent) => intent.id === id)).filter((intent) => intent !== undefined);
  return <>
    <Sub>What happened</Sub>
    <div>{problem.what}</div>
    {problem.evidence.length > 0 && <ul className="ps-quotes ps-evidence">{problem.evidence.map((item, index) => {
      const link = item.sessionId ? sessionHref(item.sessionId) : undefined;
      const date = day(item.startedAt);
      return <li key={index}>
        {link ? <a className="ps-date" href={link}>{date}</a> : <span className="ps-date">{date}</span>}
        <span>
          {item.quotes?.map((quote, at) => words
            ? <q key={at} className="ps-ev-quote">{quote}</q>
            : <code key={at} className="ps-ev-quote">{quote}</code>)}
          {item.text && <span className="ps-ev-text">{item.text}</span>}
          {item.why && <span className="ps-why">{item.why}</span>}
        </span>
      </li>;
    })}</ul>}
    <Sub>Where</Sub>
    <div className="ps-where">{problem.files.map((path) => {
      const part = parts.find((text) => text === path || text.startsWith(`${path}, line `) || text.startsWith(`${path} (`));
      return <div key={path}><FileLink path={path} label={part ?? path} /></div>;
    })}</div>
    {problem.rule && <p className="ps-rule-quote"><q>{problem.rule}</q></p>}
    {intents.length > 0 && <Links>{intents.map((intent) => <a key={intent.id} href={href({ open: intent.id })}>Intent: {intent.name}</a>)}</Links>}
    <Sub>The fix</Sub>
    <FixBlock problem={problem} onWritten={onWritten} onDismissed={onDismissed} />
  </>;
}

// The lines of a unified diff, as the prototype shows them: the head lines left out, and the list sign of a changed
// markdown line dropped, so "-- Run it" reads "- Run it".
function diffLines(diff: string): Array<{ kind: "add" | "rm" | "ctx"; text: string }> {
  return diff.split("\n").filter((line) => line !== "" && !/^(---|\+\+\+|@@|diff |index |\\ No newline)/.test(line)).map((line) => {
    const kind = line[0] === "+" ? "add" as const : line[0] === "-" ? "rm" as const : "ctx" as const;
    const body = kind === "ctx" ? line.replace(/^ /, "") : line.slice(1).replace(/^- /, "");
    return { kind, text: kind === "ctx" ? `  ${body}` : `${line[0]} ${body}` };
  });
}

type Prepared = { ready: boolean; files: Array<{ path: string; patch: string; status: string }>; findings?: string[] };

// The fix: a known diff, a diff an agent prepares, or a text to give to your agent.
function FixBlock({ problem, onWritten, onDismissed }: { problem: Problem; onWritten: (file: string, versionId: string | null) => void; onDismissed: (problem: Problem) => void }) {
  const { data, project, act, href } = useScreen();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const fix = problem.fix;
  const job = data.job?.kind === "prepare" && data.job.id === problem.id ? data.job : null;
  const preparing = job?.state === "running";

  // An agent fix: read the prepared change when the row opens and when its job ends.
  useEffect(() => {
    if (fix.how !== "agent" || preparing) return;
    let live = true;
    workspace<Prepared>("screen-draft", { project })
      .then((answer) => { if (live) setPrepared(answer); })
      .catch(() => { if (live) setPrepared(null); });
    return () => { live = false; };
  }, [fix.how, preparing, project, job?.state]);

  const run = async (work: () => Promise<void>) => {
    setError(null); setBusy(true);
    try { await work(); } catch (failure) { setError(failureText(failure)); } finally { setBusy(false); }
  };
  const write = (body: Record<string, unknown>, file: string) => run(async () => {
    const answer = await act<{ applied?: { versionId?: string | null } }>("screen-apply", { id: problem.id, ...body });
    onWritten(file, answer?.applied?.versionId ?? null);
  });
  const dismiss = () => run(async () => { await act("screen-dismiss", { id: problem.id }); onDismissed(problem); });
  const copy = (text: string) => run(async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2400);
  });
  const dismissBtn = <TextBtn tight onClick={() => void dismiss()} data={{ "data-dismiss": "" }}>Dismiss</TextBtn>;
  const tryIt = <TextBtn tight href={href({ tab: "versions", sub: "new", fix: problem.id })}>Try it in a new version</TextBtn>;
  const drafts = data.versions.list.filter((version) => version.draft && version.fixes.some((item) => item.id === problem.id));
  const inDrafts = drafts.length > 0 && <p className="ps-now">This fix is in the draft {drafts.map((version, index) =>
    <span key={version.id}>{index ? " and " : ""}<a href={href({ tab: "versions", open: version.id })}>{version.name}</a></span>)}.</p>;
  const errorLine = error && <p className="ps-error" role="alert">{error}</p>;
  const copyAct = (prompt: string, extra?: ReactNode) => <Act>
    <Btn onClick={() => void copy(prompt)} disabled={busy} data={{ "data-copy": "" }}>Copy for your agent</Btn>
    <Cost>{copied ? "Copied. Paste it in a session of your agent." : "Copies the request. Nothing runs here."}</Cost>
    <ActEnd>{extra}{dismissBtn}</ActEnd>
  </Act>;

  if (fix.how === "diff" && fix.same) return <>
    <p className="ps-now">The suggested fix does not change the line.</p>
    {copyAct(fix.prompt)}
    {errorLine}
  </>;

  if (fix.how === "diff") return <>
    <Diff file={fix.file} lines={diffLines(fix.diff)} />
    {inDrafts}
    <Act>
      <Btn onClick={() => void write({ shown: fix.diff }, fix.file)} disabled={busy} data={{ "data-write": "" }}>Write the fix</Btn>
      <Cost>Saves a new version. No model calls.</Cost>
      <ActEnd>{tryIt}{dismissBtn}</ActEnd>
    </Act>
    {errorLine}
  </>;

  if (fix.how === "agent") {
    const target = fix.target ?? fix.files[0] ?? `the ${placeName(data)}`;
    const ready = prepared?.ready && (prepared.findings ?? []).includes(fix.reportId) ? prepared.files : null;
    if (preparing) return <Working>An agent writes the fix for {shortPath(target)} in a copy. The page updates by itself.</Working>;
    if (ready && ready.length) return <>
      {ready.map((file) => <Diff key={file.path} file={file.path} lines={diffLines(file.patch)} />)}
      {inDrafts}
      <Act>
        <Btn onClick={() => void write({ files: ready.map((file) => file.path) }, ready[0]!.path)} disabled={busy} data={{ "data-write": "" }}>Write the fix</Btn>
        <Cost>Saves a new version. No model calls.</Cost>
        <ActEnd>{tryIt}{dismissBtn}</ActEnd>
      </Act>
      {errorLine}
    </>;
    const ask = () => run(async () => { await act("screen-prepare", { id: problem.id, reportId: fix.reportId }); });
    const otherJob = data.job?.state === "running";
    return <>
      {fix.text && <p className="ps-now"><WithCode text={fix.text} /></p>}
      <Act>
        <Btn onClick={() => void ask()} disabled={busy || otherJob} data={{ "data-ask": "" }}>Ask an agent for a fix</Btn>
        <Cost>{otherJob ? "Another job of this project runs. Ask when it is over." : <>An agent changes <code>{target}</code> in a copy. One agent run (Sonnet). You see the diff first.</>}</Cost>
        <ActEnd>{dismissBtn}</ActEnd>
      </Act>
      {job?.state === "failed" && job.error && <p className="ps-error" role="alert">The agent could not write the fix: {job.error}</p>}
      {errorLine}
    </>;
  }

  if (fix.how === "rerun") return <>
    <p className="ps-now"><WithCode text={fix.text} /></p>
    {copyAct(fix.prompt, <TextBtn tight href={href({ tab: "tests", open: fix.questionId })}>Open the test</TextBtn>)}
    {errorLine}
  </>;

  return <>
    <p className="ps-now"><WithCode text={fix.text} /></p>
    {copyAct(fix.prompt)}
    {errorLine}
  </>;
}

// One row of a fold: the title, then where and what is known. A part that is empty is left out.
function Compact({ id, title, where, text, action }: { id: string; title: string; where: string; text: string; action?: ReactNode }) {
  const parts = [where, text].filter(Boolean);
  return <div className="ps-compact-row" data-open-id={id}>
    <span>{title}</span>
    {parts.length > 0 && <span className="ps-meta">{parts.map((part, index) => <span key={index}>{index ? " · " : ""}<WithCode text={part} /></span>)}</span>}
    {action}
  </div>;
}

// The line of a fold row, with the day of the write or the dismiss in local time.
function foldText(fold: Fold, item: Settled): string {
  const on = item.at ? day(item.at) : "";
  if (fold === "dismissed") return on ? `Dismissed on ${on}.` : item.text;
  if (fold === "fixed" && on) return `Written on ${on}. ${item.text}`.trim();
  return item.text;
}

function Folds({ open, onToggle }: { open: Record<Fold, boolean>; onToggle: (fold: Fold) => void }) {
  const { data, act } = useScreen();
  const [error, setError] = useState<string | null>(null);
  const putBack = async (item: Settled) => {
    setError(null);
    try { await act("screen-dismiss", { id: item.id, undo: true }); } catch (failure) { setError(failureText(failure)); }
  };
  const folds: Array<{ key: Fold; name: string; items: Settled[] }> = [
    { key: "fixed", name: "Fixed, waiting to see", items: data.problems.fixed },
    { key: "works", name: "Works", items: data.problems.works },
    { key: "dismissed", name: "Dismissed", items: data.problems.dismissed },
  ];
  const shown = folds.filter((fold) => fold.items.length);
  if (!shown.length) return null;
  return <>
    <CardList className="ps-folds">{shown.map((fold) => <div key={fold.key} className="ps-row-block" data-fold={fold.key}>
      <OpenRow id={`fold-${fold.key}`} open={open[fold.key]} onToggle={() => onToggle(fold.key)} className="ps-fold-row" title={fold.name} side={String(fold.items.length)} controls={`ps-fold-${fold.key}`} />
      <Detail open={open[fold.key]} id={`ps-fold-${fold.key}`} className="ps-fold-body">
        {fold.items.map((item) => <Compact key={item.id} id={item.id} title={item.title} where={item.where} text={foldText(fold.key, item)}
          action={fold.key === "dismissed" ? <TextBtn onClick={() => void putBack(item)} data={{ "data-put-back": "" }}>Put back</TextBtn> : undefined} />)}
      </Detail>
    </div>)}</CardList>
    {error && <p className="ps-error" role="alert">{error}</p>}
  </>;
}
