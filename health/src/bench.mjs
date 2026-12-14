// `context-health bench <root> ...`: the saved versions and the shared benchmark questions of a project, as JSON,
// for another tool (the gcontext viewer). It uses the same store and runners as the dashboard (src/ui/server.mjs).
// Every call prints one JSON object on stdout, except --run, which prints one object per line and a last line
// { "done": ... }. An error prints { "error": "<sentence>" } and exits with 1. It never opens a page.
//   --state                                   free, writes nothing
//   --save-version "<name>"                   free: save the current files as a child of the closest version
//   --add-question --question <q> --expected <e>   free
//   --estimate --version <id>                 free: the questions with no result on that version, and the least calls
//   --run --version <id> --yes                paid: runs only the questions with no result on that version
//   --run --version <id> --question-id <id> --yes  paid: runs that one question, also when it has a result (the new result replaces it)
//   --run ... --points                        also checks the expected points of each find question (1 more call for a cited answer)
import { randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { dataRootOf, projectKey, writeRunFile } from './data-folder.mjs';
import { runMeta } from '../vendor/agent-trace/index.js';
import { listTraceRuns, prepareRequestPreview, traceRun, traceStore } from './request-inspection.mjs';
import { previewBenchmarkAnswers, runBenchmark } from './ui/map-benchmark.mjs';
import { findAnswer, informationAnswer, previewInformation, previewBenchmarkFinds } from './ui/map-find.mjs';
import { generateAgentQuestions, generationKey, previewGeneration, writeSnapshotFolder } from './ui/map-generator.mjs';
import { addQuestion, createVersion, generatedBatches, mapState, mapWorkingState, readSnapshot,
  informationQuestion, recordGeneratedBatch, recordResult, saveGeneratedQuestions, updateQuestion } from './ui/map-versions.mjs';
import { readReportSource } from './ui/version-review.mjs';

const MODEL = 'sonnet';
const GENERATION_PASS_BUDGET = 15;
const GENERATION = { model: 'opus', minCalls: 1, maxCalls: 2, maxBudgetUsd: 2 * GENERATION_PASS_BUDGET };
const FOUND = new Set(['found', 'found-elsewhere', 'found-judged', 'correct', 'not-in-context']);
const MISSED = new Set(['missed', 'incorrect', 'claims-found']);

class BenchError extends Error {}
const print = value => process.stdout.write(JSON.stringify(value) + '\n');

// How structure-verdict.mjs counts a result: graded found kinds are found, missed or wrong is missed, a result
// that needs a person or a judge is waiting. No result, or a run that failed (it runs again), is not run.
export function verdictOf(result) {
  if (!result || result.status === 'error') return 'not-run';
  if (FOUND.has(result.status)) return 'found';
  if (MISSED.has(result.status)) return 'missed';
  return 'waiting';
}

function resultView(result) {
  const verdict = verdictOf(result);
  if (verdict === 'not-run') return { verdict, answer: null, citedFile: null, seconds: null };
  const answer = result.finding?.quote ?? result.answer ?? '';
  return { verdict, answer: answer || null, citedFile: result.source || null,
    ...(result.evidence && Object.hasOwn(result.evidence, 'sourceMatched') && {
      route: result.evidence.route ?? null, ...(result.regraded && { regraded: true })
    }),
    seconds: Number.isFinite(result.elapsedMs) ? Math.round(result.elapsedMs / 100) / 10 : null };
}

// The result of each question on each version. A result of older files of the version does not count.
export function resultsOf(saved) {
  const revisions = new Map(saved.versions.map(v => [v.id, v.revision]));
  const byPair = new Map();
  for (const r of saved.results) if (revisions.get(r.versionId) === r.revision) byPair.set(r.versionId + '\n' + r.questionId, r);
  return (versionId, questionId) => byPair.get(versionId + '\n' + questionId) ?? null;
}

const publicQuestion = (q, results = {}) => ({ id: q.id, question: q.question, expected: q.expected,
  ...(q.grading === 'source' && { grading: q.grading, expectedFile: q.expectedFile }), results });

function versionViews(saved, result) {
  const names = new Map(saved.versions.map(v => [v.id, v.name]));
  return saved.versions.map(v => {
    const counts = { total: saved.questions.length, answered: 0, found: 0, missed: 0, waiting: 0, notRun: 0 };
    for (const q of saved.questions) {
      const verdict = verdictOf(result(v.id, q.id));
      counts[verdict === 'not-run' ? 'notRun' : verdict] += 1;
    }
    counts.answered = counts.total - counts.notRun;
    return { id: v.id, name: v.name, revision: v.revision, createdAt: v.createdAt, parentId: v.parentId ?? null,
      parentName: v.parentId ? names.get(v.parentId) ?? null : null, fileCount: v.fileCount, results: counts };
  });
}

function stateOf({ dir, root, information }) {
  const { saved, current, working } = mapWorkingState({ dir, root, information });
  const result = resultsOf(saved);
  const questions = saved.questions.map(q => publicQuestion(q,
    Object.fromEntries(saved.versions.map(v => [v.id, resultView(result(v.id, q.id))]))));
  const { reportKey = null, reason } = generationReport({ dir, root });
  const batches = generatedBatches({ dir, root, working }).map(({ candidates, ...batch }) => ({
    ...batch, candidateCount: candidates.length, selectableCount: candidates.filter(q => q.selectable).length
  }));
  return { versions: versionViews(saved, result), current, working, questions,
    generation: { ...GENERATION, reportAvailable: Boolean(reportKey), reportKey, reason, batches } };
}

function generationReport({ dir, root }) {
  try {
    const { report } = readReportSource({ dir, root });
    if (report && Array.isArray(report.groups?.list) && Array.isArray(report.sessions?.list)) {
      const reportKey = generationKey(report);
      return { report, reportKey, reason: null };
    }
    return { reason: 'Analyze the project to create a context report first.' };
  } catch (error) {
    return { reason: error.message };
  }
}

function generationPlan({ dir, root, versionId }) {
  const { saved, working } = mapWorkingState({ dir, root });
  const version = saved.versions.find(v => v.id === versionId);
  const { report, reportKey = null, reason: reportReason } = generationReport({ dir, root });
  const revision = version?.revision ?? null;
  const drafts = generatedBatches({ dir, root, working }).filter(b => b.versionId === versionId);
  const batch = drafts.find(b => b.revision === revision && b.reportKey === reportKey) ?? null;
  let reason = reportReason;
  if (!version || working?.versionId !== versionId) reason = 'Choose the saved version that the project is working from.';
  else if (!version.fileCount) reason = 'Save a version that has context files first.';
  return { report, estimate: { ...GENERATION, available: !reason, reason, versionId: versionId ?? null, revision, reportKey,
    batch, recentBatchId: drafts[0]?.id ?? null } };
}

async function generate({ dir, root, versionId, revision, reportKey, yes }) {
  if (!yes) throw new BenchError('An agent uses the saved guides and session evidence to draft questions. Checks flag unsupported questions and gaps in coverage, and the agent can revise the draft once. The draft is saved for review. Add --yes to start it.');
  function plan() {
    const { report, estimate } = generationPlan({ dir, root, versionId });
    if (!estimate.available) throw new BenchError(estimate.reason);
    if (!revision || revision !== estimate.revision) throw new BenchError('The saved version changed or needs confirmation. Use --generate-estimate to check the current version and report.');
    if (!reportKey || reportKey !== estimate.reportKey) throw new BenchError('The report changed or needs confirmation. Use --generate-estimate to check the current version and report.');
    return { report, batch: estimate.batch };
  }
  const existing = plan().batch;
  if (existing) return existing;
  const claim = claimRun(dir);
  const controller = new AbortController();
  const stop = () => controller.abort();
  const runFile = path.join(dir, 'map-versions', 'suggest-run.json');
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  let work;
  try {
    const { report, batch } = plan();
    if (batch) return batch;
    const snapshot = readSnapshot({ dir, versionId });
    if (snapshot.revision !== revision) throw new BenchError('The version changed before generation started.');
    work = mkdtempSync(path.join(os.tmpdir(), 'context-health-generate-'));
    // traceRunId: the recorded run of the generator calls, for the live viewer of Suggest tests (viewer/server/screen.ts),
    // as bench-run.json for --run. The file is deleted at the end.
    const info = { pid: process.pid, versionId, startedAt: new Date().toISOString(), traceRunId: randomUUID() };
    writeRunFile(runFile, info);
    return await traceRun({ dir, root, operation: 'generate', versionId, revision, id: info.traceRunId }, async () => {
      const result = await generateAgentQuestions({ snapshot, report, model: GENERATION.model, folder: path.join(work, 'files'),
        budgetUsd: GENERATION_PASS_BUDGET, signal: controller.signal,
        onModel: process.send && (active => process.send({ type: active ? 'modelStart' : 'modelEnd' })) });
      const saved = recordGeneratedBatch({ dir, root, versionId, revision, reportKey, model: GENERATION.model, snapshot, result });
      runMeta({ batchId: saved.id });
      return saved;
    });
  } finally {
    try { if (work) rmSync(work, { recursive: true, force: true }); rmSync(runFile, { force: true }); } finally { claim.close(); }
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
  }
}

// questionId: only that question, with or without a result on the version.
export function callRange(question) {
  if (question.grading === 'find') {
    const calls = question.answer?.trim() && question.points?.length ? 2 : 0;
    return { min:calls, max:calls };
  }
  return { min:1, max:question.grading === 'judge' ? 8 : 7 };
}

function pending(saved, versionId, questionId, information = false) {
  const version = saved.versions.find(v => v.id === versionId);
  if (!version) throw new BenchError('Choose a saved version with --version <id>.');
  if (questionId) {
    const question = saved.questions.find(q => q.id === questionId);
    if (!question) throw new BenchError('Choose a saved question with --question-id <id>.');
    return { version, questions: [question] };
  }
  const result = resultsOf(saved);
  return { version, questions: saved.questions.filter(q => isDue(q, result(versionId, q.id), information)) };
}

export function isDue(question, row, information = true) {
  if (information && question.grading === 'find') {
    return callRange(question).max > 0 && (!row?.grade || row.reasonCode === 'check-failed');
  }
  return verdictOf(row) === 'not-run';
}

async function inspectRequests({ dir, root, toolRoot, home, operation, versionId, runId, information }) {
  if (!['generate', 'benchmark', 'analysis', 'rewrite', 'test-fix'].includes(operation))
    throw new BenchError('Choose --operation generate, benchmark, analysis, rewrite or test-fix.');
  if (operation === 'analysis' && versionId)
    throw new BenchError('Session analysis is for the project, without a saved version.');
  if (operation !== 'analysis' && !versionId) versionId = mapWorkingState({ dir, root }).working?.versionId;
  const runs = await listTraceRuns({ dir, root, operation, versionId });
  const result = { operation, projectRoot: root, ...(versionId && { versionId }), runs };
  if (runId) {
    if (!runs.some(run => run.id === runId)) throw new BenchError('No recorded requests match this project, operation and version.');
    return { ...result, recorded: await traceStore(dir).readRun(runId), preview: { steps: [] } };
  }
  if (operation === 'analysis') {
    const { previewAnalysis } = await import('./analysis-inspection.mjs');
    return { ...result, preview: await prepareRequestPreview(runs, () => previewAnalysis({ root, dir, toolRoot, home })) };
  }
  // Rewrite with AI and Propose changes start from the page of one test: only their recorded runs show here.
  if (operation === 'rewrite' || operation === 'test-fix')
    return { ...result, preview: { steps: [], note: 'This run starts from the page of one test. Its recorded runs are listed here.' } };
  const preview = await prepareRequestPreview(runs, () => inspectMapPreview({ dir, root, operation, versionId, information }));
  return { ...result, preview };
}

function inspectMapPreview({ dir, root, operation, versionId, information }) {
  const saved = mapState({ dir, information });
  const version = saved.versions.find(v => v.id === versionId);
  if (versionId && !version) throw new BenchError('Choose a saved version to inspect.');
  const snapshot = version ? readSnapshot({ dir, versionId }) : null;
  if (operation === 'generate') {
    const { report, reason } = generationReport({ dir, root });
    return { steps: previewGeneration({ snapshot, report }),
      note: !snapshot ? 'Save a version to see the file list and prepare the first request.' :
        reason ?? 'The first request is prepared from the saved version and current report. A completed draft for the same inputs is reused.' };
  }
  const questions = version ? pending(saved, versionId, null, information).questions : [];
  return questions.length ? {
    steps: [
      ...previewBenchmarkAnswers({ questions: questions.filter(q => q.grading !== 'find'), snapshot }),
      ...(information ? previewInformation : previewBenchmarkFinds)({ questions: questions.filter(q => q.grading === 'find'), snapshot })
    ],
    note: 'This preview shows the first request for each pending question. Later requests depend on what the agent finds and how its answer is checked.'
  } : { steps: [], note: !version ? 'Save a version to preview a benchmark request.' :
    saved.questions.length ? 'All questions on this version already have a result.' : 'Add a question to preview a benchmark request.' };
}

// The same run as the dashboard (src/ui/server.mjs, runFind): find mode needs the saved files of the version in a
// folder of their own, removed after the session.
async function runFind({ snapshot, question, signal, points = false, information }) {
  const work = mkdtempSync(path.join(os.tmpdir(), 'context-health-find-'));
  try {
    const cwd = writeSnapshotFolder(snapshot, path.join(work, 'files'));
    const found = await (information ? informationAnswer : findAnswer)({ question, snapshot, cwd, model: MODEL, signal, points });
    return { answer: found.finding?.quote ?? '', model: MODEL, resolvedModel: found.resolvedModel ?? null, lookups: found.steps?.length ?? 0, ...found };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// The file of a running job, written whole or not at all.

// A separate SQLite lock allows results to be written during a run. The operating system releases it
// even if the runner is killed. The JSON file is only for progress and for stopping the process group.
function claimRun(dir) {
  const folder = path.join(dir, 'map-versions');
  const db = new DatabaseSync(path.join(folder, 'bench-lock.sqlite'));
  try {
    db.exec('BEGIN EXCLUSIVE');
  } catch (error) {
    db.close();
    if (error.errcode === 5)
      throw new BenchError('A benchmark run is already in progress. Stop it or wait for it to end.');
    throw error;
  }
  return db;
}

async function run({ dir, root, versionId, questionId, hasPending, points = false, information }) {
  const done = { versionId, ran: 0, found: 0, missed: 0, waiting: 0, failed: 0, stopped: false };
  if (!hasPending) return print({ done });
  const controller = new AbortController();
  const stop = () => controller.abort();
  const claim = claimRun(dir);
  const pidFile = path.join(dir, 'map-versions', 'bench-run.json');
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  try {
    // Another run may have finished between the first read and the claim.
    const { version, questions } = pending(mapState({ dir, information }), versionId, questionId, information);
    if (!questions.length) return print({ done });
    const snapshot = readSnapshot({ dir, versionId });
    if (snapshot.revision !== version.revision)
      throw new BenchError('The version changed before the benchmark started. Run it again.');
    // traceRunId: the recorded run of these calls. The viewer reads it from this file while the run goes on, so the page
    // can show the run live (viewer/server/screen.ts).
    const info = { pid: process.pid, versionId, questions: questions.length, startedAt: new Date().toISOString(), traceRunId: randomUUID() };
    writeRunFile(pidFile, info);
    print({ started: { ...info, pidFile, versionName: version.name } });
    await traceRun({ dir, root, operation: 'benchmark', versionId, revision: snapshot.revision, id: info.traceRunId }, async () => {
      for (const question of questions) {
        if (controller.signal.aborted) break;
        const runner = question.grading === 'find' ? runFind : runBenchmark;
        const effective = information && question.grading === 'find' ? informationQuestion({dir,question,snapshot}) : question;
        const measured = await runner({ snapshot, question:effective, model: MODEL, signal: controller.signal, points, information });
        if (controller.signal.aborted) break;
        const result = { ...measured, versionId, questionId: question.id, measuredAt: new Date().toISOString() };
        recordResult({ dir, root, result, revision: snapshot.revision, questionRevision: question.revision });
        const view = resultView(result);
        done.ran += 1;
        if (view.verdict === 'not-run') done.failed += 1;
        else done[view.verdict] += 1;
        print({ question: question.id, ...view, ...(result.status === 'error' && { error: result.error ?? 'The question could not run.' }) });
      }
    });
    done.stopped = controller.signal.aborted;
    print({ done });
  } finally {
    try { rmSync(pidFile, { force: true }); } finally { claim.close(); }
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
  }
}

const USAGE = `Usage: context-health bench <folder> <action>
  --information                                use the answer and point check for find tests
  --state                                      the versions, the questions and their results (free)
  --save-version "<name>"                      save the context files of now as a new version (free)
  --add-question --question "<q>" --expected "<e>"   add a benchmark question (free)
  --add-question --question "<q>" --expected-file "<path>"   add a question graded by file (free)
  --update-question <id> --question "<q>" --expected-file "<path>"   grade an existing question by file (free)
  --estimate --version <id>                    check how many questions still need a result
  --run --version <id> --yes                   check pending questions against the saved files and save the results
  --run --version <id> --question-id <id> --yes  check that one question again, and replace its result
  --run ... --points                           also check the expected points of each question the agent finds
  --generate-estimate --version <id>           check the report, saved version and any draft for those inputs
  --generate --version <id> --revision <rev> --report-key <key> --yes  draft questions from saved guides and session evidence
  --generated --batch <id>                     review a saved batch (free)
  --save-generated --batch <id> --version <id> --revision <rev> --candidate <id>  save selected questions (free)
  --inspect-requests --operation <operation> [--version <id>] [--run-id <id>]  review planned and recorded requests (free)`;

export async function bench(argv, { toolRoot, home = os.homedir() }) {
  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
      information: { type: 'boolean', default: false }, state: { type: 'boolean', default: false }, 'save-version': { type: 'string' }, 'add-question': { type: 'boolean', default: false },
      'update-question': { type: 'string' }, 'expected-file': { type: 'string' },
      question: { type: 'string' }, expected: { type: 'string' }, estimate: { type: 'boolean', default: false },
      run: { type: 'boolean', default: false }, version: { type: 'string' }, yes: { type: 'boolean', short: 'y', default: false },
      'generate-estimate': { type: 'boolean' }, generate: { type: 'boolean' }, generated: { type: 'boolean' },
      'save-generated': { type: 'boolean' }, revision: { type: 'string' }, batch: { type: 'string' },
      'report-key': { type: 'string' },
      'inspect-requests': { type: 'boolean' }, operation: { type: 'string' }, 'run-id': { type: 'string' },
      candidate: { type: 'string', multiple: true }, 'question-id': { type: 'string' }, points: { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false } } }));
  } catch (error) {
    print({ error: error.message });
    return 1;
  }
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  try {
    const actions = ['state', 'save-version', 'add-question', 'update-question', 'estimate', 'run', 'generate-estimate', 'generate', 'generated',
      'save-generated', 'inspect-requests'].filter(name => values[name] !== undefined && values[name] !== false);
    if (actions.length !== 1) throw new BenchError('Choose one action. See bench --help for the available actions.');
    if (positionals.length !== 1) throw new BenchError('Give the project folder: context-health bench <folder> --state.');
    const root = path.resolve(positionals[0]);
    if (!statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw new BenchError(`There is no folder ${root}.`);
    const dir = path.join(dataRootOf(toolRoot, home), projectKey(root));
    const [action] = actions;
    const information = values.information;

    if (action === 'state') {
      print(stateOf({ dir, root, information }));
    } else if (action === 'save-version') {
      mkdirSync(dir, { recursive: true });
      const after = createVersion({ dir, root, name: values['save-version'], matchWorking: true });
      print({ version: versionViews(after, resultsOf(after)).find(v => v.id === after.createdVersionId) });
    } else if (action === 'add-question' || action === 'update-question') {
      mkdirSync(dir, { recursive: true });
      const editable = { dir, root, question: values.question, expected: values.expected, expectedFile: values['expected-file'] };
      const questionId = values['update-question'];
      const after = action === 'add-question' ? addQuestion(editable) : updateQuestion({ ...editable, questionId });
      const question = after.questions.find(q => questionId ? q.id === questionId : q.question === values.question.trim());
      const result = resultsOf(after);
      print({ question: publicQuestion(question, Object.fromEntries(after.versions.map(v => [v.id, resultView(result(v.id, question.id))]))) });
    } else if (action === 'estimate') {
      const { questions } = pending(mapState({ dir, information }), values.version, values['question-id'], information);
      // The least number of calls: one agent session for each question. A judge or more lookups can add calls.
      const ranges = questions.map(callRange);
      const min = ranges.reduce((sum,r) => sum + r.min,0);
      const max = ranges.reduce((sum,r) => sum + r.max,0);
      print({ questions: questions.length, calls: information ? min : questions.length, ...(information && {minCalls:min,maxCalls:max}), model: MODEL });
    } else if (action === 'run') {
      const saved = mapState({ dir, information });
      const questionId = values['question-id'];
      const { questions } = pending(saved, values.version, questionId, information);
      if (!values.yes) throw new BenchError(`An agent checks ${questions.length} pending question${questions.length === 1 ? '' : 's'} against the saved files. The benchmark saves the results and supporting evidence. Add --yes to start it.`);
      await run({ dir, root, versionId: values.version, questionId, hasPending: questions.length > 0, points: values.points, information });
    } else if (action === 'generate-estimate') {
      print(generationPlan({ dir, root, versionId: values.version }).estimate);
    } else if (action === 'generate') {
      print({ batch: await generate({ dir, root, versionId: values.version, revision: values.revision,
        reportKey: values['report-key'], yes: values.yes }) });
    } else if (action === 'generated') {
      if (!values.batch) throw new BenchError('Choose a generated batch with --batch <id>.');
      const [batch] = generatedBatches({ dir, root, batchId: values.batch });
      if (!batch) throw new BenchError('Choose a generated batch from this project.');
      print({ batch });
    } else if (action === 'save-generated') {
      if (values['report-key'] !== undefined) {
        const { reportKey } = generationReport({ dir, root });
        const [batch] = values.batch ? generatedBatches({ dir, root, batchId: values.batch }) : [];
        if (!reportKey || reportKey !== values['report-key'] || reportKey !== batch?.reportKey)
          throw new BenchError('The project report changed. Review a draft for the current report before saving questions.');
      }
      print(saveGeneratedQuestions({ dir, root, batchId: values.batch, versionId: values.version,
        revision: values.revision, candidates: values.candidate }));
    } else if (action === 'inspect-requests') {
      print(await inspectRequests({ dir, root, toolRoot, home, operation: values.operation, versionId: values.version,
        runId: values['run-id'], information }));
    }
    return 0;
  } catch (error) {
    print({ error: error.message });
    return 1;
  }
}
