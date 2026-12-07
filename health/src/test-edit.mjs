import { factualQuote } from './ui/test-evidence.mjs';
// The expected answer of one test: the commands test-quote-check, test-expected-set, test-expected-undo,
// test-accept-file, test-decide and test-rewrite (dispatched by screen-tests.mjs). Each handler gets
// { root, outDir, toolRoot, home, values, log } and returns the JSON object that the command prints.
// Only test-rewrite calls the model. Every other command is code: it reads and writes the store of the project
// (ui/map-versions.mjs), and no file of the project changes.
import { randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeRunFile } from './data-folder.mjs';
import { jsonOf } from './intents.mjs';
import { traceRun } from './request-inspection.mjs';
import { normalized, requestMapModel } from './ui/map-benchmark.mjs';
import { FIND_METHOD, gradeFinding } from './ui/map-find.mjs';
import { AGENT_ARGS, resolvedModelOf, runEffort, writeSnapshotFolder } from './ui/map-generator.mjs';
import { informationChoice, mapState, mapWorkingState, readSnapshot, readTestWork, recordResult, saveTestWork, setDecision, setExpected,
  undoExpected } from './ui/map-versions.mjs';

export const REWRITE_METHOD = 'context-health-expected-rewrite-v1';
const PROMPT_FILE = new URL('./prompts/expected-rewrite-v1.md', import.meta.url);
const MAX_POINTS = 8, QUOTE_CHARS = 2000;
const REWRITE_MODEL = 'sonnet', REWRITE_BUDGET_USD = 1;
const MAX_STREAM_BYTES = 16 * 1024 * 1024;
const TIME_LIMIT_MS = 10 * 60 * 1000;

const testOf = (dir, id) => {
  if (!id) throw new Error('Choose a saved test.');
  const saved = mapState({ dir });
  const test = saved.questions.find(q => q.id === id);
  if (!test) throw new Error(saved.retired.some(q => q.id === id) ? 'This test was removed. Put it back first.' : 'Choose a saved test.');
  return { saved, test };
};
const snapshotOf = (dir, versionId) => {
  if (!versionId) throw new Error('Choose a saved version.');
  try { return { ...readSnapshot({ dir, versionId }), versionId }; } catch { throw new Error('Choose a saved version.'); }
};
// The newest saved version that is not a draft: a draft (of a fix, or a discarded one) is not the files of the project.
const newestSaved = versions => versions.filter(v => !v.draft && v.discarded !== true).at(-1) ?? null;
// The version whose files a new expected answer is checked on: the one the command names, else the saved version that
// holds the files of now, else the newest saved version that is not a draft.
function checkVersion(dir, root, versionId) {
  if (versionId) return snapshotOf(dir, versionId);
  let working = null;
  try { working = mapWorkingState({ dir, root }).working?.versionId ?? null; } catch {}
  const newest = newestSaved(mapState({ dir }).versions)?.id ?? null;
  if (!working && !newest) throw new Error('Save a version of the files first.');
  return snapshotOf(dir, working ?? newest);
}

// ---------- the quote check ----------

