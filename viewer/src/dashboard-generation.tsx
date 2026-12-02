import { useEffect, useState } from "react";
import type {
  BenchGenerateEstimate, BenchGenerateRun, BenchGeneratedBatch, BenchGeneratedReply, BenchSaveGeneratedReply, BenchWorking,
} from "../server/dashboard-data.js";
import type { HealthTarget } from "./project-health.tsx";
import { message, plural } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";

type GenerationScreen = {
  run: BenchGenerateRun;
  estimate?: BenchGenerateEstimate;
  batch?: BenchGeneratedBatch;
};

const idle: GenerationScreen = { run: { state: "none" } };

export function GenerateQuestions({ target, version, revision, reportKey, recentBatchId, reportProblem, benchmarkRunning, refresh, close }: {
  target: HealthTarget;
  version: BenchWorking | null;
  revision?: string;
  reportKey?: string | null;
  recentBatchId?: string;
  reportProblem?: string | null;
  benchmarkRunning: boolean;
  refresh: () => Promise<void>;
  close: () => void;
}) {
  const instance = "instance" in target ? target.instance : undefined;
  const project = "project" in target ? target.project : undefined;
  const versionId = version?.versionId;
  const [screen, setScreen] = useState<GenerationScreen>(idle);
  const [request, reload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [readingError, setReadingError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"start" | "stop" | "save" | null>(null);
  const [selection, setSelection] = useState<{ batchId: string; ids: string[] }>();
  const [saved, setSaved] = useState("");
  const [newDraft, setNewDraft] = useState(false);

  useEffect(() => {
    if (busy) return;
    let active = true;
    let timer: number | undefined;
    const scope = { instance, project };
    const read = async () => {
      try {
        const run = await workspace<BenchGenerateRun>("health-bench-generate-status", scope);
        const estimate = run.state !== "running" && versionId && revision
          ? await workspace<BenchGenerateEstimate>("health-bench-generate-estimate", { ...scope, versionId })
          : undefined;
        const runBatch = run.versionId === versionId && run.state === "done" ? run.batchId : undefined;
        const batchId = runBatch ?? recentBatchId;
        const batch = estimate?.batch ?? (run.state !== "running" && batchId
          ? (await workspace<BenchGeneratedReply>("health-bench-generated", { ...scope, batchId })).batch
          : undefined);
        if (!active) return;
        setScreen({ run, estimate, batch });
        setReadingError(null);
        if (run.state === "running") timer = window.setTimeout(read, 1200);
      } catch (failure) {
        if (active) setReadingError(message(failure));
      } finally {
        if (active) setLoading(false);
      }
    };
    void read();
    return () => { active = false; window.clearTimeout(timer); };
  }, [instance, project, versionId, revision, reportKey, recentBatchId, request, busy]);

  const { run, estimate, batch } = screen;
  const running = run.state === "running";
  const outdated = !!batch && (batch.stale || batch.versionId !== versionId || batch.revision !== revision);
  const canStart = estimate?.available === true && !!estimate.reportKey && !estimate.batch &&
    estimate.versionId === versionId && estimate.revision === revision;
  const review = newDraft && canStart ? undefined : batch;
  const usable = review && !outdated && !readingError && selection?.batchId === review.id
    ? selection.ids.filter((id) => review.candidates.some((candidate) => candidate.id === id && candidate.selectable))
    : [];
  const act = async (action: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(action); setActionError(null); setSaved("");
    try { await work(); } catch (failure) { setActionError(message(failure)); } finally { setBusy(null); }
  };
  return <div className="dash-confirm dash-generation" data-dash-generate="">
    {readingError && <p className="page-problem" role="alert">{readingError}</p>}
    {actionError && <p className="page-problem" role="alert">{actionError}</p>}
    {run.state === "error" && !actionError && <p className="page-problem" role="alert">{run.error ?? "Question generation did not finish."}</p>}
    {run.state === "stopped" && <p role="status">Question generation stopped.</p>}
    {saved && <p role="status">{saved}</p>}
    {loading && <div className="dash-active">
      <p role="status">Loading question generation</p>
      <button type="button" className="page-quiet" onClick={close}>Cancel</button>
    </div>}
    {(readingError || actionError) && <button type="button" className="page-act" disabled={!!busy} onClick={() => {
      setActionError(null); reload((value) => value + 1);
    }}>Reload</button>}
    {running ? <div className="dash-active">
      <p className="dash-run" role="status" data-dash-generate-progress=""><i aria-hidden="true" />Generating questions</p>
      <button type="button" className="page-act" disabled={!!busy} onClick={() => void act("stop", async () => {
        const next = await workspace<BenchGenerateRun>("health-bench-generate-stop", target);
        setScreen({ run: next });
      })}>{busy === "stop" ? "Stopping" : "Stop"}</button>
    </div> : !loading && <>
      {review ? <>
        <GeneratedQuestions batch={review} stale={outdated} chosen={usable} disabled={!!busy || benchmarkRunning || !!readingError}
          toggle={(id) => setSelection({ batchId: review.id, ids: usable.includes(id) ? usable.filter((value) => value !== id) : [...usable, id] })} />
        <div className="dash-form-line">
          {!outdated && review.candidates.some((candidate) => candidate.selectable) && <button type="button" className="page-act"
            disabled={!usable.length || !!busy || benchmarkRunning} data-dash-generate-save="" onClick={() => void act("save", async () => {
              const { batch: updated, imported } = await workspace<BenchSaveGeneratedReply>("health-bench-save-generated", {
                ...target, versionId: review.versionId, revision: review.revision, batchId: review.id, candidateIds: usable,
              });
              setScreen((current) => ({ ...current, batch: updated }));
              setSelection(undefined);
              setSaved(imported.added ? `Saved ${plural(imported.added, "question", "questions")}.` : "There were no new questions to save.");
              await refresh();
            })}>{busy === "save" ? "Saving" : "Save selected questions"}</button>}
          {canStart && !readingError && <button type="button" className="page-act" disabled={!!busy || benchmarkRunning} onClick={() => setNewDraft(true)}>Generate a new draft</button>}
          <button type="button" className="page-quiet" onClick={close} disabled={!!busy}>Done</button>
        </div>
      </> : <>
        {!version ? <p>Save a version to generate questions.</p>
          : !revision ? <p>Update context-health to generate questions.</p>
          : !readingError && !canStart ? <p>{estimate?.reason ?? reportProblem ?? "Analyze project sessions to generate questions."}</p>
          : canStart && !readingError && <>
            <GenerationConfirmation version={version.name} />
            <button type="button" className="page-main-act" disabled={!!busy || benchmarkRunning} data-dash-generate-start=""
              onClick={() => void act("start", async () => {
                const next = await workspace<BenchGenerateRun>("health-bench-generate-start", {
                  ...target, versionId: estimate.versionId, revision: estimate.revision, reportKey: estimate.reportKey, retryToken: estimate.retryToken, confirmed: true,
                });
                setScreen({ run: next });
                setSelection(undefined);
                setNewDraft(false);
              })}>{busy === "start" ? "Starting" : "Start"}</button>
          </>}
        <button type="button" className="page-quiet" onClick={close} disabled={!!busy}>Cancel</button>
      </>}
    </>}
  </div>;
}

export function GenerationConfirmation({ version }: { version: string }) {
  return <div data-dash-generate-confirm="">
    <p>An agent reads the context files in <strong>{version}</strong> and a summary of your tasks and corrections from analyzed sessions, then drafts questions about that work.</p>
    <p>gcontext checks quotes against the saved files or your corrections. You review the draft and choose which questions to save.</p>
  </div>;
}

export function GeneratedQuestions({ batch, stale, chosen, disabled, toggle }: {
  batch: BenchGeneratedBatch; stale: boolean; chosen: string[]; disabled: boolean; toggle: (id: string) => void;
}) {
  const rows = batch.candidates.filter((candidate) => candidate.selectable || (stale && candidate.status === "stale" && candidate.check.kept));
  return <div data-dash-generated="">
    {stale && <p role="status">These questions came from a different version. Generate a draft for this version to save questions here.</p>}
    {!rows.length ? <p>{batch.candidates.some((candidate) => candidate.status === "saved") ? "All available questions from this draft are saved." : "This draft has no questions to save."}</p>
      : <ul className="page-list dash-generated-list">
        {rows.map((candidate) => <li key={candidate.id}>
          <label className="dash-generated-question">
            <input type="checkbox" checked={chosen.includes(candidate.id)} disabled={disabled || stale} onChange={() => toggle(candidate.id)} />
            <span>{candidate.question}</span>
          </label>
          <dl className="dash-answer">
            <div><dt>Expected answer</dt><dd>{candidate.answer}</dd></div>
          </dl>
          {candidate.inContext && candidate.source ? <details className="page-more">
            <summary><code>{candidate.source}</code></summary>
            {candidate.quote && <blockquote>{candidate.quote}</blockquote>}
          </details> : <>
            <p className="dash-generated-gap">The saved context files did not contain this answer.</p>
            {candidate.quote && <details className="page-more">
              <summary>From your corrections</summary>
              <blockquote>{candidate.quote}</blockquote>
            </details>}
          </>}
        </li>)}
      </ul>}
    {batch.setProblems.length > 0 && <details className="page-more">
      <summary>Gaps in the draft</summary>
      <ul>{batch.setProblems.map((problem, index) => <li key={index}>{problem}</li>)}</ul>
    </details>}
  </div>;
}
