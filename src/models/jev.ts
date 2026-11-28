// The Jev client: the decision model of TypeSafe (api.typesafe.ai). It answers questions with a fixed list of choices,
// with a probability for each choice and a confidence. The steps capture uses it for Select, Compare, and Place.
// It moved here from provider.ts of the private decisions bench,
// which now exports it from this file.
//
// The ways it can fail, written before the code:
//  1. The key leaks: it is printed, logged, saved in a record, or put in an error text. The key comes only from the
//     environment (JEV_API_KEY, else TYPESAFE_API_KEY). It goes only into the Authorization header. No error names it.
//  2. A test run makes a paid call: a proof with the stub or replay model runner and a key in the environment. With the
//     model runner stub or replay, the network client counts as unavailable unless GCONTEXT_JEV_PROVIDER names it.
//  3. A request is too large or has too many questions: decide refuses it before the network, with a plain error.
//  4. The answer does not match the questions: an ID is missing or extra, a choice is outside its options, or the
//     probabilities are not a distribution. decide throws; no partial answer goes on.
//  5. The network hangs: the request has a timeout, and the timeout throws.
//  6. An unknown GCONTEXT_JEV_PROVIDER value runs the network in silence: it throws with the accepted values.
//  7. The stub answers a question with a choice that the question does not have: the stub throws.
//  8. An option description is not text, names no option of its question, or is too long: decide refuses it before the
//     network. A question with no descriptions sends null for each option, as before.
//  9. The fixed probabilities of a stub rule name an option that the question does not have, or do not sum to 1 or
//     less: the stub throws.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// descriptions: an optional text for each option, by option name. Jev reads it with the option (criteria of the API).
export type ChoiceQuestion = { id: string; question: string; options: string[]; descriptions?: Record<string, string> };
export type DecisionRequest = { state: unknown; questions: ChoiceQuestion[] };
export type DecisionAnswer = { id: string; choice: string; probabilities?: number[]; confidence?: number };
export type DecisionResult = { answers: DecisionAnswer[]; milliseconds: number; usage?: unknown; provider: string; model: string };

export type DecisionOptions = {
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  fetch?: typeof fetch;
};

const endpoint = 'https://api.typesafe.ai/v1/systemone';
const maxBytes = 2 * 1024 * 1024;
const maxQuestions = 256;
const maxDescription = 1000;

function validState(value: unknown, depth = 0, seen = new Set<object>()): boolean {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (typeof value !== 'object' || depth >= 64 || seen.has(value)) return false;
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null) return false;
  seen.add(value);
  const valid = Object.values(value).every(item => validState(item, depth + 1, seen));
  seen.delete(value);
  return valid;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function probability(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1;
}

// The key of the environment, or undefined. It is never returned to a caller that prints.
const envKey = () => process.env.JEV_API_KEY || process.env.TYPESAFE_API_KEY || undefined;

// The questions of the API body, by ID, after the checks of failures 3, 4, and 8. The stub runs the same checks.
function apiQuestions(request: DecisionRequest): Record<string, unknown> {
  if (!request || !Array.isArray(request.questions) || request.questions.length < 1 || request.questions.length > maxQuestions) throw new Error('Expected 1 to 256 questions');
  if ((typeof request.state !== 'string' && !record(request.state) && !Array.isArray(request.state)) || !validState(request.state)) throw new Error('State must be finite JSON with at most 64 levels');
  const ids = new Set<string>();
  const questions: Record<string, unknown> = Object.create(null);
  for (const q of request.questions) {
    if (!q || typeof q.id !== 'string' || !q.id.trim() || ids.has(q.id)) throw new Error('Question IDs must be nonempty and unique');
    if (typeof q.question !== 'string' || !q.question.trim() || !Array.isArray(q.options) || q.options.length < 2 || q.options.length > 255 || q.options.some(x => typeof x !== 'string' || !x.trim()) || new Set(q.options).size !== q.options.length) throw new Error('A question needs 2 to 255 unique nonempty options');
    const notes = q.descriptions;
    if (notes !== undefined && (!record(notes) || Object.entries(notes).some(([option, text]) => !q.options.includes(option) || typeof text !== 'string' || !text.trim() || text.length > maxDescription))) throw new Error(`The option descriptions of ${q.id} must be nonempty texts of at most ${maxDescription} characters for options of the question`);
    ids.add(q.id);
    questions[q.id] = { type: 'choice', instructions: q.question, criteria: Object.fromEntries(q.options.map(option => [option, notes?.[option] ?? null])) };
  }
  return questions;
}

