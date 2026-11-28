// The parts of Phoenix that are not spans: the address of the
// trace of a capture for the viewer, and the decision and the marks of a proposal as annotations of its trace.
// GCONTEXT_PHOENIX_URL: the address of Phoenix that a browser opens, for example
// https://example-host.example.ts.net:6006. Not set: no link. GCONTEXT_OTLP_URL: the address where gcontext sends,
// for example http://127.0.0.1:6006/v1/traces. Not set: no annotation. No model call here.
import { readAgent } from "./agents/presets.js";
import { readyWords } from "./agents/clients.js";
import { automaticOf } from "./ready/marks.js";
import { readMarks } from "./proposal/marks.js";
import { keepPending, traceId, traceKey } from "./timings.js";

// The address of the trace of a capture folder in Phoenix, or undefined with no GCONTEXT_PHOENIX_URL.
export function traceUrl(dir: string): string | undefined {
  const base = process.env.GCONTEXT_PHOENIX_URL?.trim().replace(/\/+$/, "");
  return base ? `${base}/redirects/traces/${traceId(traceKey(dir))}` : undefined;
}

// One annotation of the Phoenix REST API. Phoenix keeps one annotation for each name, trace, and identifier: a second
// send with the same name replaces the first one.
type Annotation = { name: string; annotator_kind: "HUMAN"; trace_id: string; identifier: string; result: { label: string; score: number; explanation?: string } };
const IDENTIFIER = "gcontext";

// The address of the annotations, on the host of GCONTEXT_OTLP_URL: the path /v1/traces goes, /v1/trace_annotations
// comes. sync=false: Phoenix answers before it writes.
function annotationsUrl(otlp: string): string {
  const url = new URL(otlp);
  const base = url.pathname.replace(/\/v1\/traces\/?$/, "").replace(/\/+$/, "");
  return `${url.origin}${base}/v1/trace_annotations?sync=false`;
}

// The decision on a proposal: accepted by a person, accepted by gcontext (an automatic capture, automatic.json of
// ready/marks.ts), or rejected with its reason.
export type Decision = { kind: "accepted" } | { kind: "rejected"; reason?: string };
function decisionOf(instance: string, dir: string, decision: Decision): Annotation["result"] {
  if (decision.kind === "rejected") return { label: "rejected", score: 0, ...(decision.reason && { explanation: decision.reason }) };
  const automatic = automaticOf(dir);
  if (!automatic) return { label: "accepted", score: 1 };
  // The words of the reason come from the client file of the agent, as on the session row: "the conversation ended".
  let words = automatic.reason, label = automatic.agent;
  try {
    const agent = readAgent(instance, automatic.agent);
    if (agent) { label = agent.label; words = readyWords(agent.client)?.[automatic.reason] ?? automatic.reason; }
  } catch { /* The reason word and the agent ID. */ }
  return { label: "accepted by gcontext", score: 1, explanation: `automatic, ${words} (${label})` };
}

// The marks of the review: "3 good, 1 bad", the share of good marks, and the comments, one for each line, Bad first.
// No marks, or marks that do not read: no annotation.
function marksOf(dir: string): Annotation["result"] | undefined {
  let marks;
  try { marks = readMarks(dir).marks; } catch { return undefined; }
  if (!marks.length) return undefined;
  const good = marks.filter((mark) => mark.mark === "good"), bad = marks.filter((mark) => mark.mark === "bad");
  const comments = [...bad, ...good].filter((mark) => mark.comment?.trim()).map((mark) => `${mark.mark}: ${mark.comment!.trim()}`);
  return { label: `${good.length} good, ${bad.length} bad`, score: good.length / (good.length + bad.length), ...(comments.length && { explanation: comments.join("\n") }) };
}

// The annotations of a decision on the proposal of a capture folder: decision, and marks when the proposal has marks.
export function decisionAnnotations(instance: string, dir: string, decision: Decision): Annotation[] {
  const trace = traceId(traceKey(dir));
  const item = (name: string, result: Annotation["result"]): Annotation => ({ name, annotator_kind: "HUMAN", trace_id: trace, identifier: IDENTIFIER, result });
  const marks = marksOf(dir);
  return [item("decision", decisionOf(instance, dir, decision)), ...(marks ? [item("marks", marks)] : [])];
}

// The send after an Accept or a Reject, when GCONTEXT_OTLP_URL is set. It never fails or waits the decision: the POST
// runs in the background (pendingTraces of timings.ts waits for it), with a timeout, and a failure prints one short line,
// once for each process.
let warned = false;
export function annotateDecision(instance: string, dir: string, decision: Decision): void {
  const otlp = process.env.GCONTEXT_OTLP_URL;
  if (!otlp) return;
  keepPending((async () => {
    try {
      const body = JSON.stringify({ data: decisionAnnotations(instance, dir, decision) });
      const response = await fetch(annotationsUrl(otlp), { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      if (warned) return;
      warned = true;
      process.stderr.write(`gcontext: the annotations did not go to Phoenix at ${otlp} (${error instanceof Error ? error.message : String(error)}).\n`);
    }
  })());
}
