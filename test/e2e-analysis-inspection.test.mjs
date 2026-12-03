// The real analysis command and inspection CLI share temporary data and a fake Claude.
// Inspection must stay free and leave the cache alone, distinguish future inputs from exact inputs,
// record every real spawn including retries (agent-trace writes the run to <data>/traces), and refuse a run ID
// from another project. The proof leaves its fixture request trace in the printed temporary directory.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { projectKey } from '../src/data-folder.mjs';

const repo = path.resolve(import.meta.dirname, '..');

test('analysis inspection previews free requests and records exactly what the fake Claude received', { timeout: 60000 }, () => {
  const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-analysis-inspection-')));
  const root = path.join(work, 'indoeuromap');
  const other = path.join(work, 'another-project');
  const settingsHome = path.join(work, 'claude-settings-home');
  const data = path.join(work, 'data');
  const log = path.join(work, 'fake-requests.jsonl');
  const control = path.join(work, 'fake-control.json');
  const out = path.join(data, projectKey(root));
  const cache = path.join(data, '.cache', projectKey(root));
  cpSync(path.join(repo, 'fixtures', 'indoeuromap'), root, { recursive: true });
  cpSync(path.join(repo, 'fixtures', 'claude-settings-home'), settingsHome, { recursive: true });
  mkdirSync(other);
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'settings.json'), JSON.stringify({ root, claudeSettingsHome: settingsHome, oldPaths: ['/Users/example/projects/indoeuromap'] }));
  writeFileSync(control, JSON.stringify({ failAnalysisSession: '33333333-0000-0000-0000-000000000000' }));

  const env = { ...process.env, CONTEXT_HEALTH_HOME: data, GCONTEXT_DATA_DIR: path.join(work, 'gcontext'),
    CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test', 'fake-claude.mjs'), CONTEXT_HEALTH_FAKE_LOG: log,
    CONTEXT_HEALTH_FAKE_CONTROL: control };
  const cli = (...args) => spawnSync(process.execPath, ['bin/context-health.mjs', ...args], { cwd: repo, env, encoding: 'utf8' });
  const inspect = (project, ...args) => {
    const result = cli('bench', project, '--inspect-requests', '--operation', 'analysis', ...args);
    assert.equal(result.error, undefined);
    return { code: result.status, reply: JSON.parse(result.stdout) };
  };
  const traces = path.join(out, 'traces');

  const { code, reply: before } = inspect(root);
  assert.equal(code, 0);
  assert.deepEqual(before.runs, []);
  // agent-trace makes an empty traces folder when it lists the runs (fileStore.listRuns), so only the cache and the log are checked.
  assert.ok(!existsSync(cache) && !existsSync(log));
  const firstCalls = before.preview.steps.filter(step => step.label.startsWith('Session analysis:'));
  assert.ok(firstCalls.length >= 2);
  assert.ok(before.preview.steps.some(step => step.input === null && step.label.startsWith('Correction check') && step.note));

  const analysis = cli(root, '--yes', '--no-open');
  assert.equal(analysis.status, 0, analysis.stdout + analysis.stderr);
  const after = inspect(root);
  assert.equal(after.code, 0);
  assert.equal(after.reply.runs.length, 1);
  const [{ id }] = after.reply.runs;
  assert.equal(after.reply.runs[0].callCount, readFileSync(log, 'utf8').trim().split('\n').length);
  assert.equal(statSync(traces).mode & 0o777, 0o700);
  assert.equal(statSync(path.join(traces, 'runs')).mode & 0o777, 0o700);
  assert.ok(!existsSync(path.join(out, 'request-history')));
  const run = inspect(root, '--run-id', id);
  assert.equal(run.code, 0);
  assert.deepEqual([run.reply.recorded.id, run.reply.recorded.meta.operation, run.reply.recorded.meta.projectRoot], [id, 'analysis', realpathSync(root)]);
  const steps = run.reply.recorded.items.filter(item => item.kind === 'call');
  const requests = readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.equal(steps.length, requests.length);
  // macOS shows the temp folder as /var and as /private/var.
  const real = folder => folder.replace(/^\/private\//, '/');
  const exact = ({ prompt, input, cwd }) => JSON.stringify([prompt, input, real(cwd)]);
  assert.deepEqual(steps.map(({ sent }) => exact({ prompt: sent.system, input: sent.input, cwd: sent.cwd })).sort(),
    requests.map(({ argv, stdin, cwd }) => exact({ prompt: argv[argv.indexOf('--system-prompt') + 1], input: stdin, cwd })).sort());
  for (const step of firstCalls) assert.ok(steps.some(actual => actual.sent.input === step.input && actual.sent.system === step.prompt));
  assert.ok(steps.some(step => step.label.startsWith('Correction check:')));
  assert.ok(steps.some(step => step.label.endsWith(' (retry)')));
  // The session that the fake claude fails: two calls, both failed, no answer.
  assert.equal(steps.filter(step => step.status === 'failed').length, 2);
  assert.ok(steps.every(step => step.timing.startedAt && step.tools.length === 0 && step.sent.cwd !== root));
  assert.equal(inspect(other, '--run-id', id).code, 1);
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').length, requests.length, 'reading the requests makes no model calls');
  const unsaved = cli(root, '--yes', '--no-open', '--no-save', '--claude-settings-home', settingsHome,
    '--old-path', '/Users/example/projects/indoeuromap', '--cache', path.join(work, 'test-unsaved-cache'));
  assert.equal(unsaved.status, 0, unsaved.stdout + unsaved.stderr);
  assert.ok(readFileSync(log, 'utf8').trim().split('\n').length > requests.length);
  assert.deepEqual(inspect(root).reply.runs.map(run => run.id), [id], '--no-save makes no history even when Claude ran');
  // A call outside a recorded run writes no trace anywhere, also not the default .agent-trace folder of the library.
  for (const folder of [repo, root, work]) assert.ok(!existsSync(path.join(folder, '.agent-trace')), folder);
  const artifact = path.join(work, 'inspection-proof.json');
  writeFileSync(artifact, JSON.stringify({ before, after: after.reply, recorded: run.reply.recorded }, null, 2));
  console.log('Proof: ' + artifact);
});
