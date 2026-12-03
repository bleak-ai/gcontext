// The dashboard server. It listens on 127.0.0.1 only. A request with another Host is refused (DNS rebinding),
// and each API request needs the token of the page, so another web site cannot start a run that costs money.
import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Worker } from 'node:worker_threads';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { traceHandler } from '@bernatsampera/agent-trace';
import { moveOldFolders, projectKey, readJson } from '../data-folder.mjs';
import { buildFixes, selectFindings } from '../fixes.mjs';
import { EXPLORER_MARKER, LOOK, LOOK_META, render } from '../render.mjs';
import { GIT_REASONS, discardFix, fixConflicts, previewFix, readyFix } from '../fix-worktree.mjs';
import { listTraceRuns, prepareRequestPreview, traceRun, traceStore } from '../request-inspection.mjs';
import { listProjects, listSuggestions, newProject, readProject, refuse, saveSettings } from './projects.mjs';
import { Runs } from './runs.mjs';
import {
  addQuestion, addQuestions, importQuestions, mapState, readSnapshot, readVersionReportKey, recordResult, removeQuestion, updateQuestion
} from './map-versions.mjs';
import { previewBenchmarkAnswers, runBenchmark } from './map-benchmark.mjs';
import { FIND_METHOD, findAnswer, previewBenchmarkFinds, regradeFind } from './map-find.mjs';
import { writeSnapshotFolder } from './map-generator.mjs';
import { compareVersions, refactorEvidence } from './structure-verdict.mjs';
import { readdirSync } from 'node:fs';
import { benchmarkIntents, generateBenchmarkQuestions, previewIntentQuestions } from './map-questions.mjs';
import { savedMapPage } from './saved-map-page.mjs';
import { fontFaces } from '../fonts.mjs';
import { analysisCompanionPath, hasAnalysisHook, readAnalysisCompanion } from '../gcontext.mjs';
import { projectEvidence, projectSessionReads, projectSessionLink } from './project-evidence.mjs';
import { dashboardProof, workspaceOrigin } from './address.mjs';

const PAGE = new URL('./page/', import.meta.url);
const ASSETS = { '/app.js': 'text/javascript', '/app.css': 'text/css', '/workspace.css': 'text/css',
  '/map-versions.js': 'text/javascript', '/project-evidence.js': 'text/javascript' };
// The <agent-trace> element that shows a recorded run. The page loads it without the token, as any other script.
const TRACE_VIEWER = fileURLToPath(import.meta.resolve('@bernatsampera/agent-trace/viewer'));
const DEFAULT_PORT = 4747;
// In the dashboard, the report has no header and no terminal commands: the bar above it has the buttons.
const EMBED = '<style id="embed">#copy-md-btn, .wrap > header, .fixcmd, .cmdbox, .standalone-only { display: none !important; } ' +
  '.dashboard-only { display: inline-flex !important; } html { padding-top: 0 !important; } body { background: var(--bg); } .wrap { padding-top: 28px; }</style>';
const EXPLORER = '<style id="explorer-embed">.wrap > :not(.grid), .grid .promptbox { display: none !important; } .wrap { padding:0!important;max-width:none; } body { background:var(--bg); } body:not(.full) .grid .mapbox { max-height:510px; } .grid #list { max-height:510px; } @media(max-width:760px) { body:not(.full) .grid .mapbox {max-height:320px;} .grid #list {max-height:400px;} }</style>';

class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); Object.assign(this, { status, extra }); }
}

// The folder dialog of the system. Returns a path, or null on a cancel.
function pick() {
  const custom = process.env.CONTEXT_HEALTH_PICKER_BIN;
  const [bin, args] = custom ? [custom, []]
    : process.platform === 'darwin' ? ['osascript', ['-e', 'activate', '-e', 'POSIX path of (choose folder with prompt "Choose a project folder")']]
      : ['zenity', ['--file-selection', '--directory']];
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', chunk => { out += chunk; });
    child.on('error', () => reject(new HttpError(500, `The folder dialog needs ${bin}.`)));
    child.on('close', code => {
      const value = out.trim();
      resolve(code === 0 && value ? (value.length > 1 ? value.replace(/\/$/, '') : value) : null);
    });
  });
}

async function readBody(request) {
  let text = '';
  for await (const chunk of request) {
    text += chunk;
    if (text.length > 1e6) throw new HttpError(413, 'The request is too large.');
  }
  if (!text) return {};
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object') return value;
  } catch { /* below */ }
  throw new HttpError(400, 'The request is not JSON.');
}

