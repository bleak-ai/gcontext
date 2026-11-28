import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { InspectorCall } from "../server/contract.ts";
import type { RecordMap } from "../../src/gateway/preanalyse/contract.ts";
import { shortDuration } from "./loader.ts";

export const callName = (label: string) => ({ preanalyse: "Preanalyse", extract: "Extract changes", "review-explain": "Explain selection", "review-propose": "Propose rule edit", operations: "Propose handbook changes", "group operations": "Write the changes", "group operations after need": "Write the changes, with the full files" }[label] ?? label.replace(/[-_]/g, " "));
export function preanalyseCalls(map: RecordMap | null): InspectorCall[] {
  if (!map || map.calls === 0) return [];
  if (map.attempts?.length) return map.attempts.map(record => ({ id: record.id, label: "preanalyse", provider: record.provider, model: record.reply?.model ?? record.request.model,
    started: record.started, state: record.state, durationMs: record.durationMs ?? null, input: record.request.prompt,
    system: record.request.system ?? null, inputKind: "exact", answer: record.reply?.answer ?? null, error: record.error ?? null, details: record }));
  return [{ id: `preanalyse-${map.started}`, label: "preanalyse", provider: map.provider ?? null, model: map.model ?? null, started: map.started,
    state: map.state, durationMs: null, input: null, system: null, inputKind: "missing", answer: map.text ?? (map.answer ? JSON.stringify(map.answer, null, 2) : null),
    error: map.error ?? null, answerKind: map.text == null ? "processed" : "raw", details: map }];
}
export function CopyText({ text, label = "Copy text" }: { text: string; label?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  return <span className="copy-control"><button type="button" className="inspect-icon" title={state === "copied" ? "Copied" : label} aria-label={state === "copied" ? "Copied" : label} onClick={async () => {
    try { await navigator.clipboard.writeText(text); setState("copied"); } catch { setState("failed"); }
  }}>{state === "copied" ? <Check size={15} /> : <Copy size={15} />}</button>{state === "failed" && <span role="alert">Copy failed. Select the text to copy it.</span>}</span>;
}
export function CallInspector({ calls, selected, onSelect }: { calls: InspectorCall[]; selected: string | null; onSelect: (id: string) => void }) {
  const call = calls.find(item => item.id === selected) ?? calls[0];
  return <div className="call-inspector">
    {!calls.length ? <p className="inspect-empty">No saved AI calls.</p> : <>
      <nav className="call-list" aria-label="AI calls">{calls.map((item, index) => <button type="button" key={item.id} aria-current={item.id === call?.id ? "true" : undefined} onClick={() => onSelect(item.id)}>
        <span className="call-order">{String(index + 1).padStart(2, "0")}</span><span>{callName(item.label)}</span><span className={item.state === "failed" ? "inspect-error" : "call-time"}>{item.state === "running" ? "Pending" : item.state === "failed" ? "Failed" : shortDuration(item.durationMs)}</span>
      </button>)}</nav>
      {call && <CallBody key={call.id} call={call} />}
    </>}
  </div>;
}
function CallBody({ call }: { call: InspectorCall }) {
  const [tab, setTab] = useState<"input" | "answer">("input"), [system, setSystem] = useState(false), [json, setJson] = useState(false);
  let answer = call.answer;
  if (json && answer) { try { answer = JSON.stringify(JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g, "")), null, 2); } catch { /* Keep the raw answer visible. */ } }
  const text = tab === "input" ? system ? call.system : call.input : answer;
  return <div className="call-body">
    <details className="inspect-details"><summary>Call details</summary><dl className="inspect-meta">
      <dt>Runner</dt><dd>{call.provider ?? "Not saved"}</dd><dt>Model</dt><dd>{call.model ?? "Not saved"}</dd>
      {call.started && <><dt>Started</dt><dd>{new Date(call.started).toLocaleString()}</dd></>}
    </dl><details><summary>Full record</summary><pre>{JSON.stringify(call.details, null, 2)}</pre></details></details>
    <div className="inspect-tabs" role="group" aria-label="Call content"><button type="button" aria-pressed={tab === "input"} onClick={() => setTab("input")}>Input</button><button type="button" aria-pressed={tab === "answer"} onClick={() => setTab("answer")}>Answer</button><span className="inspect-spacer" />{text && <CopyText text={text} />}</div>
    {call.error && <p className="inspect-error" role="alert">{call.error}</p>}
    {tab === "input" && call.inputKind === "parts" && <p className="inspect-note">Saved prompt parts. This older record has no exact runner input.</p>}
    {tab === "answer" && call.answerKind === "processed" && <p className="inspect-note">Saved result. This older record has no raw answer.</p>}
    <div className="call-links">{tab === "input" && call.system && <button type="button" onClick={() => setSystem(!system)}>{system ? "View full input" : "View system text"}</button>}{tab === "answer" && call.answer && <button type="button" onClick={() => setJson(!json)}>{json ? "View raw answer" : "Format JSON"}</button>}</div>
    {text !== null ? <pre className="call-text" tabIndex={0}>{text}</pre> : <p className="inspect-empty">{tab === "input" ? "The input was not saved for this call." : call.state === "running" ? "Waiting for the answer." : "No answer was saved."}</p>}
  </div>;
}