// The rule of the grade (map-find.mjs): Markdown marks are left out, case and spaces do not count.
const plain = text => normalized(String(text ?? '').replace(/[*_`]/g, ''));
const firstSentence = text => String(text ?? '').trim().split(/(?<=[.!?:])\s+/u)[0] ?? '';

// { found, line, match }: match is "exact", "without marks" or null. line: the line (from 1) where the first sentence of
// the words starts. A sentence can run over more than one line.
export function quoteIn(text, words) {
  const match = normalized(text).includes(normalized(words)) ? 'exact' : plain(text).includes(plain(words)) ? 'without marks' : null;
  if (!match) return { found: false, line: null, match: null };
  const first = plain(firstSentence(words)) || plain(words);
  const lines = text.split('\n');
  const from = i => plain(lines.slice(i, i + 12).join(' '));
  let line = null;
  for (let i = 0; i < lines.length; i++) {
    if (!from(i).includes(first)) continue;
    // The first line of the window that still holds the sentence.
    if (i + 1 < lines.length && from(i + 1).includes(first) && !plain(lines[i]).includes(first)) continue;
    line = i + 1;
    break;
  }
  return { found: true, line, match };
}

function checkInFile(snapshot, file, words) {
  const entry = snapshot.files.find(f => f.path === file);
  if (!entry) return { found: false, line: null, match: null, reason: 'This file is not in the saved version.' };
  const result = quoteIn(entry.text, words);
  return result.found ? result : { ...result, reason: 'These exact words are not in the file.' };
}

// test-quote-check --version <id> --file <path> --words <text>
export async function testQuoteCheck({ outDir, values }) {
  const words = String(values.words ?? '').trim();
  if (!words) throw new Error('Paste the exact words.');
  if (!values.file) throw new Error('Choose a file.');
  const snapshot = snapshotOf(outDir, values.version);
  return { versionId: snapshot.versionId, file: values.file, ...checkInFile(snapshot, values.file, words) };
}

// ---------- the expected answer ----------

const referenceOf = json => {
  let value;
  try { value = JSON.parse(String(json ?? '')); } catch { throw new Error('Enter the expected answer.'); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Enter the expected answer.');
  return value;
};
const revOf = value => {
  const rev = Number(value);
  if (!Number.isInteger(rev) || rev < 1) throw new Error('Reload the page and try again.');
  return rev;
};
const mineOf = reference => (typeof reference.mine === 'boolean' ? reference.mine : reference.inContext === false);
// The newest result of the test on the expected answer of now.
const newestResult = (saved, id) => saved.results.filter(r => r.questionId === id)
  .sort((a, b) => String(a.measuredAt ?? '').localeCompare(String(b.measuredAt ?? ''))).at(-1) ?? null;

// test-expected-set --id --way --rev --json [--version] [--work]. With a source, the quote must be in that file of the
// version (checkVersion). With mine: true the test becomes a gap test: the quote is the owner's words, with no file.
// way ai: the open rewrite of the test (or --work) is marked as saved, and the change keeps its sentence and its call.
export async function testExpectedSet({ root, outDir, values }) {
  const dir = outDir;
  const { saved, test } = testOf(dir, values.id);
  const reference = referenceOf(values.json);
  const rev = revOf(values.rev);
  const now = test.expectedRev ?? 1;
  if (rev !== now) throw new Error('The expected answer changed since the page showed it. Reload the page.');
  const mine = mineOf(reference);
  let quoteCheck = null;
  if (!mine) {
    const quote = String(reference.quote ?? '').trim(), source = String(reference.source ?? '').trim();
    if (!quote || !source) throw new Error('Give the exact words and their file, or your own words with no file.');
    const snapshot = checkVersion(dir, root, values.version);
    quoteCheck = { versionId: snapshot.versionId, ...checkInFile(snapshot, source, quote) };
    if (quoteCheck.found && !factualQuote(snapshot.files.find(f => f.path === source)?.text,quote))
      throw new Error('Choose a passage that states the answer.');
    if (!quoteCheck.found) throw new Error(`${quoteCheck.reason} The expected answer did not change.`);
  }
  let note = null, work = null;
  if (values.way === 'ai') {
    // Only a ready proposal can be saved: a failed one has no answer to save.
    work = readTestWork({ dir, id: values.work ?? null, questionId: test.id, kind: 'rewrite', open: true }).find(row => row.status === 'ready') ?? null;
    if (values.work && !work) throw new Error('This proposal is not open any more. Reload the page.');
    if (work) note = { sentence: work.sentence, trace: work.trace ?? null, workId: work.id };
  } else if (values.way === 'agent-answer') {
    const result = values.version ? saved.results.find(r => r.questionId === test.id && r.versionId === values.version) : newestResult(saved, test.id);
    note = { versionId: result?.versionId ?? values.version ?? null };
  } else if (values.way === 'context-line' && values.version) note = { versionId: values.version };
  const { changeId, rev: next } = setExpected({ dir, questionId: test.id, way: values.way, rev, note,
    reference: { answer: reference.answer, points: reference.points, quote: reference.quote, mine,
      source: mine ? null : reference.source, ...(reference.accepted !== undefined && { accepted: reference.accepted }) } });
  if (work) saveTestWork({ dir, id: work.id, status: 'saved' });
  return { id: test.id, changeId, rev: next, way: values.way, quoteCheck };
}

// test-expected-undo --id --change
export async function testExpectedUndo({ outDir, values }) {
  const dir = outDir;
  const { test } = testOf(dir, values.id);
  if (!values.change) throw new Error('Choose a change of this test.');
  const { changeId, rev } = undoExpected({ dir, questionId: test.id, changeId: values.change });
  return { id: test.id, changeId, rev, undid: values.change };
}

// test-accept-file --id --file. The file becomes a right place too (a change of the expected answer, way accept-file,
// that Undo takes back). Then code grades each kept finding again with gradeFinding, on the files of its own version,
// with no model call. Each one is saved as a new result with regradedAt, on the new expected answer; the old result stays
// in the log. A finding whose new grade needs the judge (no file holds the quote any more) is not graded again.
export async function testAcceptFile({ outDir, values }) {
  const dir = outDir;
  const { saved, test } = testOf(dir, values.id);
  const file = String(values.file ?? '').trim().replace(/^\.\//, '');
  if (!file) throw new Error('Choose a file.');
  if (test.grading !== 'find' || test.inContext === false || !test.quote)
    throw new Error('Only a test that expects exact words in a file can accept another file.');
  const accepted = Array.isArray(test.accepted) ? test.accepted : [];
  if (file === test.source || accepted.includes(file)) throw new Error('This file is already a right place for this test.');
  const kept = saved.results.filter(r => r.questionId === test.id && (!r.method || r.method === FIND_METHOD) && r.finding && r.status !== 'error');
  const snapshots = new Map();
  for (const result of kept) {
    const version = saved.versions.find(v => v.id === result.versionId);
    if (!version || version.revision !== result.revision || snapshots.has(version.id)) continue;
    snapshots.set(version.id, snapshotOf(dir, version.id));
  }
  const newest = newestSaved(saved.versions);
  if (newest && !snapshots.has(newest.id)) snapshots.set(newest.id, snapshotOf(dir, newest.id));
  if (![...snapshots.values()].some(s => s.files.some(f => f.path === file))) throw new Error('This file is not in a saved version.');

  const { changeId, rev } = setExpected({ dir, questionId: test.id, way: 'accept-file', rev: test.expectedRev ?? 1,
    note: { file }, reference: { answer: test.answer ?? test.quote, points: test.points ?? [], quote: test.quote, source: test.source,
      mine: false, accepted: [...accepted, file] } });
  const now = mapState({ dir }).questions.find(q => q.id === test.id);
  const regraded = [];
  for (const result of kept) {
    const snapshot = snapshots.get(result.versionId);
    if (!snapshot) continue;
    const graded = gradeFinding(now, result.finding, snapshot);
    if (graded.status === 'no-reference') continue;
    const { logId, current, rev: _rev, sameFiles, revision, questionRevision, ...rest } = result;
    recordResult({ dir, revision: snapshot.revision, questionRevision: now.revision,
      result: { ...rest, ...graded, regradedAt: new Date().toISOString() } });
    regraded.push({ versionId: result.versionId, before: result.status, after: graded.status });
  }
  return { id: test.id, changeId, rev, file, regraded };
}

// test-decide --id --pick
export async function testDecide({ outDir, values }) {
  const dir = outDir;
  const { test } = testOf(dir, values.id);
  if (values.result) return informationChoice({dir,questionId:test.id,versionId:values.version,logId:values.result,pick:values.pick});
  const saved = setDecision({ dir, questionId: test.id, pick: values.pick });
  return { id: test.id, decision: saved.questions.find(q => q.id === test.id)?.decision ?? null };
}

// ---------- Rewrite with AI ----------

const PROMPT = (() => {
  const text = readFileSync(PROMPT_FILE, 'utf8').trimEnd();
  const blanks = { maxPoints: String(MAX_POINTS), quoteChars: String(QUOTE_CHARS) };
  return text.replace(/\{\{(\w+)\}\}/g, (all, name) => blanks[name] ?? all);
})();
const rewriteTools = ['Read', 'Grep', 'Glob'];
const rewriteLabel = 'Rewrite the expected answer of a test';
const rewriteReply = result => ({ action: jsonOf(result.text), resolvedModel: resolvedModelOf(result), run: runEffort(result) });

// The proposal of the agent, checked by code. A field of the wrong form, a file that is not in the version, or a quote
// that the file (or, for a gap, the owner's sentence) does not hold gives a reason, and the work is saved as failed.
export function checkProposal(action, snapshot, sentence, test) {
  const text = value => (typeof value === 'string' ? value.trim() : '');
  const proposal = {
    answer: text(action?.answer), inContext: action?.inContext !== false,
    points: Array.isArray(action?.points) ? action.points.map(text).filter(Boolean) : [],
    quote: text(action?.quote) || null, source: text(action?.source).replace(/^\.\//, '') || null,
    searched: Array.isArray(action?.searched) ? action.searched.map(text).filter(Boolean).slice(0, 20) : []
  };
  const fail = reason => ({ proposal, quoteCheck: proposal.inContext ? { found: false, line: null } : null, reason });
  if (!proposal.answer) return fail('The agent gave no answer.');
  if (!proposal.points.length || proposal.points.length > MAX_POINTS) return fail(`The agent gave ${proposal.points.length} points. A test needs 1 to ${MAX_POINTS}.`);
  if (!proposal.quote) return fail('The agent gave no quote.');
  if (proposal.quote.length > QUOTE_CHARS) return fail('The quote of the agent is too long.');
  if (!proposal.inContext) {
    proposal.source = null;
    const owner = [sentence, test.inContext === false ? test.quote : ''].map(plain);
    if (!owner.some(words => words.includes(plain(proposal.quote)))) return fail('The quote is not in your sentence.');
    return { proposal, quoteCheck: null, reason: null };
  }
  if (!proposal.source) return fail('The agent gave no file for the quote.');
  const check = checkInFile(snapshot, proposal.source, proposal.quote);
  if (check.found && !factualQuote(snapshot.files.find(f => f.path === proposal.source)?.text,proposal.quote))
    return fail('Choose a passage that states the answer.');
  if (!check.found) return { proposal, quoteCheck: { found: false, line: null }, reason: `${check.reason} (${proposal.source})` };
  return { proposal, quoteCheck: { found: true, line: check.line }, reason: null };
}

// test-rewrite --id --version --sentence --yes. One read-only agent run (Sonnet) in a copy of the saved files of the
// version, as the generator runs. It proposes answer, points, quote and source. Code checks the quote. The work is saved
// as a testWork row (ready or failed), and nothing changes on the test until the owner saves the proposal with
// test-expected-set --way ai. The run is recorded (operation rewrite), and map-versions/rewrite-run.json holds its id
// while it runs, so the page can follow it live.
export async function testRewrite({ root, outDir, values }) {
  const dir = outDir;
  const { test } = testOf(dir, values.id);
  const sentence = String(values.sentence ?? '').trim();
  if (!sentence) throw new Error('Write what the expected answer should say.');
  if (sentence.length > 1000) throw new Error('Keep the sentence under 1000 characters.');
  const snapshot = snapshotOf(dir, values.version);
  const versionId = values.version;
  const input = { task: REWRITE_METHOD, question: test.question, kind: test.kind ?? null,
    expected: { answer: test.answer ?? null, points: test.points ?? [], quote: test.quote ?? (test.expected || null),
      source: test.source ?? test.expectedFile ?? null, inContext: test.inContext !== false },
    sentence, entryFiles: snapshot.entries ?? [] };
  const runFile = path.join(dir, 'map-versions', 'rewrite-run.json');
  const info = { pid: process.pid, versionId, questionId: test.id, startedAt: new Date().toISOString(), traceRunId: randomUUID() };
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  let work;
  try {
    work = mkdtempSync(path.join(os.tmpdir(), 'context-health-rewrite-'));
    const cwd = writeSnapshotFolder(snapshot, path.join(work, 'files'));
    writeRunFile(runFile, info);
    let trace = null;
    const outcome = await traceRun({ dir, root, operation: 'rewrite', versionId, revision: snapshot.revision, id: info.traceRunId }, async () => {
      try {
        const reply = await requestMapModel({ model: REWRITE_MODEL, input, instructions: PROMPT, label: rewriteLabel,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(TIME_LIMIT_MS)]), onCall: call => { trace ??= call; },
          tools: rewriteTools, cwd, extraArgs: [...AGENT_ARGS, '--max-budget-usd', String(REWRITE_BUDGET_USD)],
          parse: rewriteReply, maxOutputBytes: MAX_STREAM_BYTES });
        return { ...checkProposal(reply.action, snapshot, sentence, test), resolvedModel: reply.resolvedModel, run: reply.run };
      } catch (error) {
        return { proposal: null, quoteCheck: null, reason: error.message === 'not JSON' ? 'The agent gave an answer that could not be read.' : error.message };
      }
    });
    const data = { versionId, sentence, proposal: outcome.proposal, quoteCheck: outcome.quoteCheck, reason: outcome.reason,
      trace: trace ?? { runId: info.traceRunId, callId: null }, ...(outcome.resolvedModel && { model: outcome.resolvedModel }), ...(outcome.run && { run: outcome.run }) };
    // A ready proposal replaces every older open one. A failed run replaces only an older failed one: when a ready
    // proposal is open, it stays, the failed run is kept closed (discarded, with its reason and its call), and the
    // command fails with the reason, so the job says it.
    const older = readTestWork({ dir, questionId: test.id, kind: 'rewrite', open: true });
    const kept = outcome.reason ? older.find(row => row.status === 'ready') ?? null : null;
    const saved = saveTestWork({ dir, questionId: test.id, kind: 'rewrite', status: kept ? 'discarded' : outcome.reason ? 'failed' : 'ready', data });
    for (const row of older) if (row.id !== kept?.id) saveTestWork({ dir, id: row.id, status: 'discarded' });
    if (kept) throw new Error(`The new rewrite failed: ${outcome.reason} The proposal of before stays.`);
    return { id: test.id, work: saved };
  } finally {
    try { if (work) rmSync(work, { recursive: true, force: true }); rmSync(runFile, { force: true }); } finally {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
    }
  }
}
