// The bench command (src/bench.mjs) on a temporary project, with the fake claude first on PATH.
// Failure cases: read-only state writes, saves use the wrong parent or duplicate files, runs overlap or repeat
// completed work, a refused or stopped run continues, changes go unreported, or errors are not JSON.
// Generated drafts must require confirmation, survive a restart, preserve checked references and gaps,
// reject forged or stale selections as a whole, and never charge again for the same inputs.
// Drafts from the first preview must stay readable and keep their selection history after migration.
// The inspector must stay read-only and show the exact requests, without mixing projects or versions.
// The requests are the calls of the run that agent-trace recorded (src/request-inspection.mjs).
// It saves every command and its output to out/e2e-bench/transcript.json.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { projectKey } from '../src/data-folder.mjs';
import { METHOD } from '../src/score-v1.mjs';

const repo = path.resolve(import.meta.dirname, '..');

// The calls of a recorded run, in order. macOS shows the temp folder as /var and as /private/var.
const callsOf = run => run.items.filter(item => item.kind === 'call');
const real = folder => folder.replace(/^\/private\//, '/');
function compareRequests(steps, calls) {
  assert.equal(steps.length, calls.length);
  for (const [index, call] of calls.entries()) {
    const step = steps[index];
    assert.equal(step.sent.input, call.stdin);
    assert.equal(step.sent.system, call.argv[call.argv.indexOf('--system-prompt') + 1]);
    assert.equal(real(step.sent.cwd), real(call.cwd));
    assert.equal(step.status, 'done');
    assert.ok(Date.parse(step.timing.startedAt));
  }
}

test('bench: state, save a version, add questions, estimate and run only what has no result', { timeout: 60000 }, async () => {
  const work = mkdtempSync(path.join(os.tmpdir(), 'context-health-bench-'));
  const root = path.join(work, 'handbook');
  const bin = path.join(work, 'bin');
  const log = path.join(work, 'calls.jsonl');
  const control = path.join(work, 'control.json');
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  mkdirSync(bin);
  symlinkSync(path.join(repo, 'test/fake-claude.mjs'), path.join(bin, 'claude'));
  writeFileSync(path.join(root, 'docs/publishing.md'), 'Publish from the stable branch.');
  writeFileSync(path.join(root, 'CLAUDE.md'), 'Read the project guides in docs/publishing.md.');
  const env = { ...process.env, CONTEXT_HEALTH_HOME: path.join(work, 'data'), PATH: bin + path.delimiter + process.env.PATH,
    CONTEXT_HEALTH_FAKE_LOG: log, CONTEXT_HEALTH_FAKE_CONTROL: control, CONTEXT_HEALTH_CLAUDE_BIN: path.join(bin, 'claude') };
  const transcript = [];
  const bench = (...args) => {
    const out = spawnSync(process.execPath, ['bin/context-health.mjs', 'bench', root, ...args], { cwd: repo, env, encoding: 'utf8' });
    const lines = out.stdout.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
    transcript.push({ args, code: out.status, lines });
    assert.equal(out.stderr, '', out.stderr);
    return { code: out.status, lines, json: lines[0] };
  };
  const calls = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).length : 0);

  // No store yet: empty, and nothing written.
  const empty = bench('--state');
  assert.equal(empty.code, 0);
  const { generation, ...emptyState } = empty.json;
  assert.deepEqual(emptyState, { versions: [], current: null, working: null, questions: [] });
  assert.equal(generation.reportAvailable, false);
  assert.ok(!existsSync(path.join(work, 'data')), '--state must not write');
  const setupPreview = bench('--inspect-requests', '--operation', 'generate');
  assert.equal(setupPreview.code, 0);
  assert.equal(setupPreview.json.preview.steps[0].input, null);
  // agent-trace makes an empty traces folder when it lists the runs (fileStore.listRuns). Nothing else is written.
  const projectData = path.join(work, 'data', projectKey(root));
  assert.deepEqual(readdirSync(path.join(work, 'data')), [projectKey(root)], 'preview must not capture a version');
  assert.deepEqual(readdirSync(projectData), ['traces']);
  assert.deepEqual(readdirSync(path.join(projectData, 'traces', 'runs')), []);

  const original = bench('--save-version', 'Original').json.version;
  assert.equal(original.name, 'Original');
  assert.equal(original.parentId, null);
  assert.equal(original.fileCount, 2);

  const found = bench('--add-question', '--question', 'Which branch do we publish from?', '--expected', 'stable branch').json.question;
  const missed = bench('--add-question', '--question', 'Which branch do previews use?', '--expected', 'preview branch').json.question;
  assert.deepEqual(found.results[original.id], { verdict: 'not-run', answer: null, citedFile: null, seconds: null });
  assert.equal(missed.expected, 'preview branch');

  const inspect = ['--inspect-requests', '--operation', 'benchmark', '--version', original.id];
  const benchPreview = bench(...inspect).json;
  assert.equal(JSON.parse(benchPreview.preview.steps[1].input).question, missed.question);
  assert.equal(benchPreview.preview.steps[2].input, null);
  assert.equal(JSON.parse(benchPreview.preview.steps[0].input).question, found.question);
  assert.deepEqual(benchPreview.runs, []);
  assert.deepEqual(bench('--estimate', '--version', original.id).json, { questions: 2, calls: 2, model: 'sonnet' });

  // A paid run needs --yes.
  const refused = bench('--run', '--version', original.id);
  assert.equal(refused.code, 1);
  assert.match(refused.json.error, /Add --yes/);
  assert.equal(calls(), 0, 'a refused run makes no call');

  const ran = bench('--run', '--version', original.id, '--yes');
  assert.equal(ran.code, 0);
  assert.equal(ran.lines[0].started.questions, 2);
  assert.equal(ran.lines[0].started.pid > 0, true);
  const progress = ran.lines.filter(line => line.question);
  assert.deepEqual(progress.map(line => [line.question, line.verdict]), [[found.id, 'found'], [missed.id, 'missed']]);
  assert.equal(progress[0].citedFile, 'docs/publishing.md');
  assert.deepEqual(ran.lines.at(-1).done, { versionId: original.id, ran: 2, found: 1, missed: 1, waiting: 0, failed: 0, stopped: false });
  assert.ok(!existsSync(ran.lines[0].started.pidFile), 'the process id file goes at the end of the run');
  const paid = calls();
  assert.ok(paid >= 2);
  const inspection = bench(...inspect).json;
  assert.equal(inspection.runs[0].revision, original.revision);
  const recordedRun = bench(...inspect, '--run-id', inspection.runs[0].id).json.recorded;
  compareRequests(callsOf(recordedRun), readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)));
  assert.equal(benchPreview.preview.steps[0].input, callsOf(recordedRun)[0].sent.input);
  assert.equal(benchPreview.preview.steps[0].prompt, callsOf(recordedRun)[0].sent.system);
  assert.deepEqual([recordedRun.meta.operation, recordedRun.meta.versionId], ['benchmark', original.id]);
  assert.equal(calls(), paid, 'inspection must make no model calls');
  const anotherProject = path.join(work, 'another-project');
  mkdirSync(anotherProject);
  const outside = spawnSync(process.execPath, ['bin/context-health.mjs', 'bench', anotherProject, ...inspect, '--run-id', recordedRun.id],
    { cwd: repo, env, encoding: 'utf8' });
  assert.equal(outside.status, 1);
  assert.match(JSON.parse(outside.stdout).error, /No recorded requests match this project/);

  // A second run has nothing left to run.
  assert.deepEqual(bench('--estimate', '--version', original.id).json, { questions: 0, calls: 0, model: 'sonnet' });
  const again = bench('--run', '--version', original.id, '--yes');
  assert.equal(again.lines.filter(line => line.question).length, 0);
  assert.equal(again.lines.at(-1).done.ran, 0);
  assert.equal(calls(), paid, 'a second run makes no call');

  const store = path.dirname(ran.lines[0].started.pidFile);
  const db = path.join(store, 'versions.sqlite');
  const beforeRead = { bytes: readFileSync(db), mtime: statSync(db).mtimeMs, names: readdirSync(store) };
  let state = bench('--state').json;
  assert.deepEqual({ bytes: readFileSync(db), mtime: statSync(db).mtimeMs, names: readdirSync(store) }, beforeRead);
  assert.equal(calls(), paid, 'state makes no model calls');
  assert.equal(state.current.filesChanged, false);
  assert.deepEqual(state.versions[0].results, { total: 2, answered: 2, found: 1, missed: 1, waiting: 0, notRun: 0 });
  assert.equal(state.questions[0].results[original.id].answer, 'Publish from the stable branch.');
  assert.equal(typeof state.questions[0].results[original.id].seconds, 'number');

  // Nothing changed: no new version.
  const same = bench('--save-version', 'Same files');
  assert.equal(same.code, 1);
  assert.match(same.json.error, /same as in the version "Original"/);

  // An edit of a context file shows, and a new version is a child of the newest one.
  writeFileSync(path.join(root, 'CLAUDE.md'), 'For releases, read [Publishing](docs/publishing.md).');
  state = bench('--state').json;
  assert.equal(state.current.versionId, original.id);
  assert.equal(state.current.filesChanged, true);
  assert.deepEqual(state.current.changed, { added: [], edited: ['CLAUDE.md'], removed: [] });
  const linked = bench('--save-version', 'Linked guides').json.version;
  assert.equal(linked.parentId, original.id);
  assert.equal(bench('--inspect-requests', '--operation', 'benchmark', '--version', linked.id, '--run-id', recordedRun.id).code, 1);
  assert.equal(linked.parentName, 'Original');
  assert.deepEqual(linked.results, { total: 2, answered: 0, found: 0, missed: 0, waiting: 0, notRun: 2 });
  state = bench('--state').json;
  assert.equal(state.current.name, 'Linked guides');
  assert.equal(state.current.filesChanged, false);
  assert.deepEqual(state.working, state.current);
  assert.equal(state.questions[1].results[linked.id].verdict, 'not-run');
  assert.equal(state.questions[1].results[original.id].verdict, 'missed');
  assert.deepEqual(bench('--estimate', '--version', linked.id).json, { questions: 2, calls: 2, model: 'sonnet' });

  // The newest version wins when it is equally close. An older exact match then wins and blocks a duplicate.
  writeFileSync(path.join(root, 'CLAUDE.md'), 'Publishing rules are in [the guide](docs/publishing.md).');
  assert.equal(bench('--state').json.working.versionId, linked.id);
  writeFileSync(path.join(root, 'CLAUDE.md'), 'Read the project guides in docs/publishing.md.');
  state = bench('--state').json;
  assert.equal(state.current.versionId, linked.id);
  assert.equal(state.current.filesChanged, true);
  assert.equal(state.working.versionId, original.id);
  assert.equal(state.working.filesChanged, false);
  assert.match(bench('--save-version', 'Duplicate older files').json.error, /same as in the version "Original"/);
  writeFileSync(path.join(root, 'docs/publishing.md'), 'Publish from the stable branch. Document releases.');
  const release = bench('--save-version', 'Release notes').json.version;
  assert.equal(release.parentId, original.id);

  // An active run owns the project across versions. Stop it mid-question and make sure it remains pending.
  writeFileSync(control, JSON.stringify({ pauseBenchmark: true }));
  const args = ['--run', '--version', release.id, '--yes'];
  const child = spawn(process.execPath, ['bin/context-health.mjs', 'bench', root, ...args], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] });
  const exited = once(child, 'close');
  let stdout = '', stderr = '';
  child.stdout.on('data', chunk => { stdout += chunk; });
  child.stderr.on('data', chunk => { stderr += chunk; });
  try {
    for (let i = 0; i < 100 && calls() === paid; i++) await delay(50);
    assert.equal(calls(), paid + 1);
    const { started } = JSON.parse(stdout.split('\n')[0]);
    assert.equal(JSON.parse(readFileSync(started.pidFile)).pid, child.pid);
    const overlapping = bench('--run', '--version', linked.id, '--yes');
    assert.equal(overlapping.code, 1);
    assert.match(overlapping.json.error, /already in progress/);
    assert.equal(calls(), paid + 1);
  } finally {
    child.kill('SIGTERM');
    await exited;
  }
  const lines = stdout.trim().split('\n').map(line => JSON.parse(line));
  transcript.push({ args, code: child.exitCode, lines });
  assert.equal(stderr, '');
  assert.equal(child.exitCode, 0);
  assert.equal(lines.at(-1).done.stopped, true);
  assert.equal(lines.at(-1).done.ran, 0);
  assert.ok(!existsSync(lines[0].started.pidFile));
  assert.deepEqual(bench('--estimate', '--version', release.id).json, { questions: 2, calls: 2, model: 'sonnet' });
  writeFileSync(control, JSON.stringify({ failBenchmark: true }));
  assert.equal(bench(...args).lines.at(-1).done.failed, 2);
  assert.equal(bench('--estimate', '--version', release.id).json.questions, 2);
  writeFileSync(control, '{}');
  assert.equal(bench(...args).lines.at(-1).done.ran, 2);

  // Errors are one JSON object and exit 1.
  for (const [args, pattern] of [
    [['--estimate', '--version', 'no-such-id'], /Choose a saved version/],
    [['--add-question', '--question', 'Which branch do we publish from?', '--expected', 'x'], /already in the project/],
    [['--state', '--run'], /Choose one action/],
    [['--state', '--nope'], /Unknown option/]
  ]) {
    const failed = bench(...args);
    assert.equal(failed.code, 1, args.join(' '));
    assert.match(failed.json.error, pattern);
  }
  const missing = spawnSync(process.execPath, ['bin/context-health.mjs', 'bench', path.join(work, 'gone'), '--state'], { cwd: repo, env, encoding: 'utf8' });
  assert.equal(missing.status, 1);
  assert.match(JSON.parse(missing.stdout).error, /There is no folder/);

  const out = path.join(repo, 'out/e2e-bench');
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'transcript.json'), JSON.stringify(transcript, null, 2) + '\n');
});

