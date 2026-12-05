// Suggest tests and the list of saved tests: the commands tests-suggest, tests-draft, tests-keep, test-retire and
// test-restore (dispatched by screen-tests.mjs). Each handler gets { root, outDir, toolRoot, home, values, log } and
// returns the JSON object that the command prints.
// Also the state of Suggest tests for the screen (suggestState), and the links of a draft (draftLinks): the work groups
// and the corrections of each candidate, from the draft, or from the recorded run of the generator for an older draft.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { jsonOf } from './intents.mjs';
import { uniqueName } from './screen-questions.mjs';
import { correctionSources, GENERATOR_METHOD, sessionSummary } from './ui/map-generator.mjs';
import { createVersion, generatedBatches, mapWorkingState, restoreQuestion, retireQuestion, saveGeneratedQuestions } from './ui/map-versions.mjs';
import { readReportSource } from './ui/version-review.mjs';

const KINDS = new Set(['overview', 'system', 'how', 'process', 'why', 'rule', 'state']);
const text = value => (typeof value === 'string' && value.trim() ? value.trim() : null);

// ---------- the report key and the state of Suggest tests ----------

// The key of the report as the generator sees it (the same as generationReport in bench.mjs), or null with no report.
function reportOf({ dir, root }) {
  try {
    const { report } = readReportSource({ dir, root });
    if (report && Array.isArray(report.groups?.list) && Array.isArray(report.sessions?.list))
      return { report, reportKey: createHash('sha256').update(JSON.stringify([GENERATOR_METHOD, sessionSummary(report)])).digest('hex') };
  } catch { /* no report */ }
  return { report: null, reportKey: null };
}

// tests.suggest of the screen. ready: Suggest tests can start (a report and context files). draft: the newest draft.
// open: candidates to review; kept: saved as tests; stale: the files or the report changed since the draft.
export function suggestState({ dir, root, working, files, place }) {
  const { reportKey } = reportOf({ dir, root });
  let draft = null;
  try {
    const [batch] = generatedBatches({ dir, root, working });
    if (batch) draft = { batchId: batch.id, at: batch.createdAt ?? null,
      open: batch.candidates.filter(c => c.status === 'available').length, kept: batch.candidates.filter(c => c.status === 'saved').length,
      stale: batch.stale || (reportKey !== null && batch.reportKey !== reportKey) };
  } catch { draft = null; }
  const reason = !reportKey ? 'Check the sessions first. Suggest tests reads them.'
    : !files ? `The ${place} has no context files yet.` : null;
  return { ready: !reason, reason, draft };
}

// ---------- the links of a draft ----------

// The recorded run of the generator that made a draft: the run file of traces/runs whose run.meta has its batchId.
function recordedRun(dir, batchId) {
  const folder = path.join(dir, 'traces', 'runs');
  if (!existsSync(folder)) return null;
  for (const name of readdirSync(folder).filter(item => item.includes('_generate') && item.endsWith('.jsonl')).sort().reverse()) {
    const raw = readFileSync(path.join(folder, name), 'utf8');
    if (!raw.includes(batchId)) continue;
    const events = raw.split('\n').filter(Boolean).flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
    if (events.some(event => event.type === 'run.meta' && event.meta?.batchId === batchId)) return events;
  }
  return null;
}

// The corrections of each candidate from the recorded run, by the same rule as generateAgentQuestions
// (map-generator.mjs): the first call gives the questions and the outcomes, a repair call drops, adds and moves them.
// The session of each correction comes from the report, matched by the owner's words. No model call.
function linksFromRun(events, report) {
  const starts = events.filter(event => event.type === 'call.start');
  const ends = events.filter(event => event.type === 'call.end');
  const input = JSON.parse(starts[0]?.sent?.input ?? 'null');
  const first = jsonOf(String(ends[0]?.text ?? ''));
  const corrections = Array.isArray(input?.sessions?.corrections) ? input.sessions.corrections : [];
  const count = Array.isArray(first.questions) ? first.questions.length : 0;
  let outcomes = (Array.isArray(first.corrections) ? first.corrections : [])
    .map(o => ({ ...o, position: Number.isInteger(o?.question) && o.question >= 0 && o.question < count ? o.question : null }));
  if (ends[1]?.text) {
    const repair = jsonOf(String(ends[1].text));
    const drop = new Set((Array.isArray(repair.drop) ? repair.drop : []).filter(Number.isInteger));
    const added = Array.isArray(repair.add) ? repair.add.length : 0;
    const keptOld = [...Array(count).keys()].filter(i => !drop.has(i));
    const fromOld = i => (keptOld.includes(i) ? keptOld.indexOf(i) : null);
    const inRepair = i => (i < count ? fromOld(i) : i - count < added ? keptOld.length + i - count : null);
    outcomes = outcomes.map(o => ({ ...o, position: o.position == null ? null : fromOld(o.position) }));
    const fixed = (Array.isArray(repair.corrections) ? repair.corrections : [])
      .map(o => ({ ...o, position: Number.isInteger(o?.question) && o.question >= 0 ? inRepair(o.question) : null }));
    outcomes = [...outcomes.filter(o => !fixed.some(f => f?.n === o?.n)), ...fixed];
  }
  const summary = report ? sessionSummary(report).corrections : [];
  const sources = report ? correctionSources(report) : [];
  const byCandidate = new Map();
  corrections.forEach((correction, n) => {
    const found = outcomes.findLast(o => o?.n === n);
    if (!['question', 'covered'].includes(found?.outcome) || found.position == null) return;
    const k = summary.findIndex(item => item.said === correction.said && item.work === correction.work);
    const source = sources[k] ?? { sessionId: null, message: null, at: null };
    const list = byCandidate.get(found.position) ?? [];
    list.push({ n, said: String(correction.said ?? ''), meaning: String(correction.meaning ?? ''), outcome: found.outcome,
      sessionId: source.sessionId ?? null, message: Number.isInteger(source.message) ? source.message : null, at: source.at ?? null });
    byCandidate.set(found.position, list);
  });
  const groups = (Array.isArray(input?.sessions?.groups) ? input.sessions.groups : [])
    .filter(g => typeof g?.work === 'string').map(g => ({ work: g.work, times: Number.isFinite(g.times) ? g.times : null }));
  return { groups, byCandidate };
}

