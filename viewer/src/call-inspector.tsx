import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { recordedModelCall, type InspectorCall } from "../server/contract.ts";
import type { RecordMap } from "../../src/gateway/preanalyse/contract.ts";
import { shortDuration } from "./loader.ts";

export const callName = (label: string) => ({ preanalyse: "Preanalyse", extract: "Extract changes", "review-explain": "Explain selection", "review-propose": "Propose rule edit", operations: "Propose handbook changes", "group operations": "Write the changes", "group operations after need": "Write the changes, with the full files" }[label] ?? label.replace(/[-_]/g, " "));
export function preanalyseCalls(map: RecordMap | null): InspectorCall[] {
  if (!map || map.calls === 0) return [];
  if (map.attempts?.length) return map.attempts.map(record => recordedModelCall(record, "preanalyse"));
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
  const call = selected ? calls.find(item => item.id === selected) : calls[0];
  return <div className="call-inspector">
    {!calls.length ? <p className="inspect-empty">No saved AI calls.</p> : <>
      <nav className="call-list" aria-label="AI calls">{calls.map((item, index) => <button type="button" key={item.id} aria-current={item.id === call?.id ? "true" : undefined} onClick={() => onSelect(item.id)}>
        <span className="call-order">{String(index + 1).padStart(2, "0")}</span><span>{callName(item.label)}</span><span className={item.state === "failed" ? "inspect-error" : "call-time"}>{item.state === "running" ? "Pending" : item.state === "failed" ? "Failed" : shortDuration(item.durationMs)}</span>
      </button>)}</nav>
      {call ? <CallBody key={call.id} call={call} /> : <p className="inspect-empty">This saved call is unavailable.</p>}
    </>}
  </div>;
}
function CallBody({ call }: { call: InspectorCall }) {
  const [tab, setTab] = useState<"input" | "answer">("input"), [system, setSystem] = useState(false), [json, setJson] = useState(false);
  const { execution } = call;
  const api = call.provider === "anthropic" || call.provider === "openrouter";
  const recordedAnswer = call.provider === "replay" || call.provider === "stub";
  const where = execution ? <><code>{execution.command}</code> on the machine that ran gcontext</>
    : api ? "API request from the machine that ran gcontext" : recordedAnswer ? "Local test or replay answer" : "Not recorded";
  const tools = execution?.tools ? execution.tools.join(", ") || "None"
    : execution?.command === "codex exec" ? "Shell and web search disabled. Other available tools were not recorded."
    : api ? "None" : null;
  const inputLabel = call.inputKind === "parts" ? "Saved prompt parts" : "Runner input";
  const systemLabel = api ? "System prompt" : "Saved system text";
  let answer = call.answer;
  if (json && answer) { try { answer = JSON.stringify(JSON.parse(answer.replace(/^```(?:json)?\s*|\s*```$/g, "")), null, 2); } catch { /* Keep the raw answer visible. */ } }
  const text = tab === "input" ? system ? call.system : call.input : answer;
  const copyView = tab === "answer" ? (json ? "formatted-answer" : "raw-answer") : (system ? "system" : "input");
  return <div className="call-body">
    <dl className="inspect-meta">
      <dt>Where it ran</dt><dd>{where}</dd>
      {execution && <><dt>Working folder</dt><dd><code>{execution.cwd}</code></dd></>}
      {tools !== null && <><dt>Tools available</dt><dd>{tools}</dd></>}
      {call.toolsUsed && call.toolsUsed.length > 0 && <><dt>Tools used</dt><dd><ul>{call.toolsUsed.map(({ tool, target }, index) => <li key={index}><code>{tool}{target && ` ${target}`}</code></li>)}</ul></dd></>}
    </dl>
    <details className="inspect-details"><summary>Call details</summary><dl className="inspect-meta">
      <dt>Runner</dt><dd>{call.provider ?? "Not saved"}</dd><dt>Model</dt><dd>{call.model ?? "Not saved"}</dd>
      {call.started && <><dt>Started</dt><dd>{new Date(call.started).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })}</dd></>}
    </dl><details><summary>Full record</summary><pre>{JSON.stringify(call.details, null, 2)}</pre></details></details>
    <div className="inspect-tabs" role="group" aria-label="Call content"><button type="button" aria-pressed={tab === "input" && !system} onClick={() => { setTab("input"); setSystem(false); }}>{inputLabel}</button>
      {call.system && <button type="button" aria-pressed={tab === "input" && system} onClick={() => { setTab("input"); setSystem(true); }}>{systemLabel}</button>}
      <button type="button" aria-pressed={tab === "answer"} onClick={() => setTab("answer")}>Answer</button><span className="inspect-spacer" />{text && <CopyText key={copyView} text={text} label={tab === "answer" ? "Copy answer" : system ? `Copy ${systemLabel.toLowerCase()}` : `Copy ${inputLabel.toLowerCase()}`} />}</div>
    {call.error && <p className="inspect-error" role="alert">{call.error}</p>}
    {tab === "input" && call.inputKind === "parts" && <p className="inspect-note">Saved prompt parts. This older record has no exact runner input.</p>}
    {tab === "answer" && call.answerKind === "processed" && <p className="inspect-note">Saved result. This older record has no raw answer.</p>}
    {tab === "input" && !system && execution && <p className="inspect-note">Prompt passed to the command on standard input.</p>}
    {tab === "input" && !system && api && call.inputKind === "exact" && <p className="inspect-note">Prompt passed as the API user message.</p>}
    {tab === "input" && system && !api && <p className="inspect-note">Saved separately in the record. Runner input shows the text provided to the runner.</p>}
    {tab === "answer" && call.answer && <div className="call-links"><button type="button" onClick={() => setJson(!json)}>{json ? "View raw answer" : "Format JSON"}</button></div>}
    {text !== null ? <pre className="call-text" tabIndex={0}>{text}</pre> : <p className="inspect-empty">{tab === "input" ? "The input was not saved for this call." : call.state === "running" ? "Waiting for the answer." : "No answer was saved."}</p>}
  </div>;
}
