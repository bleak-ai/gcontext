// "Find, don't answer": one short read-only agent session per question. The agent only finds where the answer
// is and returns the file and an exact quote. Code grades it against the reference quote of the question, so no
// judge call is needed, except when a refactor rewrote the reference text and no file holds the quote any more:
// then the judge checks the reference points against the cited text (judgeFinding). Effort is what Claude Code reports for the session: turns, tokens, time and cost.
// The session runs with the stream output, so the result also keeps each tool call: the path of the agent.
// The refactor prompt gives that path as evidence (docs/file-structure-method.md).
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { jsonOf } from '../intents.mjs';
import { MODEL_REQUEST_LOCATION } from '../request-inspection.mjs';
import { normalized, requestMapModel } from './map-benchmark.mjs';
import { AGENT_ARGS, resolvedModelOf, runEffort } from './map-generator.mjs';
import { INFORMATION_METHOD } from './map-versions.mjs';
import { evidenceInput, gradeInformation } from './test-evidence.mjs';
import { judgeAnswer, previewJudge } from './map-judge.mjs';

export const FIND_METHOD = 'context-health-map-find-v1';

export const FIND_INSTRUCTIONS = readFileSync(new URL('../prompts/map-find-v1.md', import.meta.url), 'utf8').trimEnd();

