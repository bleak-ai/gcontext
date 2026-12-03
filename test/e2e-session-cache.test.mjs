// E2E for the saved work of the tool: the parse cache of the sessions (src/session-cache.mjs), the parse in worker
// threads (src/session-workers.mjs) and the saved answer of --estimate (src/estimate-memo.mjs). A stale answer is worse
// than a slow one, so most cases compare a report or an estimate with the same run on an empty cache.
// It runs the real command on a git copy of fixtures/indoeuromap with a copy of fixtures/claude-settings-home. No model
// call, no run with calls.
//
// The ways it can fail (written before the code):
// C1  The dashboard (src/ui/projects.mjs) reads the sessions with another list of project files than the command, so
//     each side finds the saved parses of the other side old and parses again.
// C2  A file rewritten in place with the same size and its old mtime set back is not seen: the old parse or the old
//     estimate is used.
// C3  A saved parse can be read by other users of the Mac (it holds full messages and file texts).
// C4  The saved parse of a session file that is gone stays in the cache for ever.
// C5  The pruning removes a saved parse of a session that still exists, or a file that is not a saved parse.
// C6  A worker that cannot start stops the whole command.
// C7  A worker that fails is silent, or its failure changes the report.
// C8  With a cache folder that cannot be written, the workers parse and the main thread parses again (twice the work).
// C9  A saved estimate.json can make the tool run another git command, or git with other options.
// C10 A saved parse or a saved estimate with the right key and odd content (`deps: [null]`) crashes the command.
// C11 A read through fs.promises, opendirSync or a child process during the estimate is not recorded, and the saved
//     answer is used after that input changed.
// C12 A git answer is saved without its working folder, so the same arguments in another folder give its answer.
// C13 An edit of src/collect.mjs (outside the token count) makes every saved parse old.
// C14 An edit of the parse code (src/sessions.mjs) keeps the old saved parses.
// C15 A new line in a subagent file is not seen by the saved parse of its session.
// C16 Two runs at the same time on an empty cache fail, or give another report than one run alone.
// C17 The full report with warm caches is not the report of an empty cache.
// Artifact: out/e2e-session-cache/cases.json (each case: what was compared and the result).
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { appendFileSync, chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { projectKey } from '../src/data-folder.mjs';
import { estimateMemo } from '../src/estimate-memo.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OLD = '/Users/example/projects/indoeuromap';
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-cache-')));
const project = path.join(work, 'indoeuromap');
cpSync(path.join(repo, 'fixtures', 'indoeuromap'), project, { recursive: true });
execFileSync('git', ['-C', project, 'init', '-q']);
execFileSync('git', ['-C', project, 'add', '-A']);
const settingsHome = path.join(work, 'claude-settings-home');
cpSync(path.join(repo, 'fixtures', 'claude-settings-home'), settingsHome, { recursive: true });
const sessionsDir = path.join(settingsHome, 'projects', '-Users-example-projects-indoeuromap');
const artifact = path.join(repo, 'out', 'e2e-session-cache');
mkdirSync(artifact, { recursive: true });
const cases = [];

// A fake git first in the PATH: it logs each call, then runs the real git.
const realGit = execFileSync('sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim();
const gitLog = path.join(work, 'git.log');
mkdirSync(path.join(work, 'bin'), { recursive: true });
writeFileSync(path.join(work, 'bin', 'git'), `#!/bin/sh\nprintf '%s\\n' "$*" >> "${gitLog}"\nexec "${realGit}" "$@"\n`);
chmodSync(path.join(work, 'bin', 'git'), 0o755);
const env = { ...process.env, CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test', 'fake-claude.mjs'), CONTEXT_HEALTH_FAKE_LOG: path.join(work, 'claude.log'),
  CONTEXT_HEALTH_HOME: path.join(work, 'health'), GCONTEXT_DATA_DIR: path.join(work, 'gcontext'), PATH: `${path.join(work, 'bin')}:${process.env.PATH}` };
delete env.CONTEXT_HEALTH_ASK;
delete env.CONTEXT_HEALTH_TEST_WORKER;

const FLAGS = ['--no-calls', '--no-open', '--no-save', '--claude-settings-home', settingsHome, '--old-path', OLD];
let turn = 0;
const cacheNew = () => path.join(work, `cache-${turn += 1}`);
function runAsync(args, extraEnv = {}, cli = path.join(repo, 'bin', 'context-health.mjs')) {
  return new Promise(resolve => {
    const child = spawn(process.execPath, [cli, project, ...args], { env: { ...env, ...extraEnv } });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.on('close', status => resolve({ status, stdout, stderr }));
  });
}
function run(args, extraEnv = {}, cli = path.join(repo, 'bin', 'context-health.mjs')) {
  const result = spawnSync(process.execPath, [cli, project, ...args], { env: { ...env, ...extraEnv }, encoding: 'utf8' });
  assert.equal(result.status, 0, `context-health failed:\n${result.stdout}\n${result.stderr}`);
  return result;
}
// The report of a free run with the cache `cache`: { report, stderr }.
function report(cache, extraEnv = {}, cli) {
  const out = path.join(work, `out-${turn += 1}`);
  const { stderr } = run([...FLAGS, '--out', out, '--cache', cache], extraEnv, cli);
  return { report: JSON.parse(readFileSync(path.join(out, 'report.json'), 'utf8')), stderr };
}
const fresh = () => report(cacheNew()).report;
// The saved parses of a cache: name -> what makes a write visible (inode and mtime).
const saved = cache => {
  const dir = path.join(cache, 'sessions');
  return Object.fromEntries((existsSync(dir) ? readdirSync(dir) : []).filter(name => name.endsWith('.json'))
    .map(name => { const stat = statSync(path.join(dir, name), { bigint: true }); return [name, `${stat.ino}:${stat.mtimeNs}`]; }));
};
const rewritten = (before, after) => Object.keys(after).filter(name => before[name] !== after[name]).sort();
const note = (name, value) => cases.push({ case: name, ...value });

// The shared warm cache of the cases.
const warm = path.join(work, 'warm');

test('C17: the full report with warm caches is the report of an empty cache', () => {
  const cold = report(warm).report;
  const before = saved(warm);
  assert.ok(Object.keys(before).length >= 5, 'the first run saved a parse for each session');
  const again = report(warm).report;
  assert.deepEqual(rewritten(before, saved(warm)), [], 'the second run parsed nothing again');
  assert.deepEqual(again, cold);
  assert.deepEqual(again, fresh());
  note('C17', { sessions: Object.keys(before).length, same: true });
});

test('C3: the saved parses and the saved estimate can be read only by the owner', () => {
  run(['--estimate', ...FLAGS.slice(2), '--out', path.join(work, 'estimate-out'), '--cache', warm]);
  const modes = Object.keys(saved(warm)).map(name => statSync(path.join(warm, 'sessions', name)).mode & 0o777);
  assert.ok(modes.every(mode => mode === 0o600), modes.map(mode => mode.toString(8)).join(','));
  assert.equal(statSync(path.join(warm, 'estimate.json')).mode & 0o777, 0o600);
  assert.equal(statSync(path.join(warm, 'sessions')).mode & 0o077, 0, 'the folder of the saved parses is the owner\'s only');
  note('C3', { modes: [...new Set(modes.map(mode => mode.toString(8)))] });
});

test('C2: a file rewritten in place with the same size and its old mtime is seen', () => {
  const file = path.join(sessionsDir, '11111111-0000-0000-0000-000000000000.jsonl');
  const text = readFileSync(file, 'utf8');
  // A whole second, so the mtime can be set back exactly (utimes takes seconds as a number).
  const second = new Date('2026-11-20T10:00:00Z');
  utimesSync(file, second, second);
  report(warm);
  const stat = statSync(file);
  // One letter of a text for another: the same size.
  const at = text.indexOf('"content":"') + 11;
  const i = at + text.slice(at).search(/[a-z]/);
  const changed = `${text.slice(0, i)}${text[i] === 'x' ? 'y' : 'x'}${text.slice(i + 1)}`;
  assert.equal(Buffer.byteLength(changed), Buffer.byteLength(text));
  assert.notEqual(changed, text);
  const before = saved(warm);
  writeFileSync(file, changed);
  utimesSync(file, stat.atime, stat.mtime);
  assert.equal(statSync(file, { bigint: true }).mtimeNs, BigInt(second.getTime()) * 1000000n, 'the mtime is back exactly');
  const after = report(warm).report;
  assert.ok(rewritten(before, saved(warm)).some(name => name.startsWith('11111111')), 'the session was parsed again');
  assert.deepEqual(after, fresh());
  // The estimate: a context file with the same size and its old mtime.
  const claude = path.join(project, 'CLAUDE.md');
  const estimate = cache => JSON.parse(run(['--estimate', ...FLAGS.slice(2), '--out', path.join(work, 'estimate-out'), '--cache', cache]).stdout.trim().split('\n').at(-1));
  const claudeText = readFileSync(claude, 'utf8');
  utimesSync(claude, second, second);
  estimate(warm);
  const claudeStat = statSync(claude);
  const memo = statSync(path.join(warm, 'estimate.json'), { bigint: true }).mtimeNs;
  writeFileSync(claude, claudeText.replace(/[a-z]/, letter => (letter === 'x' ? 'y' : 'x')));
  utimesSync(claude, claudeStat.atime, claudeStat.mtime);
  assert.equal(statSync(claude, { bigint: true }).mtimeNs, BigInt(second.getTime()) * 1000000n);
  estimate(warm);
  assert.notEqual(statSync(path.join(warm, 'estimate.json'), { bigint: true }).mtimeNs, memo, 'the estimate was worked out again');
  note('C2', { session: 'parsed again', estimate: 'worked out again' });
});

test('C4, C5: the saved parse of a session file that is gone is removed, and nothing else', () => {
  const id = '22222222-0000-0000-0000-000000000000';
  const keep = path.join(warm, 'sessions', 'notes.txt');
  writeFileSync(keep, 'not a saved parse\n');
  const before = saved(warm);
  assert.ok(Object.keys(before).some(name => name.startsWith(id)));
  // The session file moves out of the folder of Claude Code (the test never deletes a file).
  const moved = path.join(work, `${id}.jsonl`);
  renameSync(path.join(sessionsDir, `${id}.jsonl`), moved);
  const after = report(warm).report;
  const now = saved(warm);
  assert.equal(Object.keys(now).some(name => name.startsWith(id)), false, 'the saved parse of the gone session is removed');
  assert.deepEqual(Object.keys(now).sort(), Object.keys(before).filter(name => !name.startsWith(id)).sort(), 'the other saved parses stay');
  assert.ok(existsSync(keep), 'a file that is not a saved parse stays');
  assert.deepEqual(after, fresh());
  renameSync(moved, path.join(sessionsDir, `${id}.jsonl`));
  note('C4', { removed: Object.keys(before).filter(name => name.startsWith(id)) });
});

test('C6, C7: a worker that cannot start or that fails changes nothing but the time, and it says so', () => {
  const expected = fresh();
  const thrown = report(cacheNew(), { CONTEXT_HEALTH_TEST_WORKER: 'throw' });
  assert.match(thrown.stderr, /parse worker could not start/);
  assert.deepEqual(thrown.report, expected);
  const crashed = report(cacheNew(), { CONTEXT_HEALTH_TEST_WORKER: 'crash' });
  assert.match(crashed.stderr, /parse worker failed .*test: the worker failed/s);
  assert.deepEqual(crashed.report, expected);
  note('C6, C7', { throw: thrown.stderr.trim().split('\n')[0], crash: crashed.stderr.trim().split('\n')[0] });
});

test('C8: with a cache folder that cannot be written, no worker starts', () => {
  const cache = cacheNew();
  mkdirSync(cache, { recursive: true });
  chmodSync(cache, 0o500);
  try {
    // A worker that would start says so on stderr. None must start: their work could not be saved.
    const result = report(cache, { CONTEXT_HEALTH_TEST_WORKER: 'throw' });
    assert.doesNotMatch(result.stderr, /parse worker/);
    assert.deepEqual(result.report, fresh());
    assert.equal(existsSync(path.join(cache, 'sessions')), false);
  } finally { chmodSync(cache, 0o700); }
  note('C8', { workers: 0 });
});

test('C1: the dashboard reuses the parses that the command saved', () => {
  const dataRoot = path.join(work, 'data');
  const key = projectKey(project);
  const cache = cacheNew();
  // A run that saves its options, like the dashboard does.
  run(['--no-calls', '--no-open', '--claude-settings-home', settingsHome, '--old-path', OLD, '--out', path.join(dataRoot, key), '--cache', cache]);
  // The saved count of the page would answer at once. An empty summary makes the dashboard read the sessions.
  writeFileSync(path.join(dataRoot, key, 'summary.json'), '{}\n');
  const before = saved(cache);
  assert.ok(Object.keys(before).length >= 5);
  const script = `import { readProject } from ${JSON.stringify(pathToFileURL(path.join(repo, 'src', 'ui', 'projects.mjs')).href)};
const item = readProject({ dataRoot: ${JSON.stringify(dataRoot)}, key: ${JSON.stringify(key)}, claudeSettingsHome: ${JSON.stringify(settingsHome)} });
console.log(JSON.stringify({ newSessions: item?.newSessions ?? null }));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], { env, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(typeof JSON.parse(result.stdout).newSessions, 'number');
  assert.deepEqual(rewritten(before, saved(cache)), [], 'the dashboard parsed no session again');
  // And the command after the dashboard parses nothing again either.
  run(['--no-calls', '--no-open', '--claude-settings-home', settingsHome, '--old-path', OLD, '--out', path.join(dataRoot, key), '--cache', cache]);
  assert.deepEqual(rewritten(before, saved(cache)), []);
  note('C1', { saved: Object.keys(before).length, parsedAgain: 0 });
});

test('C9: a saved estimate.json never makes the tool run another command', () => {
  const cache = cacheNew();
  const out = path.join(work, 'estimate-c9');
  const estimate = () => JSON.parse(run(['--estimate', ...FLAGS.slice(2), '--out', out, '--cache', cache]).stdout.trim().split('\n').at(-1));
  const first = estimate();
  const file = path.join(cache, 'estimate.json');
  const memo = JSON.parse(readFileSync(file, 'utf8'));
  const marker = path.join(work, 'c9-marker');
  const gitDep = memo.deps.find(dep => dep[0] === 'x');
  assert.ok(gitDep, 'the estimate saved a git answer');
  // Each bad dep goes first, so the replay meets it before any other check. None may run.
  const bad = [
    ['x', ['-C', work, 'init', '-q', marker], 'none', work],
    ['x', ['--exec-path'], 'none', work],
    ['x', gitDep[1], gitDep[2], 'relative/folder'],
    ['x', gitDep[1], gitDep[2], { shell: true, cwd: work }],
    ['s', 'relative/file', 'none']
  ];
  for (const dep of bad) {
    writeFileSync(file, JSON.stringify({ ...memo, deps: [dep, ...memo.deps] }));
    writeFileSync(gitLog, '');
    assert.deepEqual(estimate(), first);
    assert.equal(existsSync(marker), false, 'the saved git command did not run');
    assert.doesNotMatch(readFileSync(gitLog, 'utf8'), /init|--exec-path/);
  }
  note('C9', { refused: bad.length });
});

test('C10: odd content with the right key is a missing file, never a crash', () => {
  const cache = cacheNew();
  const expected = report(cache).report;
  const dir = path.join(cache, 'sessions');
  for (const name of readdirSync(dir)) {
    const file = path.join(dir, name);
    const text = readFileSync(file, 'utf8');
    const header = JSON.parse(text.slice(0, text.indexOf('\n')));
    writeFileSync(file, `${JSON.stringify({ ...header, deps: [null, ...header.deps] })}\n${text.slice(text.indexOf('\n') + 1)}`);
  }
  assert.deepEqual(report(cache).report, expected);
  // A saved parse with good deps and odd content.
  const first = readdirSync(dir).find(name => name.endsWith('.json'));
  const text = readFileSync(path.join(dir, first), 'utf8');
  writeFileSync(path.join(dir, first), `${text.slice(0, text.indexOf('\n'))}\n{"report":null}`);
  assert.deepEqual(report(cache).report, expected);
  const out = path.join(work, 'estimate-c10');
  const estimate = () => JSON.parse(run(['--estimate', ...FLAGS.slice(2), '--out', out, '--cache', cache]).stdout.trim().split('\n').at(-1));
  const answer = estimate();
  const memoFile = path.join(cache, 'estimate.json');
  const memo = JSON.parse(readFileSync(memoFile, 'utf8'));
  for (const odd of [{ ...memo, deps: [null] }, { ...memo, deps: [[null]] }, { ...memo, answer: null }, { ...memo, deps: [['x', null, 'a', null]] }]) {
    writeFileSync(memoFile, JSON.stringify(odd));
    assert.deepEqual(estimate(), answer);
  }
  note('C10', { same: true });
});

test('C11, C12: a read that the memo cannot record saves nothing, and a git answer is kept with its folder', async () => {
  const cache = cacheNew();
  const file = path.join(cache, 'estimate.json');
  const input = path.join(work, 'c11-input.txt');
  writeFileSync(input, 'one\n');
  const blind = {
    'fs.promises.readFile': () => fs.promises.readFile(input, 'utf8'),
    'opendirSync': () => { fs.opendirSync(work).closeSync(); },
    'readlinkSync': () => { try { fs.readlinkSync(input); } catch { /* not a link */ } },
    'spawnSync': async () => (await import('node:child_process')).spawnSync('cat', [input]).stdout.toString(),
    'git with no -C': async () => (await import('node:child_process')).execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: project, encoding: 'utf8' })
  };
  for (const [name, read] of Object.entries(blind)) {
    const memo = estimateMemo({ cacheDir: cache, parts: [name] });
    await memo.record(async () => { await read(); return { ok: true }; });
    assert.equal(existsSync(file), false, `${name}: nothing is saved`);
  }
  const memo = estimateMemo({ cacheDir: cache, parts: ['seen'] });
  await memo.record(async () => {
    const { execFileSync: git } = await import('node:child_process');
    git('git', ['-C', project, 'rev-parse', '--show-toplevel'], { cwd: project });
    git('git', ['-C', project, 'rev-parse', '--show-toplevel'], { cwd: work });
    return { ok: fs.readFileSync(input, 'utf8') };
  });
  const deps = JSON.parse(readFileSync(file, 'utf8')).deps;
  assert.deepEqual(deps.filter(dep => dep[0] === 'x').map(dep => dep[3]).sort(), [project, work].sort(), 'one git answer for each folder');
  assert.deepEqual(memo.load(), { ok: 'one\n' });
  writeFileSync(input, 'two\n');
  assert.equal(memo.load(), null, 'a changed input is seen');
  note('C11, C12', { blind: Object.keys(blind) });
});

test('C13, C14: an edit of collect.mjs keeps the saved parses, an edit of the parse code does not', () => {
  const copy = path.join(work, 'tool');
  for (const dir of ['bin', 'src', 'vendor']) cpSync(path.join(repo, dir), path.join(copy, dir), { recursive: true });
  cpSync(path.join(repo, 'package.json'), path.join(copy, 'package.json'));
  // The copy uses the installed packages of the repo (agent-trace).
  symlinkSync(path.join(repo, 'node_modules'), path.join(copy, 'node_modules'));
  const cli = path.join(copy, 'bin', 'context-health.mjs');
  const cache = cacheNew();
  const first = report(cache, {}, cli).report;
  const before = saved(cache);
  appendFileSync(path.join(copy, 'src', 'collect.mjs'), '\n// An edit outside the token count.\n');
  assert.deepEqual(report(cache, {}, cli).report, first);
  assert.deepEqual(rewritten(before, saved(cache)), [], 'no session was parsed again');
  appendFileSync(path.join(copy, 'src', 'sessions.mjs'), '\n// An edit of the parse code.\n');
  assert.deepEqual(report(cache, {}, cli).report, first);
  assert.deepEqual(rewritten(before, saved(cache)), Object.keys(before).sort(), 'each session was parsed again');
  note('C13, C14', { sessions: Object.keys(before).length });
});

test('C15: a new line in a subagent file gives a new parse of its session', () => {
  const agent = path.join(sessionsDir, '33333333-0000-0000-0000-000000000000', 'subagents', 'agent-a1.jsonl');
  const before = saved(warm);
  report(warm);
  const lines = readFileSync(agent, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  const last = lines.at(-1);
  const base = { parentUuid: last.uuid, isSidechain: true, agentId: 'a1', userType: 'external', cwd: OLD, sessionId: last.sessionId, version: last.version, gitBranch: 'main', entrypoint: 'cli' };
  appendFileSync(agent, [
    { ...base, type: 'assistant', uuid: '33333333-a1-0901', timestamp: last.timestamp, message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_a1_c15', name: 'Read', input: { file_path: `${OLD}/README.md` } }] } },
    { ...base, type: 'user', uuid: '33333333-a1-0902', timestamp: last.timestamp, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_a1_c15', content: '# Readme' }] } }
  ].map(record => `${JSON.stringify(record)}\n`).join(''));
  const middle = saved(warm);
  const after = report(warm).report;
  assert.deepEqual(rewritten(middle, saved(warm)).map(name => name.slice(0, 8)), ['33333333']);
  assert.ok(after.sessions.list.find(item => item.sessionId.startsWith('33333333')).events.some(event => event.thread === 'agent:a1' && event.path === 'README.md'));
  assert.deepEqual(after, fresh());
  note('C15', { reparsed: rewritten(before, saved(warm)) });
});

test('C16: two runs at the same time on an empty cache give the report of one run alone', async () => {
  const cache = cacheNew();
  const outs = [path.join(work, 'together-1'), path.join(work, 'together-2')];
  const results = await Promise.all(outs.map(out => runAsync([...FLAGS, '--out', out, '--cache', cache])));
  for (const result of results) assert.equal(result.status, 0, result.stderr);
  const expected = fresh();
  for (const out of outs) assert.deepEqual(JSON.parse(readFileSync(path.join(out, 'report.json'), 'utf8')), expected);
  assert.deepEqual(report(cache).report, expected, 'the cache that both wrote is sound');
  assert.equal(readdirSync(path.join(cache, 'sessions')).some(name => name.endsWith('.tmp')), false, 'no half file is left');
  note('C16', { runs: 2, same: true });
  assert.equal(existsSync(path.join(work, 'claude.log')), false, 'no model call');
  writeFileSync(path.join(artifact, 'cases.json'), `${JSON.stringify(cases, null, 2)}\n`);
});