test('bench prepares checked proposals and saves only selected questions', { timeout: 60000 }, () => {
  const work = mkdtempSync(path.join(os.tmpdir(), 'context-health-generation-'));
  const root = path.join(work, 'handbook');
  const log = path.join(work, 'calls.jsonl');
  const data = path.join(work, 'data');
  const dir = path.join(data, projectKey(root));
  mkdirSync(path.join(root, 'docs'), { recursive: true });
  writeFileSync(path.join(root, 'CLAUDE.md'), 'Start at [the handbook](docs/index.md).');
  writeFileSync(path.join(root, 'docs/index.md'), 'The handbook has a publishing guide: [publishing](publishing.md). Also [support](support.md).');
  writeFileSync(path.join(root, 'docs/publishing.md'), 'Publish from the stable branch.');
  writeFileSync(path.join(root, 'docs/support.md'), 'Call the help desk.');
  const env = { ...process.env, CONTEXT_HEALTH_HOME: data, CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test/fake-claude.mjs'),
    CONTEXT_HEALTH_FAKE_LOG: log };
  const transcript = [];
  const bench = (...args) => {
    const out = spawnSync(process.execPath, ['bin/context-health.mjs', 'bench', root, ...args], { cwd: repo, env, encoding: 'utf8' });
    assert.equal(out.stderr, '');
    const json = JSON.parse(out.stdout);
    transcript.push({ args, code: out.status, json });
    return { code: out.status, ...json };
  };
  const calls = () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : [];
  const { version } = bench('--save-version', 'Original');
  const estimate = () => bench('--generate-estimate', '--version', version.id);
  assert.equal(estimate().available, false);
  const report = {
    project: { root }, health: { v1: { method: METHOD } },
    groups: { list: [{ label: 'Ship a release', count: 3, members: [{ sessionId: 's1', intentId: 'i1' }] }] },
    intents: { sessions: [{ sessionId: 's1', status: 'ok', intents: [{ id: 'i1', goal: 'Ship it',
      corrections: [{ quote: 'give me the full path', text: 'Share prototypes as a file path' }] }] }] },
    needs: { sessions: [] },
    sessions: { list: [{ title: 'Release day' }] }
  };
  const reportFile = path.join(dir, 'report.json');
  writeFileSync(reportFile, JSON.stringify(report));
  const plan = estimate();
  assert.equal(plan.available, true);
  assert.equal(plan.revision, version.revision);
  assert.deepEqual([plan.model, plan.minCalls, plan.maxCalls, plan.maxBudgetUsd], ['opus', 1, 2, 30]);
  const inputs = ['--version', version.id, '--revision', plan.revision];
  const args = ['--generate', ...inputs, '--report-key', plan.reportKey];
  const inspect = ['--inspect-requests', '--operation', 'generate', '--version', version.id];
  const preview = bench(...inspect).preview;
  assert.ok(preview.steps[0].files.includes('docs/publishing.md'));
  assert.deepEqual(preview.steps[0].tools, ['Read', 'Grep', 'Glob']);
  assert.equal(preview.steps[0].cwd, null);
  assert.equal(preview.steps[1].input, null);
  assert.ok(!existsSync(path.join(dir, 'request-history')));
  assert.match(bench(...args).error, /Add --yes/);
  assert.equal(calls().length, 0);

  // An edit to the working files leaves the saved snapshot available for generation.
  writeFileSync(path.join(root, 'docs/publishing.md'), 'Unsaved wording that the agent should never see.');
  const { batch } = bench(...args, '--yes');
  assert.equal(batch.versionId, version.id);
  assert.equal(batch.costUsd, 1);
  assert.equal(batch.resolvedModel, 'fixture-opus');
  assert.deepEqual(batch.setProblems, []);
  assert.equal(batch.candidates.length, 6);
  const recordedCalls = calls();
  assert.equal(recordedCalls.length, 2);
  const run = bench(...inspect).runs[0];
  assert.equal(run.batchId, batch.id);
  assert.equal(run.revision, plan.revision);
  const { recorded } = bench(...inspect, '--run-id', run.id);
  const steps = callsOf(recorded);
  compareRequests(steps, recordedCalls);
  assert.equal(preview.steps[0].input, steps[0].sent.input);
  assert.equal(preview.steps[1].prompt, steps[1].sent.system);
  assert.ok(JSON.parse(steps[1].sent.input).problems.length);
  // The generator answer of the fake, as agent-trace recorded it, and the label of each step.
  assert.deepEqual(steps.map(step => step.label), ['Explore the saved project and draft questions', 'Repair gaps in question coverage']);
  assert.deepEqual([steps[0].model.used, steps[0].costUsd], ['fixture-opus', 0.5]);
  assert.match(steps[0].text, /^Here is the set\./);
  assert.ok(!existsSync(path.join(dir, 'request-history')));
  assert.equal(statSync(path.join(dir, 'traces')).mode & 0o777, 0o700);
  const traceFile = readdirSync(path.join(dir, 'traces', 'runs')).find(name => name.endsWith(run.id.slice(0, 8) + '.jsonl'));
  assert.equal(statSync(path.join(dir, 'traces', 'runs', traceFile)).mode & 0o777, 0o600);
  assert.equal(calls().length, 2, 'preview and history must make no model calls');
  for (const call of recordedCalls) {
    assert.ok(call.argv.includes('--restricted') && call.argv.includes('--safe-mode'));
    assert.equal(call.argv[call.argv.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.equal(call.argv[call.argv.indexOf('--max-budget-usd') + 1], '15');
  }
  const gap = batch.candidates.find(q => !q.inContext);
  const rejected = batch.candidates.find(q => q.status === 'rejected');
  const release = batch.candidates.find(q => q.kind === 'how');
  const systems = batch.candidates.filter(q => q.kind === 'system');
  assert.equal(gap.check.quoteMatch, 'owner');
  assert.equal(rejected.selectable, false);
  assert.equal(bench('--state').questions.length, 0);
  assert.equal(bench('--state').generation.batches[0].id, batch.id);
  assert.deepEqual(bench('--generated', '--batch', batch.id).batch, batch);
  assert.equal(bench(...args, '--yes').batch.id, batch.id);
  assert.equal(calls().length, 2);

  const save = (...ids) => bench('--save-generated', '--batch', batch.id, ...inputs,
    ...ids.flatMap(id => ['--candidate', id]));
  assert.equal(save(release.id, rejected.id).code, 1);
  assert.equal(save(release.id, 'forged').code, 1);
  assert.equal(bench('--state').questions.length, 0);
  assert.deepEqual(save(release.id, gap.id).imported, { added: 2, skipped: 0 });
  assert.deepEqual(save(release.id).imported, { added: 0, skipped: 1 });
  assert.equal(bench('--add-question', '--question', systems[0].question.slice(0, -1), '--expected', 'A stable branch.').code, 0);
  assert.equal(bench('--generated', '--batch', batch.id).batch.candidates.find(q => q.id === systems[0].id).status, 'duplicate');
  assert.deepEqual(save(systems[0].id).imported, { added: 0, skipped: 1 });
  const dbFile = path.join(dir, 'map-versions', 'versions.sqlite');
  const db = new DatabaseSync(dbFile);
  const stored = db.prepare('SELECT expected, metadata FROM questions WHERE question = ?');
  const references = [release, gap].map(q => {
    const row = stored.get(q.question);
    return { expected: row.expected, ...JSON.parse(row.metadata) };
  });
  for (const [index, q] of [release, gap].entries())
    assert.deepEqual([references[index].grading, references[index].source, references[index].points, references[index].inContext,
      references[index].quote, references[index].expected], ['find', q.source, q.points, q.inContext, q.quote, q.quote]);

  report.sessions.list.push({ title: 'A new analyzed session' });
  writeFileSync(reportFile, JSON.stringify(report));
  assert.notEqual(estimate().reportKey, plan.reportKey);
  assert.equal(estimate().batch, null);
  assert.match(bench(...args, '--yes').error, /report changed/);
  assert.equal(calls().length, 2);

  // Use the first preview schema, which lacked report keys and allowed a single draft per revision.
  db.exec(`ALTER TABLE questionBatches RENAME TO currentQuestionBatches;
    CREATE TABLE questionBatches (
      id TEXT PRIMARY KEY, projectRoot TEXT NOT NULL, versionId TEXT NOT NULL, revision TEXT NOT NULL,
      data TEXT NOT NULL, accepted TEXT NOT NULL DEFAULT '[]', UNIQUE (projectRoot, versionId, revision)
    );
    INSERT INTO questionBatches (id, projectRoot, versionId, revision, data, accepted)
      SELECT id, projectRoot, versionId, revision, data, accepted FROM currentQuestionBatches;
    PRAGMA user_version = 5;`);
  db.close();
  const readLegacy = () => bench('--generated', '--batch', batch.id).batch;
  assert.equal(readLegacy().reportKey, null);
  assert.equal(readLegacy().candidates.find(q => q.id === release.id).status, 'saved');
  const newPlan = estimate();
  assert.equal(newPlan.batch, null);
  const migrated = bench('--generate', ...inputs, '--report-key', newPlan.reportKey, '--yes');
  assert.equal(migrated.code, 0);
  assert.notEqual(migrated.batch.id, batch.id);
  assert.equal(migrated.batch.reportKey, newPlan.reportKey);
  assert.equal(readLegacy().candidates.find(q => q.id === release.id).status, 'saved');
  assert.equal(calls().length, 4);

  assert.equal(bench('--save-version', 'New files').code, 0);
  assert.equal(bench('--generated', '--batch', batch.id).batch.stale, true);
  assert.match(save(systems[1].id).error, /different version or revision/);
  assert.equal(bench('--state').questions.length, 3);

  const artifact = path.join(repo, 'out/e2e-bench');
  mkdirSync(artifact, { recursive: true });
  writeFileSync(path.join(artifact, 'generation.json'), JSON.stringify({ transcript, calls: calls(), references }, null, 2) + '\n');
});