const linkCache = new Map();
// The work groups of a draft and the corrections of each candidate (by its position from 0). A draft of the generator
// of today has them; an older draft gets them from its recorded run. null when neither has them.
export function draftLinks({ dir, root, batch }) {
  const own = batch.candidates.every(c => Array.isArray(c.corrections));
  if (own && Array.isArray(batch.groups))
    return { groups: batch.groups, byCandidate: new Map(batch.candidates.map((c, i) => [i, c.corrections])) };
  if (linkCache.has(batch.id)) return linkCache.get(batch.id);
  let links = null;
  try {
    const events = recordedRun(dir, batch.id);
    if (events) links = linksFromRun(events, reportOf({ dir, root }).report);
  } catch { links = null; }
  linkCache.set(batch.id, links);
  return links;
}

// ---------- the commands ----------

function bench(toolRoot, root, args, log) {
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [path.join(toolRoot, 'bin', 'context-health.mjs'), 'bench', root, ...args], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', fail);
    child.on('close', () => {
      let value = null;
      try { value = JSON.parse(out.trim().split('\n').at(-1) ?? ''); } catch { value = null; }
      if (!value) return fail(new Error('The generator did not answer.'));
      if (value.error) return fail(new Error(value.error));
      log?.(`bench ${args[0]} done`);
      done(value);
    });
  });
}

// Saves the files as a version when no version holds them, then returns the draft of this version and report, or runs
// the generator (1 or 2 model calls, Opus) and saves a draft. called: the generator ran.
export async function testsSuggest({ root, outDir, toolRoot, log }) {
  mkdirSync(outDir, { recursive: true });
  let { saved, working } = mapWorkingState({ dir: outDir, root });
  if (!working || working.filesChanged) {
    createVersion({ dir: outDir, root, name: uniqueName(saved.versions), matchWorking: true });
    ({ working } = mapWorkingState({ dir: outDir, root }));
  }
  const versionId = working.versionId;
  const estimate = await bench(toolRoot, root, ['--generate-estimate', '--version', versionId], log);
  if (!estimate.available) throw new Error(estimate.reportKey ? estimate.reason : 'Check the sessions first. Suggest tests reads them.');
  if (estimate.batch) return { batchId: estimate.batch.id, versionId, called: false };
  log('Suggesting tests');
  const made = await bench(toolRoot, root, ['--generate', '--version', versionId, '--revision', estimate.revision, '--report-key', estimate.reportKey, '--yes'], log);
  return { batchId: made.batch?.id ?? null, versionId, called: true };
}

// The newest draft: each candidate with all its fields and its state (available, saved, duplicate, rejected, stale).
export function testsDraft({ root, outDir }) {
  const [batch] = generatedBatches({ dir: outDir, root });
  if (!batch) throw new Error('No tests were suggested yet. Click Suggest tests.');
  const links = draftLinks({ dir: outDir, root, batch });
  const timesOf = work => links?.groups?.find(g => g.work === work)?.times ?? null;
  return {
    batchId: batch.id, at: batch.createdAt ?? null, versionId: batch.versionId, stale: batch.stale,
    candidates: batch.candidates.map((c, i) => ({
      id: c.id, question: c.question, kind: KINDS.has(c.kind) ? c.kind : null, part: text(c.part), work: text(c.work), workTimes: timesOf(c.work),
      need: text(c.need), answer: text(c.answer), points: c.points ?? [], quote: text(c.quote), source: text(c.source), otherSources: c.otherSources ?? [],
      inContext: c.inContext !== false, searched: c.searched ?? [], conflict: text(c.conflict), addedBy: c.addedBy ?? 'generator',
      state: c.status, problems: c.check?.problems ?? [],
      corrections: (links?.byCandidate.get(i) ?? []).map(({ said, at, sessionId, message, outcome }) => ({ said, at, sessionId, message, outcome })),
    })),
  };
}

// Saves the picked candidates (--batch, --candidate ...) as tests.
export function testsKeep({ root, outDir, values }) {
  const candidates = values.candidate ?? [];
  if (!values.batch) throw new Error('Choose the suggested tests with --batch.');
  if (!candidates.length) throw new Error('Pick at least one test.');
  const [batch] = generatedBatches({ dir: outDir, root, batchId: values.batch });
  if (!batch) throw new Error('These suggested tests are not saved any more. Reload the page.');
  if (batch.stale) throw new Error('The files changed since these tests were suggested. Click Suggest tests again.');
  const { imported } = saveGeneratedQuestions({ dir: outDir, root, batchId: batch.id, versionId: batch.versionId, revision: batch.revision, candidates });
  return { added: imported.added, skipped: imported.skipped };
}

// Takes a test out of the list and the runs (--id, --why). Its row and its results stay.
export function testRetire({ outDir, values }) {
  if (!values.id) throw new Error('Choose a test with --id.');
  retireQuestion({ dir: outDir, questionId: values.id, why: values.why ?? '' });
  return { ok: true, id: values.id };
}

// Puts a retired test back (--id).
export function testRestore({ outDir, values }) {
  if (!values.id) throw new Error('Choose a test with --id.');
  restoreQuestion({ dir: outDir, questionId: values.id });
  return { ok: true, id: values.id };
}