const plain = text => normalized(text.replace(/[*_`]/g, ''));
const acceptedOf = question => (Array.isArray(question.accepted) ? question.accepted : [])
  .filter(file => typeof file === 'string').map(file => file.replace(/^\.\//, ''));
// A quote is real when each of its sentences is in the file. An agent often joins two lines of a list into one quote.
const sentences = text => text.split(/(?<=[.!?:])\s+/u).map(part => part.trim()).filter(part => part.length >= 12);
const quoteIn = (quote, text) => text.includes(quote) || (sentences(quote).length > 0 && sentences(quote).every(part => text.includes(part)));

// Grade one finding against the reference. The files that hold the reference quote in this version are the
// right places, wherever they moved. The files of question.accepted are right places too: the owner accepted them
// beside the file of the quote, so a real quote from one of them is found. When no file holds the reference quote
// any more, the judge still decides (judgeFinding), also for an accepted file.
export function gradeFinding(question, finding, snapshot) {
  const files = new Map(snapshot.files.map(f => [f.path, plain(f.text)]));
  const reference = plain(question.quote ?? '');
  const right = question.inContext === false || !reference ? [] : [...files].filter(([, text]) => text.includes(reference)).map(([p]) => p);
  const source = String(finding?.source ?? '').replace(/^\.\//, '');
  const quote = plain(String(finding?.quote ?? ''));
  const real = Boolean(source && quote && files.has(source) && quoteIn(quote, files.get(source)));
  let status;
  if (question.inContext === false) status = source ? (real ? 'claims-found' : 'missed') : 'not-in-context';
  else if (!real) status = 'missed';
  // A refactor rewrote the reference text. The judge decides if the cited text answers the question (judgeFinding).
  else if (!right.length) status = 'no-reference';
  else status = right.includes(source) || acceptedOf(question).includes(source) ? 'found' : 'found-elsewhere';
  return { status, source, real, right };
}

// What the judge reads: the files that the agent read, the cited file first. A point is often in another file
// that the agent read on its way, such as the entry file. A file the agent did not read is never shown.
// A long file is cut to the lines around the quote (the cited file) or to its start (the other files).
// The cut grows from the quoted line to both sides until it is full, so the quoted line is always in it,
// also when the lines are long.
const FILE_CHARS = 12000;
const CONTEXT_CHARS = 40000;
const AROUND_LINES = 80;
export function quoteExcerpt(text, quote) {
  if (text.length <= FILE_CHARS) return text;
  const lines = text.split('\n');
  const first = sentences(quote)[0] ?? quote;
  // The line that holds the first sentence, or else a long line that is part of it (a sentence over two lines).
  let at = lines.findIndex(line => plain(line).includes(first));
  if (at < 0) at = lines.findIndex(line => plain(line).length >= 12 && first.includes(plain(line)));
  if (at < 0) return text.slice(0, FILE_CHARS);
  let from = at;
  let to = at;
  let size = lines[at].length;
  while (to - from < 2 * AROUND_LINES && (from > 0 || to < lines.length - 1)) {
    // Take the next line after the cut, then the next line before it, while they fit.
    const after = to < lines.length - 1 && to - at <= at - from ? to + 1 : null;
    const next = after ?? (from > 0 ? from - 1 : to < lines.length - 1 ? to + 1 : null);
    if (next == null || size + lines[next].length + 1 > FILE_CHARS) break;
    size += lines[next].length + 1;
    if (next > to) to = next; else from = next;
  }
  return lines.slice(from, to + 1).join('\n').slice(0, FILE_CHARS);
}

export function judgeContext(snapshot, source, quote, readPaths) {
  const files = new Map(snapshot.files.map(f => [f.path, f.text]));
  const parts = [{ path: source, text: quoteExcerpt(files.get(source), plain(quote)) }];
  for (const p of [...new Set(readPaths)]) {
    if (p === source || !files.has(p)) continue;
    parts.push({ path: p, text: files.get(p).slice(0, FILE_CHARS) });
  }
  let out = '';
  for (const part of parts) {
    const block = '--- ' + part.path + (part.path === source ? ' (cited)' : ' (also read)') + ' ---\n' + part.text + '\n';
    if (out && out.length + block.length > CONTEXT_CHARS) break;
    out += block;
  }
  return out.slice(0, CONTEXT_CHARS);
}

// No file of the version holds the reference quote, but the agent cited real text. The judge of open answers
// checks the reference points against the files that the agent read. A pass is found (judged). A cited old value
// is missed. A contradiction that is not the old value needs a review: after a refactor that corrects a stale
// rule, the reference itself can be the wrong side. A verdict that cannot be used leaves the question not compared.
export async function judgeFinding({ question, graded, snapshot, readPaths = [], signal, onModel, judge = judgeAnswer }) {
  if (graded.status !== 'no-reference' || !question.points?.length) return graded;
  const quote = String(graded.finding?.quote ?? '');
  const context = judgeContext(snapshot, graded.source, quote, readPaths);
  try {
    const verdict = await judge({ question, signal: signal ?? AbortSignal.timeout(5 * 60 * 1000), onModel, given: { answer: context, quote, source: graded.source, excerpt: context } });
    const judged = { verdict: verdict.verdict, valid: verdict.valid, model: verdict.resolvedModel ?? null, read: [...new Set([graded.source, ...readPaths])] };
    if (!verdict.valid) return { ...graded, judge: judged };
    const status = verdict.pass ? 'found-judged'
      : verdict.verdict.contradicts && !verdict.verdict.outdated ? 'needs-review' : 'missed';
    return { ...graded, status, judge: judged };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ...graded, judge: { valid: false, error: error.message } };
  }
}

// The point check: for each expected point, is it in the place the agent cited? One judge call after the find call
// (JUDGE_INSTRUCTIONS, unchanged). The judge reads the quote and the passage around it in the cited file, not the
// other files the agent read: the answer is the place the agent cited. The model only marks the points; the check
// never changes the grade of the file. Returns graded with pointCheck:
//   { points: [true, false] or null, contradicts, outdated, supported, reason, valid, model, at }
// points is null when the verdict has not one mark for each point: the screen says "not checked".
// - No real citation (nothing cited, or text that the file does not hold): no call, every point is not found.
// - judgeFinding already judged this finding (no file holds the reference quote): its verdict is used, no second call.
// - A test with no points gets no pointCheck.
export async function checkPoints({ question, graded, snapshot, signal, onModel, judge = judgeAnswer }) {
  const count = Array.isArray(question.points) ? question.points.length : 0;
  if (!count) return graded;
  const at = new Date().toISOString();
  const none = { contradicts: false, outdated: false, supported: false, model: null, at };
  if (!graded.real) {
    const reason = graded.source ? 'The agent cited text that the file does not hold.' : 'The agent cited nothing.';
    return { ...graded, pointCheck: { points: Array(count).fill(false), ...none, reason, valid: true } };
  }
  const markOf = (verdict, valid, model) => {
    const ok = valid && Array.isArray(verdict?.points) && verdict.points.length === count;
    return { points: ok ? verdict.points : null, contradicts: verdict?.contradicts === true, outdated: verdict?.outdated === true,
      supported: verdict?.supported === true, reason: typeof verdict?.reason === 'string' ? verdict.reason : '', valid: ok, model: model ?? null, at };
  };
  if (graded.judge && Object.hasOwn(graded.judge, 'valid')) {
    if (graded.judge.verdict) return { ...graded, pointCheck: markOf(graded.judge.verdict, graded.judge.valid, graded.judge.model) };
    return { ...graded, pointCheck: { points: null, ...none, reason: graded.judge.error ?? '', valid: false } };
  }
  const quote = String(graded.finding?.quote ?? '');
  const context = judgeContext(snapshot, graded.source, quote, []);
  try {
    const verdict = await judge({ question, signal: signal ?? AbortSignal.timeout(5 * 60 * 1000), onModel,
      given: { answer: context, quote, source: graded.source, excerpt: context } });
    return { ...graded, pointCheck: markOf(verdict.verdict, verdict.valid, verdict.resolvedModel) };
  } catch (error) {
    if (signal?.aborted) throw error;
    return { ...graded, pointCheck: { points: null, ...none, reason: error.message, valid: false } };
  }
}

// Grade a saved find result again with the code of today, with no new agent session: the finding and the path
// stay. Used after a change to the grading. The judge runs again only for a question that needs it.
export async function regradeFind({ question, result, snapshot, signal, onModel, judge }) {
  const readPaths = (result.steps ?? []).filter(s => s.tool === 'Read' && s.path).map(s => s.path);
  const { judge: _old, ...kept } = result;
  const graded = await judgeFinding({ question, snapshot, readPaths, signal, onModel, judge,
    graded: { ...kept, ...gradeFinding(question, result.finding, snapshot) } });
  return { ...graded, regradedAt: new Date().toISOString() };
}

const MAX_STREAM_BYTES = 16 * 1024 * 1024;

function resultText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map(part => (part?.type === 'text' ? part.text : '')).join('');
  return '';
}

// result: the AgentResult of agent-trace. Its tools are the tool calls of the agent in order, each with the text
// that it gave back. final is the result event of Claude Code, with the effort of the session.
function findReply(result) {
  const calls = result.tools.map(tool => ({ name: tool.name, input: tool.input ?? {}, error:tool.isError === true, text: resultText(tool.output) }));
  return { action: jsonOf(result.text), resolvedModel: resolvedModelOf(result), calls, run: runEffort(result) };
}

// A path of a tool call, relative to the folder of the saved files. The folder can show under two names
// (on macOS /var is /private/var), so both are tried. A path outside the folder is not kept.
function relativePath(folders, value) {
  if (typeof value !== 'string' || !value) return null;
  for (const folder of folders) {
    const full = path.resolve(folder, value);
    if (full === folder) return '.';
    if (full.startsWith(folder + path.sep)) return path.relative(folder, full).split(path.sep).join('/');
  }
  return null;
}

export function stepsOf(calls, cwd) {
  let real = cwd;
  try { real = realpathSync(cwd); } catch {}
  const folders = [...new Set([path.resolve(cwd), real])];
  return calls.map(call => ({ tool: call.name, path: relativePath(folders, call.input.file_path ?? call.input.path),
    query: typeof call.input.pattern === 'string' ? call.input.pattern : null, chars: call.text.length }));
}

const findLabel = 'Find a source file and supporting quote';
const findTools = ['Read', 'Grep', 'Glob'];
const findNote = 'These files are available to read in a temporary copy of the saved version. File contents are sent when the agent reads them.';
const findInput = (question, snapshot) => ({ task: FIND_METHOD, question: question.question, entryFiles: snapshot.entries });

export function previewBenchmarkFinds({ questions, snapshot }) {
  if (!questions.length) return [];
  const files = snapshot.files.map(file => file.path);
  return [
    ...questions.map(question => ({ label: 'Find a quote: ' + question.question, prompt: FIND_INSTRUCTIONS,
      input: JSON.stringify(findInput(question, snapshot)), cwd: null, location: MODEL_REQUEST_LOCATION,
      tools: findTools, files, note: findNote })),
    ...(questions.some(q => q.inContext !== false && q.points?.length) ? [
      previewJudge('This request runs only if the cited text is real and the saved files no longer contain the reference quote.')
    ] : [])
  ];
}

// points: true also runs the point check (checkPoints) after the grade.
export async function findAnswer({ question, snapshot, cwd, model = 'sonnet', budgetUsd = 0.5, signal, onModel, points = false }) {
  const started = performance.now();
  // The find call in its recorded run, so the screen can show what the agent did.
  let trace = null;
  const onCall = call => { trace ??= call; };
  try {
    const reply = await requestMapModel({ model, signal: signal ?? AbortSignal.timeout(5 * 60 * 1000), onModel, onCall,
      instructions: FIND_INSTRUCTIONS, tools: findTools, cwd, extraArgs: [...AGENT_ARGS, '--max-budget-usd', String(budgetUsd)],
      maxOutputBytes: MAX_STREAM_BYTES, parse: findReply, input: findInput(question, snapshot), label: findLabel });
    const steps = stepsOf(reply.calls, cwd);
    const judged = await judgeFinding({ question, snapshot, signal, onModel,
      readPaths: steps.filter(s => s.tool === 'Read' && s.path).map(s => s.path),
      graded: { finding: reply.action, ...gradeFinding(question, reply.action, snapshot) } });
    const graded = points ? await checkPoints({ question, graded: judged, snapshot, signal, onModel }) : judged;
    return { method: FIND_METHOD, ...graded, run: reply.run,
      steps, resolvedModel: reply.resolvedModel, elapsedMs: Math.round(performance.now() - started), ...(trace && { trace }) };
  } catch (error) {
    return { method: FIND_METHOD, status: 'error', error: error.message, elapsedMs: Math.round(performance.now() - started), ...(trace && { trace }) };
  }
}

const answerPrompt = readFileSync(new URL('../prompts/test-answer-v2.md', import.meta.url), 'utf8').trimEnd().replace('{{maxCitations}}','8');
const pointPrompt = readFileSync(new URL('../prompts/test-points-v2.md', import.meta.url), 'utf8').trimEnd();
const answerInput = (question,snapshot) => ({ task: INFORMATION_METHOD, question:question.question, entryFiles:snapshot.entries });
export function previewInformation({ questions,snapshot }) {
  return questions.flatMap(q => !q.answer?.trim() || !q.points?.length ? [] : [
    { label:'Answer the project question',prompt:answerPrompt,input:JSON.stringify(answerInput(q,snapshot)),tools:findTools,cwd:null,
      location:MODEL_REQUEST_LOCATION,files:snapshot.files.map(f => f.path),note:findNote },
    { ...previewJudge('The point check uses the answer and the saved passages.'),label:'Check the information in the answer',
      prompt:pointPrompt.replace('{{pointCount}}',String(q.points.length)) }
  ]);
}

export async function informationAnswer({ question,snapshot,cwd,model,signal }) {
  const started = performance.now();
  const result = { method:INFORMATION_METHOD, status:'unchecked',grade:'unchecked',reasonCode:'incomplete-test',
    answer:'',citations:[],marks:[],trace:null,judgeTrace:null,judgeModel:null, sessionMs:null,
    reference:{ answer:question.answer ?? null, points:question.points ?? [], source:question.source ?? null,
      quote:question.quote ?? null, line:question.line ?? null, mine:question.inContext === false,rev:question.expectedRev ?? 1,accepted:question.accepted ?? [] } };
  if (!question.answer?.trim() || !question.points?.length) return { ...result,elapsedMs:0 };
  try {
    const reply = await requestMapModel({ model, signal, instructions:answerPrompt,input:answerInput(question,snapshot),
      parse:findReply, onCall:call => { result.trace=call; }, label:'Answer the project question',tools:findTools,cwd,
      extraArgs:[...AGENT_ARGS,'--max-budget-usd','0.5'],maxOutputBytes:MAX_STREAM_BYTES });
    result.sessionMs = Math.round(performance.now()-started);
    Object.assign(result,{ run:reply.run,resolvedModel:reply.resolvedModel, steps:stepsOf(reply.calls,cwd) });
    const answer = reply.action;
    if (typeof answer?.answer !== 'string' || !Array.isArray(answer.citations) ||
      !answer.citations.every(c => typeof c?.path === 'string' && typeof c.quote === 'string')) throw new Error('The agent returned an unexpected answer shape.');
    Object.assign(result,{ answer:answer.answer, citations:answer.citations.slice(0,8) });
    const input = evidenceInput(question,snapshot,{answer:result.answer,citations:result.citations},reply.calls,result.steps);
    Object.assign(result,{ coverage:input.coverage,reference:input.reference });
    const judged = await requestMapModel({ model,signal,input:{ task:'context-health-test-points-v2',...input },
      instructions:pointPrompt.replace('{{pointCount}}',String(question.points.length)), label:'Check the information in the answer',
      onCall:call => { result.judgeTrace=call; } });
    result.judgeModel=judged.resolvedModel;
    Object.assign(result,gradeInformation(input,judged.action));
  } catch (error) {
    result.reasonCode='check-failed';
    result.error=error.message;
  }
  return { ...result,elapsedMs:Math.round(performance.now()-started) };
}