export async function startUi({ dataRoot, binPath, home, claudeSettingsHome, customHome, port }) {
  moveOldFolders(dataRoot);
  const token = randomBytes(24).toString('hex');
  const listeners = new Set();
  // Public events are invalidations. Project names, questions, errors and
  // other details are available only through the authenticated JSON routes.
  const notify = () => { for (const response of listeners) response.write('data: {"type":"activity"}\n\n'); };
  const latest = new Map();
  const versionNames = new Map();
  const workers = new Set();
  const runs = new Runs({ binPath, dataRoot, onChange(key, run) {
    latest.set(key, { id: run.id, kind: run.kind, status: run.status,
      stage: run.finishedAt ? 'finished' : run.activeCalls ? 'model' : 'processing',
      startedAt: run.startedAt, finishedAt: run.finishedAt, model: run.model, activeCalls: run.activeCalls,
      done: run.completedCalls, total: null, unit: ['analyse','fix'].includes(run.kind) ? 'calls' : null,
      canStop: run.status === 'running', error: run.error });
    notify();
  } });
  const benchmarks = new Map();
  const background = new Map();
  const inactiveMarks = new Map();
  let companionPath;
  let companionRead;
  let syncingBackground = false;
  const intentCache = new Map();
  let recentReport;
  const savedReports = new Map();
  const renderingReports = new Map();
  let picking = false;
  let hosts = new Set();

  const withRun = item => ({ ...item, run: runs.get(item.key), activity: latest.get(item.key) ?? null });
  const project = key => {
    const item = /^[^/\\]+$/.test(key) && !key.startsWith('.') ? readProject({ dataRoot, key, claudeSettingsHome }) : null;
    if (!item) throw new HttpError(404, 'There is no such project.');
    return item;
  };
  const free = key => {
    if (['running', 'stopping'].includes(latest.get(key)?.status)) throw new HttpError(409, 'A run is in progress for this project. Wait for it to finish.');
  };
  const bad = task => { try { return task(); } catch (error) { throw error instanceof HttpError ? error : new HttpError(400, error.message); } };
  const storage = item => ({ dir: path.join(dataRoot, item.key), root: item.root });
  async function companion() {
    const pkg = analysisCompanionPath(customHome || process.env.CLAUDE_CONFIG_DIR || claudeSettingsHome);
    if (pkg !== companionPath) {
      companionPath = pkg;
      companionRead = pkg ? readAnalysisCompanion(pkg, dataRoot).catch(() => null) : null;
    }
    return companionRead;
  }
  async function analysisTools(item) {
    if (!hasAnalysisHook({ root: item.root, home })) return null;
    return companion();
  }
  function backgroundAt(tools, mark, root) {
    const stamp = statSync(mark, { throwIfNoEntry: false });
    if (!stamp) return null;
    const run = tools.liveRun(mark, root, 300, false);
    return run && { ...run, id: 'gcontext-' + run.pid + '-' + stamp.mtimeMs, startedAt: stamp.mtime.toISOString() };
  }
  async function syncBackground() {
    if (syncingBackground) return;
    syncingBackground = true;
    try {
      const tools = await companion();
      if (!tools) return;
      const open = new Set();
      const directory = path.join(dataRoot, '.runs');
      for (const file of existsSync(directory) ? readdirSync(directory) : []) {
        if (!file.endsWith('.json')) continue;
        const key = file.slice(0, -5);
        const mark = tools.healthMark(dataRoot, key);
        const stamp = statSync(mark, { throwIfNoEntry: false })?.mtimeMs;
        if (stamp == null || inactiveMarks.get(key) === stamp) continue;
        const root = readJson(path.join(dataRoot, key, 'settings.json'), null)?.root;
        if (typeof root !== 'string' || projectKey(root) !== key) continue;
        const run = backgroundAt(tools, mark, root);
        if (!run) {
          if (Date.now() - stamp > 5000) inactiveMarks.set(key, stamp);
          continue;
        }
        open.add(key);
        if (runs.pid(key) === run.pid || background.get(key)?.id === run.id) continue;
        if (['running', 'stopping'].includes(latest.get(key)?.status) && !background.has(key)) continue;
        const job = { ...run, kind: run.calls ? 'analyse' : 'refresh', status: 'running',
          stage: run.calls ? 'model' : 'processing', canStop: true, activeCalls: run.calls ? 1 : 0 };
        background.set(key, job);
        latest.set(key, job);
        notify();
      }
      for (const [key, job] of background) {
        if (open.has(key)) continue;
        background.delete(key);
        const report = statSync(path.join(dataRoot, key, 'report.json'), { throwIfNoEntry: false });
        const completed = report?.mtimeMs >= Date.parse(job.startedAt);
        const stopped = job.status === 'stopping';
        finish(job, stopped ? 'stopped' : completed ? 'done' : 'failed',
          stopped || completed ? null : 'The background analysis ended before saving a report.');
      }
    } finally { syncingBackground = false; }
  }
  async function startReport(item, { calls = false, total = 0 } = {}) {
    free(item.key);
    const kind = calls ? 'analyse' : 'refresh';
    const args = [item.root, calls ? '--yes' : '--no-calls'];
    const model = calls ? item.settings.intentsModel : null;
    const tools = await companion();
    if (!tools) {
      free(item.key);
      return runs.start(item.key, kind, args, total, model);
    }
    const mark = tools.healthMark(dataRoot, item.key);
    return tools.startOnce(mark, () => {
      free(item.key);
      if (tools.liveRun(mark, item.root)) throw new HttpError(409, 'An analysis of this project is already running.');
      const run = runs.start(item.key, kind, args, total, model, { GCONTEXT_BACKGROUND: '1' });
      try { tools.markHealthRun(mark, runs.pid(item.key), calls, total); }
      catch (error) { runs.stop(item.key); throw error; }
      return run;
    });
  }
  const evidenceOptions = item => {
    const { dir, root } = storage(item);
    const settings = readJson(path.join(dir, 'settings.json'), null);
    return { root, home, claudeSettingsHome: settings?.claudeSettingsHome || claudeSettingsHome,
      oldPaths: settings?.oldPaths ?? [], report: readJson(path.join(dir, 'report.json'), null) };
  };
  const bench = (item, ...args) => runs.json(['bench', item.root, ...args]);
  function generationId(value, label) {
    if (typeof value !== 'string' || !/^[a-zA-Z0-9._-]{1,100}$/.test(value)) throw new HttpError(400, 'Choose ' + label + '.');
    return value;
  }
  const draftView = batch => batch && {
    id: batch.id, versionId: batch.versionId, revision: batch.revision, reportKey: batch.reportKey,
    stale: batch.stale, candidates: batch.candidates, setProblems: batch.setProblems
  };
  function begin(item, kind, details) {
    free(item.key);
    const job = { id: randomUUID(), kind, status: 'running', stage: 'preparing', startedAt: new Date().toISOString(),
      finishedAt: null, model: null, activeCalls: 0, done: 0, total: null, unit: null, canStop: false, error: null, ...details };
    latest.set(item.key, job);
    notify();
    return job;
  }
  function change(job, fields) {
    if (!job.finishedAt) { Object.assign(job, fields); notify(); }
  }
  function finish(job, status, error = null) {
    change(job, { status, stage: 'finished', canStop: false, activeCalls: 0, error, finishedAt: new Date().toISOString() });
  }
  function modelActivity(job, active) {
    change(job, { stage: active ? 'model' : 'processing', activeCalls: active ? 1 : 0,
      done: job.done + (!active && job.unit === 'calls' ? 1 : 0) });
  }
  async function mapWorker(kind, options, onReady) {
    const operation = new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./map-worker.mjs', import.meta.url), { workerData: { kind, options } });
      if (onReady) worker.once('online', onReady);
      worker.once('message', message => message.error
        ? reject(new HttpError(message.status || (kind === 'version-report' ? 500 : 400), message.error))
        : resolve(message.value));
      worker.once('error', reject);
      worker.once('exit', () => reject(new Error('The local map operation ended before returning a result.')));
    });
    workers.add(operation);
    try { return await operation; }
    finally { workers.delete(operation); }
  }
  async function localMapJob(item, kind, options) {
    const existingId = typeof options.versionId === 'string' && options.versionId.length <= 100 ? options.versionId : null;
    const name = typeof options.name === 'string' ? options.name.trim().slice(0, 80) : null;
    const job = begin(item, kind, { versionId: kind === 'child' ? null : existingId,
      versionName: name || versionNames.get(item.key)?.get(existingId) || null });
    try {
      const value = await mapWorker(kind, options, () => change(job, { stage: 'processing' }));
      if (kind === 'child' || kind === 'refactor-save') job.versionId = value.createdVersionId;
      if (value.refactor && (kind === 'refactor-start' || kind === 'refactor-review')) {
        job.versionId = value.refactor.versionId;
        job.versionName = value.refactor.versionName;
      }
      if (kind === 'capture') job.versionId = value.versions.find(version => version.name === name)?.id ?? null;
      finish(job, 'done');
      return value;
    } catch (error) {
      finish(job, 'failed', error.message);
      throw error;
    }
  }

  async function savedReport(item, versionId, requestedRevision) {
    const options = { ...storage(item), versionId };
    const saved = readVersionReportKey(options);
    if (!saved) throw new HttpError(404, 'This map version could not be found.');
    if (requestedRevision && requestedRevision !== saved.revision)
      throw new HttpError(409, 'This version was updated. Open it again to see the new report.');
    const cacheId = key => JSON.stringify([item.key, versionId, key]);
    if (saved.key && savedReports.has(cacheId(saved.key))) return savedReports.get(cacheId(saved.key));
    const requestKey = cacheId(saved.key || saved.revision);
    if (renderingReports.has(requestKey)) return renderingReports.get(requestKey);
    // The explorer and full report share the same calculations. Viewing either
    // one is independent of benchmark runs, including runs in another tab.
    const operation = mapWorker('version-report', { ...options, revision: saved.revision }).then(({ html, cacheKey }) => {
      if (cacheKey) {
        savedReports.set(cacheId(cacheKey), html);
        if (savedReports.size > 2) savedReports.delete(savedReports.keys().next().value);
      }
      return html;
    });
    renderingReports.set(requestKey, operation);
    try { return await operation; }
    finally { renderingReports.delete(requestKey); }
  }
  // Keep only intent labels and their document paths in memory. A report can be several MB.
  function intentsFor(item) {
    const file = path.join(dataRoot, item.key, 'report.json');
    const stat = statSync(file, { throwIfNoEntry: false, bigint: true });
    if (!stat) return [];
    const stamp = [stat.ino, stat.size, stat.ctimeNs].join(':');
    const previous = intentCache.get(item.key);
    if (previous?.stamp === stamp) return previous.intents;
    const report = readJson(file, null);
    if (!report) return [];
    const intents = benchmarkIntents(report);
    intentCache.set(item.key, { stamp, intents });
    return intents;
  }
  function versionState(item, saved = mapState(storage(item))) {
    versionNames.set(item.key, new Map(saved.versions.map(version => [version.id, version.name])));
    return { ...saved, comparisons: compareVersions(saved), intents: intentsFor(item).map(({ id, label }) => ({ id, label })),
      running: benchmarks.get(item.key)?.pair ?? null, activity: latest.get(item.key) ?? null };
  }
  // The reference of a find question (docs/questions/): only sent fields go on, so an old question stays as it is.
  const REFERENCE = ['quote', 'source', 'otherSources', 'points', 'answer', 'outdated', 'kind'];
  function referenceFields(body) {
    return body.quote === undefined ? {} : Object.fromEntries(REFERENCE.filter(key => body[key] !== undefined).map(key => [key, body[key]]));
  }
  function questionTrials(item) {
    const folder = path.join(storage(item).dir, 'map-versions', 'question-trials');
    if (!existsSync(folder)) return [];
    const trials = [];
    for (const id of readdirSync(folder).sort().reverse()) {
      const file = path.join(folder, id, 'trial.json');
      if (!/^[\w.-]+$/.test(id) || !existsSync(file)) continue;
      try {
        const trial = JSON.parse(readFileSync(file, 'utf8'));
        const questions = Array.isArray(trial.questions) ? trial.questions : [];
        trials.push({ id, file, at: trial.at ?? null, version: trial.version?.name ?? null, model: trial.model ?? null,
          questions: questions.length, usable: questions.filter(q => q && q.inContext !== false && q.check?.kept !== false && q.quote).length });
      } catch {}
    }
    return trials;
  }
  // Find mode needs the saved files of the version in a folder of their own, removed after the session.
  async function runFind({ snapshot, question, signal, onModel }) {
    const work = mkdtempSync(path.join(os.tmpdir(), 'context-health-find-'));
    try {
      const cwd = writeSnapshotFolder(snapshot, path.join(work, 'files'));
      const found = await findAnswer({ question, snapshot, cwd, model: 'sonnet', signal, onModel });
      return { answer: found.finding?.quote ?? '', model: 'sonnet', resolvedModel: found.resolvedModel ?? null, lookups: found.steps?.length ?? 0, ...found };
    } finally {
      rmSync(work, { recursive: true, force: true });
    }
  }
  function chosenIntent(item, id) {
    if (id == null || id === '') return { intentId: null, intentLabel: null };
    const found = intentsFor(item).find(intent => intent.id === id);
    if (!found) throw new HttpError(400, 'Choose an intent from the current report.');
    return { intentId: found.id, intentLabel: found.label };
  }

  function selectedIntents(item, intentIds) {
    if (!Array.isArray(intentIds) || !intentIds.length) throw new HttpError(400, 'Choose at least one intent.');
    const selected = new Set(intentIds);
    const intents = intentsFor(item).filter(intent => selected.has(intent.id));
    if (intents.length !== selected.size) throw new HttpError(400, 'An intent has changed. Choose intents from the current report.');
    return intents;
  }

  function previewPairs(options, saved, pairs) {
    const byVersion = new Map();
    const questions = new Map(saved.questions.map(question => [question.id, question]));
    for (const pair of pairs) {
      const versionId = pair?.versionId;
      const question = questions.get(pair?.questionId);
      if (!question || !saved.versions.some(v => v.id === versionId))
        throw new HttpError(400, 'Choose saved versions and questions to inspect.');
      const batch = byVersion.get(versionId) ?? [];
      batch.push(question);
      byVersion.set(versionId, batch);
    }
    return { steps: [...byVersion].flatMap(([versionId, batch]) => {
      const snapshot = readSnapshot({ ...options, versionId });
      const versionName = saved.versions.find(v => v.id === versionId).name;
      return [
        ...previewBenchmarkAnswers({ snapshot, questions: batch.filter(q => q.grading !== 'find') }),
        ...previewBenchmarkFinds({ snapshot, questions: batch.filter(q => q.grading === 'find') })
      ].map(step => byVersion.size > 1 ? { ...step, label: versionName + ': ' + step.label } : step);
    }) };
  }

  async function inspectRequests(item, { operation, versionId, runId, intentIds, pairs, finding, fingerprint }) {
    if (!['analysis', 'benchmark', 'intents', 'generate', 'fix'].includes(operation)) throw new HttpError(400, 'Choose an action to inspect.');
    if ([versionId, runId, finding, fingerprint].some(value => value != null && typeof value !== 'string') ||
      [intentIds, pairs].some(value => value != null && !Array.isArray(value)))
      throw new HttpError(400, 'Choose a saved version or run to inspect.');
    if (operation === 'generate') {
      try {
        return await bench(item, '--inspect-requests', '--operation', operation,
          ...(versionId ? ['--version=' + versionId] : []), ...(runId ? ['--run-id=' + runId] : []));
      } catch (error) {
        throw new HttpError(400, error.message);
      }
    }
    const options = storage(item);
    const projectWide = operation === 'analysis' || operation === 'fix';
    const saved = projectWide || (runId && versionId) ? null : mapState({ dir: options.dir });
    const historyVersion = projectWide ? undefined : versionId || pairs?.[0]?.versionId || saved?.versions.at(-1)?.id;
    const recorded = await listTraceRuns({ ...options, operation, versionId: historyVersion }).catch(error => { throw new HttpError(400, error.message); });
    const result = { operation, projectRoot: item.root, ...(historyVersion && { versionId: historyVersion }), runs: recorded };
    // The page shows a recorded run with <agent-trace>, which reads it from the agent-trace API of the project.
    if (runId) return { ...result, preview: { steps: [] } };
    if (operation === 'analysis') {
      const analysis = await runs.json(['bench', item.root, '--inspect-requests', '--operation', 'analysis']);
      return { ...result, preview: analysis.preview };
    }
    const preview = await prepareRequestPreview(recorded, () => {
      if (operation === 'fix') {
        const report = finding != null ? readJson(path.join(options.dir, 'report.json'), null) : null;
        return report?.fixes?.list?.length ? previewFix(report, { finding, fingerprint })
          : { steps: [], note: 'Open a finding to preview its edit request.' };
      }
      if (operation === 'intents') return historyVersion && intentIds?.length ? previewIntentQuestions({
        snapshot: readSnapshot({ ...options, versionId: historyVersion }), intents: selectedIntents(item, intentIds),
        existingQuestions: saved.questions
      }) : { steps: [], note: 'Choose intents to preview their requests.' };
      return pairs?.length ? previewPairs(options, saved, pairs)
        : { steps: [], note: 'Choose benchmark checks to preview their requests.' };
    });
    return { ...result, preview };
  }

  // ---------- the API ----------

  const workspaceTicket = (purpose, key, parent) => dashboardProof(token, JSON.stringify([purpose, key, parent]));
  function workspaceScope(params, purpose, projectKey) {
    const key = params.get('project'), parent = workspaceOrigin(params.get('parent'));
    if (!key || !parent || (projectKey && projectKey !== key) ||
      params.get('ticket') !== workspaceTicket(purpose, key, parent)) throw new HttpError(403, 'Open this project from gcontext.');
    return { key, parent };
  }
  const api = {
    'GET /activity': () => ({ activities: Object.fromEntries(latest) }),
    'GET /projects/:key': async item => {
      const tools = await analysisTools(item);
      return { ...withRun(item), autoAnalysis: tools ? tools.autoOf(item.key) : null };
    },
    'GET /projects/:key/evidence': item => projectEvidence(evidenceOptions(item)),
    'POST /projects/:key/session-reads': (item, { id }) => {
      const session = projectSessionReads(evidenceOptions(item).report, id);
      if (!session) throw new HttpError(404, 'The report has no reads for this session.');
      return session;
    },
    'POST /projects/:key/session-link': async (item, { id, readId }) => {
      try { return await projectSessionLink({ ...evidenceOptions(item), id, readId }); }
      catch (error) { throw new HttpError(400, error.message); }
    },
    'POST /projects/:key/inspect-requests': inspectRequests,
    'GET /projects/:key/map-versions': item => versionState(item),
    'GET /projects/:key/working-version': async item => ({ working: await mapWorker('working-version', storage(item)) }),
    'POST /projects/:key/version-score': async (item, { versionId, revision }) => ({
      score: await mapWorker('version-score', { ...storage(item), versionId, revision })
    }),
    'POST /projects/:key/map-versions': async (item, body) =>
      versionState(item, await localMapJob(item, 'capture', { ...storage(item), name: body.name, matchWorking: body.matchWorking === true })),
    'PUT /projects/:key/map-versions': async (item, body) =>
      versionState(item, await localMapJob(item, 'update', { ...storage(item), versionId: body.versionId })),
    'POST /projects/:key/map-investigate': (item, body) =>
      localMapJob(item, 'investigate', { ...storage(item), versionId: body.versionId, includeProposals: body.includeProposals === true }),
    'POST /projects/:key/map-child': async (item, body) => {
      const { versionId, revision, name, proposalIds } = body;
      return versionState(item, await localMapJob(item, 'child', { ...storage(item), versionId, revision, name, proposalIds }));
    },
    'POST /projects/:key/map-refactor/start': (item, body) => {
      const { versionId, revision, acceptRevision } = body;
      return localMapJob(item, 'refactor-start', { ...storage(item), versionId, revision, acceptRevision });
    },
    'POST /projects/:key/map-refactor/evidence': (item, body) => {
      const state = versionState(item);
      if (!state.versions.some(v => v.id === body.versionId)) throw new HttpError(400, 'Choose a saved version.');
      // The size of each entry file of the version, so the refactor can keep them from growing.
      const snapshot = bad(() => readSnapshot({ ...storage(item), versionId: body.versionId }));
      const sizes = new Map(snapshot.files.map(f => [f.path, f.text.length]));
      const entries = (snapshot.entries ?? []).filter(p => sizes.has(p)).map(p => ({ path: p, chars: sizes.get(p) }));
      return { evidence: refactorEvidence(state, body.versionId, entries) };
    },
    'POST /projects/:key/map-refactor/review': (item, body) =>
      localMapJob(item, 'refactor-review', { ...storage(item), refactorId: body.refactorId }),
    'POST /projects/:key/map-refactor/save': async (item, body) => {
      const { refactorId, workingRevision, name } = body;
      return versionState(item, await localMapJob(item, 'refactor-save', { ...storage(item), refactorId, workingRevision, name }));
    },
    'POST /projects/:key/map-refactor/cancel': async (item, body) =>
      versionState(item, await localMapJob(item, 'refactor-cancel', { ...storage(item), refactorId: body.refactorId })),
    'POST /projects/:key/map-questions': (item, body) => {
      free(item.key);
      return versionState(item, bad(() => addQuestion({ ...storage(item), question: body.question, expected: body.expected,
        expectedFile: body.expectedFile, ...referenceFields(body), ...chosenIntent(item, body.intentId) })));
    },
    // The trials of the question generator (docs/questions/run.md), saved in the data folder of the project.
    'GET /projects/:key/map-question-trials': item => ({ trials: questionTrials(item).map(({ file, ...trial }) => trial) }),
    'POST /projects/:key/map-questions/import': (item, body) => {
      free(item.key);
      const trial = questionTrials(item).find(t => t.id === body.trial);
      if (!trial) throw new HttpError(400, 'Choose a saved question trial.');
      const saved = bad(() => importQuestions({ ...storage(item), questions: JSON.parse(readFileSync(trial.file, 'utf8')).questions }));
      return { ...versionState(item, saved), imported: saved.imported };
    },
    'PUT /projects/:key/map-questions': (item, body) => {
      free(item.key);
      const options = storage(item);
      const { questionId, question, expected, expectedFile, intentId } = body;
      let intent = {};
      if (intentId !== undefined) {
        const old = mapState(options).questions.find(q => q.id === questionId);
        if (intentId !== old?.intentId) intent = chosenIntent(item, intentId);
      }
      return versionState(item, bad(() => updateQuestion({ ...options, questionId, question, expected, expectedFile, ...referenceFields(body), ...intent })));
    },
    'DELETE /projects/:key/map-questions': (item, body) => {
      free(item.key);
      return versionState(item, bad(() => removeQuestion({ ...storage(item), questionId: body.questionId })));
    },
    'POST /projects/:key/map-questions/project-generation/estimate': async (item, body) => {
      const versionId = generationId(body.versionId, 'a saved version');
      const estimate = await bench(item, '--generate-estimate', '--version=' + versionId);
      return { available: estimate.available, reason: estimate.reason, versionId: estimate.versionId,
        revision: estimate.revision, reportKey: estimate.reportKey, batch: draftView(estimate.batch),
        recentBatchId: estimate.recentBatchId };
    },
    'POST /projects/:key/map-questions/project-generation/batch': async (item, body) => {
      const batchId = generationId(body.batchId, 'a draft');
      try {
        const { batch } = await bench(item, '--generated', '--batch=' + batchId);
        return { batch: draftView(batch) };
      } catch (error) {
        throw new HttpError(400, error.message);
      }
    },
    'POST /projects/:key/map-questions/project-generation/start': async (item, body) => {
      if (body.confirmed !== true) throw new HttpError(400, 'Confirm question generation before starting.');
      const versionId = generationId(body.versionId, 'a saved version');
      const revision = generationId(body.revision, 'the saved version revision');
      const reportKey = generationId(body.reportKey, 'the current report');
      const job = begin(item, 'project-generate', { versionId, versionName: versionNames.get(item.key)?.get(versionId) ?? null });
      const operation = runs.json(['bench', item.root, '--generate', '--version=' + versionId,
        '--revision=' + revision, '--report-key=' + reportKey, '--yes'], { onModel: active => modelActivity(job, active) });
      workers.add(operation);
      try {
        change(job, { stage: 'processing' });
        const { batch } = await operation;
        finish(job, 'done');
        return { batch: draftView(batch) };
      } catch (error) {
        finish(job, 'failed', error.message);
        throw new HttpError(409, error.message);
      } finally {
        workers.delete(operation);
      }
    },
    'POST /projects/:key/map-questions/project-generation/save': async (item, body) => {
      const batchId = generationId(body.batchId, 'a draft');
      const versionId = generationId(body.versionId, 'a saved version');
      const revision = generationId(body.revision, 'the saved version revision');
      const reportKey = generationId(body.reportKey, 'the current report');
      if (!Array.isArray(body.candidateIds) || !body.candidateIds.length || body.candidateIds.length > 1000)
        throw new HttpError(400, 'Choose at least one question from the draft.');
      const candidates = body.candidateIds.map(id => '--candidate=' + generationId(id, 'a question from the draft'));
      const job = begin(item, 'project-generate-save', { versionId });
      const operation = bench(item, '--save-generated', '--batch=' + batchId, '--version=' + versionId,
        '--revision=' + revision, '--report-key=' + reportKey, ...candidates);
      workers.add(operation);
      try {
        const { batch, imported } = await operation;
        const state = versionState(item);
        finish(job, 'done');
        return { ...state, activity: job, batch: draftView(batch), imported };
      } catch (error) {
        finish(job, 'failed', error.message);
        throw new HttpError(409, error.message);
      } finally {
        workers.delete(operation);
      }
    },
    'POST /projects/:key/map-questions/generate': async (item, body) => {
      free(item.key);
      const { versionId, intentIds } = body;
      const intents = selectedIntents(item, intentIds);
      const options = storage(item);
      const snapshot = bad(() => readSnapshot({ ...options, versionId }));
      const savedMaps = mapState(options);
      const existingQuestions = savedMaps.questions;
      const controller = new AbortController();
      const job = begin(item, 'generate', { versionId, versionName: savedMaps.versions.find(v => v.id === versionId)?.name,
        model: item.settings.intentsModel, canStop: true, total: intents.length, unit: 'intents' });
      benchmarks.set(item.key, { controller, job, pair: { kind: 'generate', versionId } });
      let saved;
      try {
        const questions = await traceRun({ ...options, versionId, revision: snapshot.revision, operation: 'intents' }, () => generateBenchmarkQuestions({
          snapshot, intents, existingQuestions, model: item.settings.intentsModel, signal: controller.signal,
          onProgress: done => change(job, { done }), onModel: active => modelActivity(job, active)
        }));
        controller.signal.throwIfAborted();
        change(job, { stage: 'saving' });
        saved = bad(() => addQuestions({ ...options, questions, versionId, revision: snapshot.revision }));
        finish(job, 'done');
      } catch (error) {
        finish(job, controller.signal.aborted ? 'stopped' : 'failed', controller.signal.aborted ? null : error.message);
        if (controller.signal.aborted) throw new HttpError(409, 'Question generation stopped.');
        throw error;
      } finally {
        benchmarks.delete(item.key);
      }
      return versionState(item, saved);
    },
    'POST /projects/:key/map-benchmark': async (item, body) => {
      const { versionId, questionId } = body;
      const state = versionState(item);
      const question = state.questions.find(q => q.id === questionId);
      const version = state.versions.find(v => v.id === versionId);
      if (!question || !version) throw new HttpError(400, 'Choose a saved version and a question.');
      const previous = state.results.find(r => r.versionId === versionId && r.questionId === questionId && r.revision === version.revision);
      if (previous && previous.status !== 'error' && body.rerun !== true) return previous;
      free(item.key);
      const snapshot = bad(() => readSnapshot({ ...storage(item), versionId }));
      const controller = new AbortController();
      const pair = { versionId, questionId };
      const job = begin(item, 'benchmark', { ...pair, question: question.question, versionName: version.name,
        model: 'sonnet', unit: 'calls', canStop: true });
      benchmarks.set(item.key, { controller, pair, job });
      try {
        const run = question.grading === 'find' ? runFind : runBenchmark;
        const measured = await traceRun({ ...storage(item), versionId, revision: snapshot.revision, operation: 'benchmark' },
          () => run({ snapshot, question, model: 'sonnet', signal: controller.signal, onModel: active => modelActivity(job, active) }));
        const result = { ...measured, ...pair, measuredAt: new Date().toISOString() };
        // A failed retry should leave the last completed measurement available.
        if (result.status !== 'error' || !previous || previous.status === 'error') {
          change(job, { stage: 'saving' });
          bad(() => recordResult({ ...storage(item), result, revision: snapshot.revision, questionRevision: question.revision }));
        }
        if (measured.resolvedModel) job.model = measured.resolvedModel;
        finish(job, controller.signal.aborted ? 'stopped' : measured.status === 'error' ? 'failed' : 'done', controller.signal.aborted ? null : measured.error ?? null);
        return result;
      } catch (error) {
        finish(job, controller.signal.aborted ? 'stopped' : 'failed', controller.signal.aborted ? null : error.message);
        throw error;
      } finally {
        benchmarks.delete(item.key);
      }
    },
    // Grade a saved find result again with the grading code of today (the judge, for a rewritten reference).
    // No new agent session: the finding and the path of the agent stay.
    'POST /projects/:key/map-regrade': async (item, body) => {
      const { versionId, questionId } = body;
      const state = versionState(item);
      const question = state.questions.find(q => q.id === questionId);
      const previous = state.results.find(r => r.versionId === versionId && r.questionId === questionId);
      if (!question || question.grading !== 'find' || previous?.method !== FIND_METHOD || !previous.finding)
        throw new HttpError(400, 'Choose a saved find result.');
      free(item.key);
      const snapshot = bad(() => readSnapshot({ ...storage(item), versionId }));
      const job = begin(item, 'regrade', { versionId, questionId, question: question.question, model: 'sonnet', unit: 'calls', canStop: false });
      try {
        const result = await traceRun({ ...storage(item), versionId, revision: snapshot.revision, operation: 'benchmark' },
          () => regradeFind({ question, result: previous, snapshot, onModel: active => modelActivity(job, active) }));
        bad(() => recordResult({ ...storage(item), result, revision: snapshot.revision, questionRevision: question.revision }));
        finish(job, 'done', null);
        return result;
      } catch (error) {
        finish(job, 'failed', error.message);
        throw error;
      }
    },
    'GET /projects': () => ({ home, projects: listProjects({ dataRoot, claudeSettingsHome }).map(withRun) }),
    'GET /suggestions': () => ({ suggestions: listSuggestions({ claudeSettingsHome, dataRoot,
      added: listProjects({ dataRoot, claudeSettingsHome }).map(item => item.root) }) }),
    'POST /pick': async () => {
      if (picking) throw new HttpError(409, 'The folder dialog is open already.');
      picking = true;
      try { return { path: await pick() }; } finally { picking = false; }
    },
    'POST /projects/register': (_, body) => {
      const { root, claudeSettingsHome: requestedHome, parent } = body;
      if (parent !== undefined && !workspaceOrigin(parent)) throw new HttpError(400, 'Choose a local workspace origin.');
      const why = refuse({ root, dataRoot });
      if (why) throw new HttpError(400, why);
      if (path.basename(root).startsWith('.') || /[\\\0]/.test(path.basename(root)) || path.resolve(root) !== root) {
        throw new HttpError(400, 'Choose the absolute folder of one project.');
      }
      const realWhy = refuse({ root: realpathSync(root), dataRoot: realpathSync(dataRoot) });
      if (realWhy) throw new HttpError(400, realWhy);
      if (requestedHome != null && (typeof requestedHome !== 'string' || !path.isAbsolute(requestedHome) || requestedHome.includes('\0'))) {
        throw new HttpError(400, 'The Claude settings folder must be an absolute path.');
      }
      const key = projectKey(root), file = path.join(dataRoot, key, 'settings.json');
      if (!existsSync(file)) {
        newProject({ dataRoot, root, customHome: requestedHome ?? customHome });
        notify();
      } else if (readJson(file, null)?.root !== root) {
        throw new HttpError(409, 'This project folder conflicts with saved settings.');
      }
      return { key, ...(parent && { ticket: workspaceTicket('page', key, parent) }) };
    },
    'POST /projects': async (_, body) => {
      const root = typeof body.root === 'string' && path.isAbsolute(body.root) ? path.resolve(body.root) : body.root;
      const why = refuse({ root, dataRoot });
      if (why) throw new HttpError(400, why);
      if (existsSync(path.join(dataRoot, projectKey(root), 'settings.json'))) throw new HttpError(409, 'This project is in the list already.');
      const key = newProject({ dataRoot, root, customHome });
      await startReport({ key, root });
      return { key };
    },
    'GET /projects/:key/estimate': async item => runs.json([item.root, '--estimate']),
    'POST /projects/:key/run': async (item, body) => ({
      run: await startReport(item, { calls: body.calls === true, total: Number.isInteger(body.total) ? body.total : 0 })
    }),
    'POST /projects/:key/stop': async (item, body) => {
      const job = latest.get(item.key);
      if (body.activityId != null && body.activityId !== job?.id) throw new HttpError(409, 'This activity has changed. Refresh its status.');
      if (job && background.get(item.key) === job) {
        const tools = await companion();
        if (!tools) throw new HttpError(409, 'The gcontext session hook is unavailable.');
        const mark = tools.healthMark(dataRoot, item.key);
        await tools.startOnce(mark, () => {
          const current = backgroundAt(tools, mark, item.root);
          if (current?.id !== job.id) throw new HttpError(409, 'This activity has changed. Refresh its status.');
          try { process.kill(-current.pid, 'SIGTERM'); }
          catch (error) { if (error.code !== 'ESRCH') throw error; }
          change(job, { status: 'stopping', canStop: false });
        });
        return {};
      }
      const active = benchmarks.get(item.key);
      if (active) {
        change(active.job, { status: 'stopping', canStop: false });
        active.controller.abort();
        return {};
      }
      if (job?.status === 'running' && !job.canStop) throw new HttpError(409, 'This local map operation is finishing.');
      if (!runs.stop(item.key)) throw new HttpError(409, 'This project has no run.');
      return {};
    },
    'PUT /projects/:key/automatic-analysis': async (item, body) => {
      if (typeof body.on !== 'boolean') throw new HttpError(400, 'Choose whether to analyze sessions automatically.');
      const tools = await analysisTools(item);
      if (!tools) throw new HttpError(409, 'The gcontext session hook is unavailable.');
      await tools.setAuto(item.key, { on: body.on });
      return tools.autoOf(item.key);
    },
    'PUT /projects/:key/settings': (item, body) => {
      free(item.key);
      bad(() => saveSettings({ dataRoot, key: item.key, changes: body }));
      return {};
    },
    'POST /projects/:key/fix': (item, body) => {
      free(item.key);
      if (item.git !== 'ok') throw new HttpError(400, GIT_REASONS[item.git]);
      if (item.fix) throw new HttpError(409, 'Review or discard the current draft first.');
      if (!item.summary?.fixes) throw new HttpError(400, 'The report has no fixes.');
      const args = ['fix', item.root, '--headless'];
      if (body.finding !== undefined) {
        const model = readJson(path.join(dataRoot, item.key, 'report.json'), null);
        if (!model?.fixes) throw new HttpError(400, 'Run the report again to choose a finding.');
        bad(() => selectFindings(model, body.finding, body.fingerprint));
        args.push('--finding', body.finding);
        if (body.fingerprint) args.push('--fingerprint', body.fingerprint);
      }
      return { run: runs.start(item.key, 'fix', args) };
    },
    'GET /projects/:key/fix': item => {
      const fix = readyFix(path.join(dataRoot, item.key));
      if (!fix) throw new HttpError(404, 'There is no fix to review.');
      const { baseline, ...review } = fix;
      return review;
    },
    'POST /projects/:key/fix/apply': (item, body) => {
      free(item.key);
      const files = Array.isArray(body.files) ? body.files.filter(file => typeof file === 'string') : [];
      if (body.id && body.id !== readyFix(path.join(dataRoot, item.key))?.id) throw new HttpError(409, 'The draft changed. Open the latest review.');
      const conflicts = bad(() => fixConflicts({ root: item.root, outDir: path.join(dataRoot, item.key), files }));
      if (conflicts.length) throw new HttpError(409, 'Some files changed after the fix.', { conflicts });
      return { run: runs.start(item.key, 'apply', ['fix', item.root, '--apply', ...files.flatMap(file => [`--file=${file}`])]) };
    },
    'POST /projects/:key/fix/discard': (item, body) => {
      if (body.id && body.id !== readyFix(path.join(dataRoot, item.key))?.id) throw new HttpError(409, 'The draft changed. Open the latest review.');
      free(item.key);
      discardFix(path.join(dataRoot, item.key));
      return {};
    }
  };

  async function handleApi(request, response, pathname) {

    const parts = pathname.slice('/api'.length).split('/');
    const key = parts[1] === 'projects' && parts[2] && pathname !== '/api/projects/register' ? decodeURIComponent(parts[2]) : null;
    const supplied = request.headers['x-context-health-token'];
    let scope;
    if (supplied !== token) {
      const parent = workspaceOrigin(request.headers['x-context-health-parent']);
      scope = request.headers['x-context-health-project'];
      if (typeof scope !== 'string' || !parent || supplied !== workspaceTicket('api', scope, parent) ||
        (key !== scope && pathname !== '/api/activity')) throw new HttpError(403, 'Open the page again.');
    }
    if (key && parts[3] === 'agent-trace') {
      // The read API of agent-trace for the recorded runs of this project, behind the same token as the other routes.
      const item = project(key);
      const handler = traceHandler({ store: traceStore(storage(item).dir), basePath: '/api/' + parts.slice(1, 4).join('/') });
      if (handler(request, response)) return;
      throw new HttpError(404, 'Not found.');
    }
    if (key) parts[2] = ':key';
    const route = api[`${request.method} ${parts.join('/')}`];
    if (!route) throw new HttpError(404, 'Not found.');
    const item = key ? project(key) : null;
    const answer = scope && pathname === '/api/activity' && request.method === 'GET'
      ? { activities: latest.has(scope) ? { [scope]: latest.get(scope) } : {} }
      : await route(item, request.method === 'GET' ? {} : await readBody(request));
    response.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    response.end(JSON.stringify(answer));
  }

  // ---------- the pages ----------

  const reply = (response, type, text, headers = {}, status = 200) => {
    response.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...headers });
    response.end(text);
  };

  // A saved report keeps the styles of the day it was written, with a look number in a meta (LOOK in render.mjs).
  // A report with an older or no number gets the current styles and fonts. When it has the markup of the current
  // renderer (EXPLORER_MARKER), its own style blocks in the head are removed, so no old rule survives. An older
  // markup keeps its styles and gets the current ones after them. A report of the same or a newer look stays as it is.
  function currentLook(html) {
    if (Number(html.match(LOOK_META)?.[1] ?? 0) >= LOOK) return html;
    const end = html.indexOf('</head>');
    if (end === -1) return html;
    const head = html.includes(EXPLORER_MARKER) ? html.slice(0, end).replace(/<style\b[^>]*>[\s\S]*?<\/style>/g, '') : html.slice(0, end);
    return head + '<style id="current-look">' + fontFaces() + readFileSync(new URL('../page/page.css', import.meta.url), 'utf8') +
      '</style>\n' + html.slice(end);
  }
  function reportPage(response, html, view, embed, parent, scoped) {
    const explorer = view === 'explorer' && html.includes('<div class="grid">') ? EXPLORER : '';
    let page = currentLook(html).replace('</head>', () => (embed ? EMBED + explorer : '') + '\n</head>');
    if (parent && scoped) {
      if (page.includes(EXPLORER_MARKER)) {
        const script = readFileSync(new URL('../page/page.js', import.meta.url), 'utf8');
        page = page.replace(/(<script type="application\/json" id="page-data">[^]*?<\/script>\s*<script>)[^]*?(<\/script>)/,
          (_, opening, closing) => opening + '\n' + script + closing);
      } else {
        page = page.replace(/(<body\b[^>]*>)/i, '$1<p role="status">This report has no map that can open the requested scope.</p>');
      }
    }
    return reply(response, 'text/html', page, {
      'content-security-policy': `sandbox allow-scripts; frame-ancestors 'self'${parent ? ' ' + parent : ''}`,
      'referrer-policy': 'no-referrer'
    });
  }

  async function handle(request, response) {
    const host = request.headers.host || '';
    if (!hosts.has(host)) throw new HttpError(403, 'Wrong host.');
    const { pathname, searchParams } = new URL(request.url, `http://${host}`);
    if (request.method === 'GET' && pathname === '/api/dashboard-identity') {
      const challenge = searchParams.get('challenge');
      if (!/^[a-f0-9]{48}$/.test(challenge ?? '')) throw new HttpError(400, 'Invalid dashboard challenge.');
      return reply(response, 'text/plain', dashboardProof(token, challenge));
    }
    if (pathname === '/api/events') {
      // EventSource cannot send the token. The events only say that a run changed, and another site cannot read them.
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
      response.write(': ready\n\n');
      listeners.add(response);
      request.on('close', () => listeners.delete(response));
      return;
    }
    if (pathname.startsWith('/api/')) return handleApi(request, response, pathname);
    if (request.method !== 'GET') throw new HttpError(404, 'Not found.');
    if (pathname === '/workspace') {
      const { key, parent } = workspaceScope(searchParams, 'page');
      project(key);
      const page = readFileSync(new URL('index.html', PAGE), 'utf8').replace('{{token}}', workspaceTicket('api', key, parent))
        .replace('</head>', () => '<meta name="workspace-report" content="' + workspaceTicket('report', key, parent) + '"></head>');
      return reply(response, 'text/html', page, {
        'content-security-policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src data:; frame-ancestors ${parent}`,
        'referrer-policy': 'no-referrer'
      });
    }
    if (pathname === '/') {
      const page = readFileSync(new URL('index.html', PAGE), 'utf8').replace('{{token}}', token);
      return reply(response, 'text/html', page, { 'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src data:; frame-ancestors 'none'" });
    }
    if (pathname === '/fonts.css') {
      // About 70 KB of fonts. The browser keeps them and asks again with the tag: the answer is an empty 304
      // until the font files change.
      const tag = '"' + createHash('sha256').update(fontFaces()).digest('hex').slice(0, 32) + '"';
      const headers = { 'cache-control': 'no-cache', etag: tag };
      if (request.headers['if-none-match'] === tag) {
        response.writeHead(304, headers);
        return response.end();
      }
      return reply(response, 'text/css', fontFaces(), headers);
    }
    if (pathname === '/agent-trace-viewer.js') return reply(response, 'text/javascript', readFileSync(TRACE_VIEWER, 'utf8'));
    if (ASSETS[pathname]) return reply(response, ASSETS[pathname], readFileSync(new URL(pathname.slice(1), PAGE), 'utf8'));
    const versionReport = pathname.match(/^\/p\/([^/]+)\/maps\/([^/]+)\/report\.html$/);
    if (versionReport) {
      const key = decodeURIComponent(versionReport[1]);
      const parent = searchParams.has('ticket') ? workspaceScope(searchParams, 'report', key).parent : null;
      try {
        const item = project(key);
        const html = await savedReport(item, decodeURIComponent(versionReport[2]), searchParams.get('revision'));
        const view = searchParams.get('view');
        return reportPage(response, html, view, view === 'explorer' || view === 'full', parent, searchParams.has('file') || searchParams.has('session'));
      } catch (error) {
        const status = error.status || 500;
        const title = status === 404 ? 'Saved version unavailable' : status === 409 ? 'This version has changed' : 'Could not load the saved report';
        const detail = String(error.message).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
        return reply(response, 'text/html', '<!doctype html><html lang="en"><meta charset="utf-8"><title>' + title +
          '</title><main><h2>' + title + '</h2><p>' + detail + '</p></main></html>', {
          'content-security-policy': `default-src 'none'; sandbox; frame-ancestors 'self'${parent ? ' ' + parent : ''}`,
          'referrer-policy': 'no-referrer'
        }, status);
      }
    }
    const saved = pathname.match(/^\/p\/([^/]+)\/maps\/([^/]+)$/);
    if (saved) {
      const item = project(decodeURIComponent(saved[1]));
      const scope = searchParams.has('ticket') ? workspaceScope(searchParams, 'report', item.key) : null;
      const versionId = decodeURIComponent(saved[2]);
      const version = mapState({ dir: storage(item).dir }).versions.find(v => v.id === versionId);
      if (!version) throw new HttpError(404, 'This map version could not be found.');
      const snapshot = readSnapshot({ ...storage(item), versionId });
      return reply(response, 'text/html', savedMapPage({ item, version, snapshot, searchParams, embedded: Boolean(scope) }), {
        'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; font-src data:; form-action 'self'; " +
          (scope ? "script-src 'unsafe-inline'; frame-ancestors 'self' " + scope.parent : "frame-ancestors 'none'"),
        'referrer-policy': 'no-referrer'
      });
    }
    const match = pathname.match(/^\/p\/([^/]+)\/report\.html$/);
    if (match) {
      const key = decodeURIComponent(match[1]);
      const parent = searchParams.has('ticket') ? workspaceScope(searchParams, 'report', key).parent : null;
      const item = project(key);
      const file = path.join(dataRoot, item.key, 'report.html');
      if (!existsSync(file)) throw new HttpError(404, 'No report yet.');
      // The report holds text of sessions. In the sandbox it cannot read the token or call the API.
      const modelFile = path.join(dataRoot, item.key, 'report.json');
      const stamp = [file, ...[file, modelFile].map(name => {
        const stat = statSync(name, { bigint: true, throwIfNoEntry: false });
        return stat && [stat.ino, stat.size, stat.ctimeNs].join(':');
      })].join('|');
      let html = recentReport?.stamp === stamp ? recentReport.html : null;
      if (html == null) {
        html = readFileSync(file, 'utf8');
        if (!html.includes(EXPLORER_MARKER)) {
          const model = readJson(modelFile, null);
          if (model?.health?.v1 && model.routes?.map) {
            try {
              const all = buildFixes(model);
              const byText = new Map([...all.list, ...all.smaller].map(fix => [fix.text, fix]));
              for (const fix of [...model.fixes?.list || [], ...model.fixes?.smaller || []]) {
                const current = byText.get(fix.text);
                if (current) Object.assign(fix, { sessionIds: current.sessionIds, rule: current.rule, fingerprint: current.fingerprint });
              }
              const trend = html.match(/<p class="state trend" id="trend"[^>]*>[\s\S]*?<\/p>/)?.[0];
              html = render(model);
              if (trend) html = html.replace('<div class="grid">', () => trend + '<div class="grid">');
            } catch { /* Preserve interactive controls from reports whose data format predates this reader. The current look comes in reportPage. */ }
          }
        }
        recentReport = { stamp, html };
      }
      const view = searchParams.get('view');
      return reportPage(response, html, view, view !== 'standalone', parent, searchParams.has('file') || searchParams.has('session'));
    }
    throw new HttpError(404, 'Not found.');
  }

  const server = http.createServer((request, response) => {
    handle(request, response).catch(error => {
      const status = error instanceof HttpError ? error.status : error instanceof URIError ? 404 : 500;
      if (response.headersSent) return response.end();
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ error: error.message, ...(error.extra || {}) }));
    });
  });

  // ---------- start and stop ----------

  const first = port == null ? DEFAULT_PORT : Number(port);
  // With no --port, a used port is not an error: the next free port is taken.
  const listen = at => new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(at, '127.0.0.1', () => { server.off('error', reject); resolve(); });
  });
  for (let k = 0; ; k += 1) {
    try { await listen(first + k); break; } catch (error) {
      if (error.code !== 'EADDRINUSE' || port != null || k === 20) throw new Error(`The dashboard did not start: ${error.message}`);
    }
  }
  const { port: used } = server.address();
  hosts = new Set([`127.0.0.1:${used}`, `localhost:${used}`]);
  const checkBackground = () => syncBackground().catch(error => console.error('Could not read gcontext analysis activity:', error.message));
  const backgroundTimer = setInterval(checkBackground, 1000).unref();
  checkBackground();

  const stop = async () => {
    clearInterval(backgroundTimer);
    server.close();
    for (const response of listeners) response.end();
    for (const { controller } of benchmarks.values()) controller.abort();
    runs.stopAll();
    await Promise.allSettled(workers);
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return { port: used, token };
}
