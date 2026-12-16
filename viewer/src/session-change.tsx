import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { SessionProblems } from "../server/session-problems.js";
import type { HomeChangeDetail } from "../server/home.js";
import { routeHash } from "./common.tsx";
import { ProjectShell } from "./app-shell.tsx";
import { ArrowLink, message, PageError, PageLoading, reportTime } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";

export function RelatedProblems({ project, related }: { project: string; related: SessionProblems }) {
  return <>
    {related.problems.length > 0 && <section className="page-related" aria-labelledby="related-problems"><div className="page-head"><h2 id="related-problems">Problems from this session</h2></div>
      <ul className="page-list">{related.problems.map(problem =>
        <li key={problem.id}><a className="page-related-title" href={routeHash({ screen: "project", key: project, tab: "problems", open: problem.id })}>{problem.title}</a>
          {/* Every row shows its way forward: Review fix when a fix waits, else Open. The title links to the same problem,
              so Open is for the pointer only and stays out of the tab order. */}
          {problem.reviewFix ? <a className="page-link" href={routeHash({ screen: "project", key: project, tab: "problems", open: problem.id, fix: problem.id })}>Review fix<ArrowRight size={14} aria-hidden="true" /></a>
            : <a className="page-link page-related-open" href={routeHash({ screen: "project", key: project, tab: "problems", open: problem.id })} tabIndex={-1} aria-hidden="true">Open<ArrowRight size={14} aria-hidden="true" /></a>}</li>)}</ul></section>}
    {related.problemError && <p role="status">{related.problemError}</p>}
  </>;
}

function SessionUndo({ view, onUndo }: { view: HomeChangeDetail; onUndo: (time: string) => void }) {
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const undo = async () => {
    setBusy(true);
    setError("");
    try {
      const result = await workspace<{ time: string }>("home-undo", { instance: view.name, id: view.id, scope: "selected" });
      onUndo(result.time);
    } catch (failure) { setError(message(failure)); }
    finally { setBusy(false); }
  };
  return <div className="change-undo">{confirm ? <>
    <p>Restore the {view.files.length === 1 ? "file" : "files"} above to the state before this change?</p>
    <button className="page-act" disabled={busy} onClick={() => void undo()}>{busy ? "Restoring files…" : "Restore files"}</button>
    <button className="page-quiet" disabled={busy} onClick={() => { setConfirm(false); setError(""); }}>Cancel</button>
    {error && <p role="alert">{error}</p>}
  </> : <button className="page-act" onClick={() => setConfirm(true)}>Undo this change</button>}</div>;
}

function FileEvidence({ items, hasPatch }: { items: HomeChangeDetail["items"]; hasPatch: boolean }) {
  if (!items.length) return <p className="page-dim">No source quote was saved for this file.</p>;
  const reasons = new Map<string, typeof items>();
  for (const item of items) {
    const group = reasons.get(item.reason);
    if (group) group.push(item);
    else reasons.set(item.reason, [item]);
  }
  return <>{[...reasons].map(([reason, group]) => <div className="change-source" key={reason}>
    {reason && <p><strong>Why this changed</strong> {reason}</p>}
    {group.map((item, index) => <div key={index}>
      {!hasPatch && item.action && <p className="page-dim">{item.action === "removed" ? "Removed from the handbook" : "Replacement wording"}</p>}
      {(items.length > 1 || !hasPatch) && item.sentence && item.sentence !== item.quote && <b>{item.sentence}</b>}
      {item.quote ? <><div className="page-dim">{item.origin?.startsWith("memory:") ? "From project memory" : "From the session"}</div><blockquote>{item.quote}</blockquote></> : <p>No source quote was saved.</p>}
    </div>)}
  </div>)}</>;
}

export function SessionChangePage({ view, onUndo }: { view: HomeChangeDetail; onUndo?: (time: string) => void }) {
  const guide = (path: string) => path === "index.md" || path.endsWith("/index.md");
  const files = [...view.files].sort((a, b) => Number(guide(a.path)) - Number(guide(b.path)));
  return <main className="page-main session-change">
    <a className="page-back" href={routeHash({ screen: "home", name: view.name })}><ArrowLeft size={14} aria-hidden="true" />Handbook</a>
    <h1>{view.title}</h1>
    <div className="page-where"><time dateTime={view.time}>{reportTime(view.time)}</time>{view.undone && <strong>Undone</strong>}</div>
    {!files.length && <p>{view.id ? "The saved file comparison is unavailable." : <>Nothing added to the handbook.{!view.left.length && " This result has no saved reason."}</>}</p>}
    {view.missingRecord && [...new Set(view.items.map(item => item.file))].map(path => <section key={path} className="change-file">
      <h2>{path}</h2><FileEvidence items={view.items.filter(item => item.file === path)} hasPatch={false} />
    </section>)}
    {view.project && <RelatedProblems project={view.project} related={view} />}
    {files.map((file, index) => {
      const items = view.items.filter(item => item.file === file.path);
      return <details key={file.path} className="change-file" open={index === 0}>
        <summary><span>{file.path}</span><small>{file.kind}</small></summary>
        {file.patch && <pre aria-label="Lines removed and added">{file.patch.split("\n").map((line, i) => {
          const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
          if (hunk) return <span key={i} className="page-dim">Line {hunk[3] === "0" ? hunk[1] : hunk[2]}{"\n"}</span>;
          // A space after the sign, so an added list line reads "+ - One city", not "+- One city" (which looks like ±).
          const sign = line.startsWith("+") ? "plus" : line.startsWith("-") ? "minus" : null;
          return <span key={i} className={sign ?? "page-dim"}>{sign ? `${line[0]} ${line.slice(1)}` : line}{"\n"}</span>;
        })}</pre>}
        {file.issue && <p>{file.issue}</p>}
        <FileEvidence items={items} hasPatch={!!file.patch} />
      </details>;
    })}
    {view.left.length > 0 && <details open={files.length === 0}><summary>Left out ({view.left.length})</summary><ul>{view.left.map((text, i) => <li key={i}>{text}</li>)}</ul></details>}
    {view.id && !view.missingRecord && !view.undone && onUndo && <SessionUndo view={view} onUndo={onUndo} />}
    {view.captureDir && <p className="session-change-more"><ArrowLink href={routeHash({ screen: "capture", instance: view.traces, dir: view.captureDir, piece: null, step: null })}>Capture details</ArrowLink></p>}
  </main>;
}

export function SessionChangeScreen({ name, id, receipt }: { name: string; id?: string; receipt?: string }) {
  const [view, setView] = useState<HomeChangeDetail>();
  const [error, setError] = useState(""), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    workspace<HomeChangeDetail>("home-change", { instance: name, ...(id ? { id } : { receipt }) }).then(next => {
      if (live) setView(next);
    }, failure => { if (live) setError(message(failure)); });
    return () => { live = false; };
  }, [name, id, receipt, attempt]);
  return <div className="inspection-app home-app"><ProjectShell noProjectFolder={!!view && !view.project} pageTitle="Handbook changes" name={name} project={view?.project} traces={view?.traces} running={false} dashboard current="files" page="Handbook changes">
    {view ? <SessionChangePage view={view} onUndo={time => setView({ ...view, undone: time })} /> : <main className="page-main"><h1>Handbook changes</h1>{error
      ? <PageError actions={<><a className="page-act page-act-link" href={routeHash({ screen: "home", name })}>Open handbook changes</a><button className="page-quiet" onClick={() => { setError(""); setAttempt(a => a + 1); }}>Try again</button></>}>{error}</PageError>
      : <PageLoading />}</main>}
  </ProjectShell></div>;
}
