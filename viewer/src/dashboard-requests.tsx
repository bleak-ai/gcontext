import { useEffect, useState } from "react";
import type { BenchInspectOperation, BenchInspectReply, BenchInspectStep, BenchVersion } from "../server/dashboard-data.js";
import type { HealthTarget } from "./project-health.tsx";
import { CopyText } from "./call-inspector.tsx";
import { message } from "./page-kit.tsx";
import { workspace } from "./workspace.tsx";

const operationNames: Record<BenchInspectOperation, string> = {
  analysis: "Analyze sessions",
  benchmark: "Run questions",
  generate: "Generate from project",
};

type VersionChoice = Pick<BenchVersion, "id" | "name">;
type InspectorProps = {
  target: HealthTarget;
  operation: BenchInspectOperation;
  versions?: readonly VersionChoice[];
  versionId?: string;
  versionRevision?: string;
};

export function RequestInspector(props: InspectorProps) {
  const [open, setOpen] = useState(false);
  const scope = "instance" in props.target ? `instance:${props.target.instance}` : `project:${props.target.project}`;
  return <details className="page-more dash-requests" data-dash-inspect={props.operation} onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Inspect requests</summary>
    {open && <RequestChoices key={JSON.stringify([scope, props.operation, props.versionId, props.versionRevision])} {...props} />}
  </details>;
}

function RequestChoices({ target, operation, versions, versionId }: InspectorProps) {
  const [choice, setChoice] = useState<BenchInspectOperation>();
  const [version, setVersion] = useState(versionId);
  const operationId = choice ?? operation;
  const benchmark = versions !== undefined;
  return <>
    {benchmark && <div className="dash-form-line dash-request-controls">
      <label>Action<select value={operationId} onChange={(event) => setChoice(event.target.value as BenchInspectOperation)}>
        <option value="benchmark">{operationNames.benchmark}</option>
        <option value="generate">{operationNames.generate}</option>
      </select></label>
      {versions.length > 0 && <label>Saved version<select value={version ?? ""} onChange={(event) => setVersion(event.target.value || undefined)}>
        {!versionId && <option value="">Current version</option>}
        {versions.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>}
    </div>}
    <Requests key={operationId + ":" + (version ?? "")} target={target} operation={operationId} versionId={version} />
  </>;
}

function runLabel(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function Requests({ target, operation, versionId }: InspectorProps) {
  const [runs, setRuns] = useState<BenchInspectReply["runs"]>([]);
  const [runId, setRunId] = useState("");
  const [attempt, retry] = useState(0);
  const [read, setRead] = useState<{ runId: string; attempt: number; reply?: BenchInspectReply; error?: string }>();
  const instance = "instance" in target ? target.instance : undefined;
  const project = "project" in target ? target.project : undefined;
  useEffect(() => {
    let active = true;
    void workspace<BenchInspectReply>("health-bench-inspect-requests", { instance, project, operation, versionId, runId: runId || undefined })
      .then(
        (reply) => { if (active) { setRuns(reply.runs); setRead({ runId, attempt, reply }); } },
        (failure: unknown) => { if (active) setRead({ runId, attempt, error: message(failure) }); },
      );
    return () => { active = false; };
  }, [instance, project, operation, versionId, runId, attempt]);
  const current = read?.runId === runId && read.attempt === attempt ? read : undefined;
  return <div className="dash-request-panel">
    <div className="dash-form-line dash-request-controls">
      <label>Run<select value={runId} onChange={(event) => setRunId(event.target.value)}>
        <option value="">What would run</option>
        {runs.map(({ id, startedAt }) => <option key={id} value={id}>Recorded {runLabel(startedAt)}</option>)}
      </select></label>
      <button type="button" className="page-quiet" onClick={() => retry((value) => value + 1)} disabled={!current}>
        {current?.error ? "Try again" : "Reload"}
      </button>
    </div>
    {!current ? <p role="status">Loading requests</p>
      : current.error ? <p className="page-problem" role="alert">{current.error}</p>
      : current.reply && <RequestDetails key={runId} reply={current.reply} recorded={!!runId} />}
  </div>;
}

export function RequestDetails({ reply, recorded }: { reply: BenchInspectReply; recorded: boolean }) {
  const [selected, setSelected] = useState(0);
  const steps = (recorded ? reply.recorded?.steps : reply.preview.steps) ?? [];
  const step = steps[selected] ?? steps[0];
  return <div data-dash-request-view={recorded ? "recorded" : "preview"}>
    {!recorded && reply.preview.note && <p>{reply.preview.note}</p>}
    {!recorded && !reply.runs.length && <p>No recorded requests are available.</p>}
    {steps.length > 1 && <div className="dash-request-controls">
      <label>Request<select value={String(step === steps[selected] ? selected : 0)} onChange={(event) => setSelected(Number(event.target.value))}>
        {steps.map(({ label, requestedAt }, index) => <option key={index} value={index}>{requestedAt ? `${label} · ${runLabel(requestedAt)}` : label}</option>)}
      </select></label>
    </div>}
    {step ? <RequestStep key={selected} step={step} recorded={recorded} /> : recorded
      ? <p>The exact requests were unavailable for this run.</p>
      : !reply.preview.note && <p>There are no requests to preview.</p>}
  </div>;
}

function RequestStep({ step, recorded }: { step: BenchInspectStep; recorded: boolean }) {
  return <>
    <p><strong>{step.label}</strong></p>
    {step.note && <p>{step.note}</p>}
    <dl className="dash-answer">
      <div><dt>{recorded ? "Ran in" : "Runs in"}</dt><dd>{step.location}</dd></div>
      <div><dt>Working folder</dt><dd>{step.cwd ? <code>{step.cwd}</code>
        : recorded ? "The working folder was not recorded." : "The working folder is set when the request runs."}</dd></div>
      {step.tools.length > 0 && <div><dt>Tools available</dt><dd>{step.tools.join(", ")}</dd></div>}
    </dl>
    {step.files && step.files.length > 0 && <details className="page-more">
      <summary>Files available to the request</summary>
      <ul>{step.files.map((file) => <li key={file}><code>{file}</code></li>)}</ul>
    </details>}
    {step.prompt ? <RequestText label="Prompt" copyLabel="Copy prompt" text={step.prompt} />
      : <p>{recorded ? "The prompt was not recorded." : "The exact prompt is unavailable before the run."}</p>}
    {step.input !== null ? <RequestText label="Input passed to the runner" copyLabel="Copy input" text={step.input} />
      : <p>{recorded ? "No input was recorded for this request." : "No exact input is available before the run."}</p>}
  </>;
}

function RequestText({ label, copyLabel, text }: { label: string; copyLabel: string; text: string }) {
  return <div>
    <div className="dash-active"><span>{label}</span><CopyText text={text} label={copyLabel} /></div>
    <pre tabIndex={0} aria-label={label}><code>{text}</code></pre>
  </div>;
}