// One request to the network. The bench calls it directly. The capture calls jevDecide below.
export async function decide(request: DecisionRequest, options: DecisionOptions = {}): Promise<DecisionResult> {
  const questions = apiQuestions(request);
  const ids = new Set(Object.keys(questions));
  const model = options.model ?? 'jev-latest';
  if (typeof model !== 'string' || !model.trim()) throw new Error('Model must be nonempty');
  const timeout = options.timeoutMs ?? 30_000;
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 120_000) throw new Error('Timeout must be 1 to 120000 milliseconds');
  const body = JSON.stringify({ model, state: request.state, questions });
  if (Buffer.byteLength(body, 'utf8') > maxBytes) throw new Error('Request exceeds the 2 MiB experiment limit');
  const apiKey = options.apiKey ?? envKey();
  if (!apiKey) throw new Error('JEV_API_KEY or TYPESAFE_API_KEY is required');
  const start = performance.now();
  const response = await (options.fetch ?? fetch)(endpoint, {
    method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body, signal: AbortSignal.timeout(timeout),
  });
  if (!response.ok) throw new Error(`TypeSafe request failed with HTTP ${response.status}`);
  const data: unknown = await response.json();
  const milliseconds = performance.now() - start;
  if (!record(data) || typeof data.model !== 'string' || !data.model || !record(data.answers)) throw new Error('Malformed TypeSafe response');
  const resultMap = data.answers;
  if (Object.keys(resultMap).length !== ids.size || Object.keys(resultMap).some(id => !ids.has(id))) throw new Error('TypeSafe answer IDs do not match questions');
  const answers = request.questions.map(q => {
    const answer = resultMap[q.id];
    if (!record(answer) || answer.type !== 'choice' || typeof answer.choice !== 'string' || !q.options.includes(answer.choice) || !record(answer.probabilities) || !probability(answer.confidence)) throw new Error(`Malformed choice answer for ${q.id}`);
    const probs = answer.probabilities;
    if (Object.keys(probs).length !== q.options.length || Object.keys(probs).some(key => !q.options.includes(key))) throw new Error(`Invalid probability options for ${q.id}`);
    const values = q.options.map(option => probs[option]);
    if (!values.every(probability)) throw new Error(`Invalid probabilities for ${q.id}`);
    const total = values.reduce((sum, n) => sum + n, 0);
    if (Math.abs(total - 1) > 0.001 || (probs[answer.choice] as number) + 0.001 < Math.max(...values)) throw new Error(`Invalid probability distribution for ${q.id}`);
    return { id: q.id, choice: answer.choice, probabilities: values, confidence: answer.confidence };
  });
  return { answers, milliseconds, usage: data.usage, provider: 'typesafe', model: data.model };
}

// ---------- the provider of the capture ----------

// GCONTEXT_JEV_PROVIDER picks the Jev provider of a capture: "jev" (the default, the network) or "stub" (a test aid of
// tests/e2e: fixed answers from the JSON file GCONTEXT_JEV_STUB, no network call).
export type JevState = { ok: true; provider: "jev" | "stub" } | { ok: false; reason: string };
export const JEV_MISSING = "The Jev key is missing (JEV_API_KEY or TYPESAFE_API_KEY), so this capture used the two-call capture.";

export function jevState(): JevState {
  const name = process.env.GCONTEXT_JEV_PROVIDER || "";
  if (name === "stub") {
    if (!process.env.GCONTEXT_JEV_STUB) throw new Error("GCONTEXT_JEV_PROVIDER=stub needs GCONTEXT_JEV_STUB, the file of the fixed answers.");
    return { ok: true, provider: "stub" };
  }
  if (name && name !== "jev") throw new Error(`GCONTEXT_JEV_PROVIDER is "${name}". Set it to jev (the default) or stub.`);
  // A proof with fixed model answers never reaches the network by accident, also when a key is in the environment.
  const runner = process.env.GCONTEXT_MODEL_PROVIDER || "claude";
  if (!name && (runner === "stub" || runner === "replay")) return { ok: false, reason: `The model runner is ${runner}, so this capture used the two-call capture (a test run makes no Jev call).` };
  if (!envKey()) return { ok: false, reason: JEV_MISSING };
  return { ok: true, provider: "jev" };
}

// The fixed answers of the stub: a list of rules. For each question, the first rule whose match text is in the question
// (or that has no match) and whose choice is an option of the question gives the answer.
// probabilities: fixed values for some options; the other options share the rest. The choice is the option with the
// highest value. requests: a file that gets one JSON line for each request, so a proof can read what was sent.
type StubRule = { match?: string; choice: string; confidence?: number; probabilities?: Record<string, number> };
type StubFile = { rules: StubRule[]; keys?: string; requests?: string };

function stubDecide(request: DecisionRequest): DecisionResult {
  const file = resolve(process.env.GCONTEXT_JEV_STUB!);
  if (!existsSync(file)) throw new Error(`Jev stub: the file ${file} does not exist.`);
  const stub = JSON.parse(readFileSync(file, "utf8")) as StubFile;
  const questions = apiQuestions(request);
  const answers = request.questions.map((question) => {
    const rule = stub.rules.find((item) => (!item.match || question.question.includes(item.match)) && question.options.includes(item.choice));
    if (!rule) throw new Error(`Jev stub: no fixed answer for the question ${question.id}.`);
    if (rule.probabilities) {
      const fixed = rule.probabilities;
      const sum = Object.values(fixed).reduce((total, value) => total + value, 0);
      if (Object.keys(fixed).some((option) => !question.options.includes(option)) || !Object.values(fixed).every(probability) || sum > 1 + 1e-9) throw new Error(`Jev stub: the probabilities of the rule for ${question.id} do not fit its options.`);
      const free = question.options.filter((option) => !(option in fixed));
      const share = free.length ? (1 - sum) / free.length : 0;
      const values = question.options.map((option) => option in fixed ? fixed[option]! : share);
      const best = question.options[values.indexOf(Math.max(...values))]!;
      return { id: question.id, choice: best, probabilities: values, confidence: Math.max(...values) };
    }
    const confidence = rule.confidence ?? 0.9;
    const top = Math.max(confidence, 1 / question.options.length);
    const rest = question.options.length > 1 ? (1 - top) / (question.options.length - 1) : 0;
    return { id: question.id, choice: rule.choice, probabilities: question.options.map((option) => (option === rule.choice ? top : rest)), confidence };
  });
  // A line for each call, so a proof can count the calls.
  if (stub.keys) appendFileSync(resolve(stub.keys), `${request.questions.length}\n`);
  if (stub.requests) appendFileSync(resolve(stub.requests), JSON.stringify({ state: request.state, questions }) + "\n");
  const input = Math.ceil(JSON.stringify(request).length / 4);
  return { answers, milliseconds: 0, usage: { input_tokens: input, output_tokens: request.questions.length * 10 }, provider: "stub", model: "jev-stub" };
}

// One decision of the capture, through the provider of jevState. The capture checks jevState first.
// timeoutMs: the timeout of the network call, 120 seconds by default.
export async function jevDecide(request: DecisionRequest, options: { timeoutMs?: number } = {}): Promise<DecisionResult> {
  const state = jevState();
  if (!state.ok) throw new Error(state.reason);
  if (state.provider === "stub") return stubDecide(request);
  return decide(request, { timeoutMs: options.timeoutMs ?? 120_000 });
}

// The tokens of one Jev usage: input and output.
export function jevTokens(usage: unknown): number {
  if (!record(usage)) return 0;
  const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  return number(usage.input_tokens) + number(usage.output_tokens);
}
