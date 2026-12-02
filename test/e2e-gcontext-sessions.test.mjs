// E2E for the start hook of a gcontext handbook in the sessions and in the proof. The hook gives its rules text and the
// start page of the handbook at the start of a session, as one `hook_additional_context` record of SessionStart.
// It runs the real command with --no-calls on a small git project with two commits, two sessions and the answers of
// the intents written into the cache by the test (no model call, no run with calls).
//
// The ways it can fail (written before the code):
// G1 The text of the hook in a session record is not a start source: a read that a link of the start page gave counts
//    as "nothing named the path".
// G2 The start of the session does not hold the page with the tokens of the real text of the hook.
// G3 A second SessionStart hook text (after a compaction or a resume) counts again, or replaces the first.
// G4 The start item of today counts for every session, also for a session before the registration that never got the
//    text: its read of the page is "in context" and its route starts at the page.
// G5 The proof puts today's page (under a wrong path, so the ignore option drops it) on the map of each old commit.
// G6 The proof puts the start page on the map of a commit before the registration (`since`).
// G7 The proof reads the page of today, not the page of the commit.
// G8 The run makes a model call.
// Artifact: out/e2e-gcontext-sessions/summary.json (the start of each session, the known-from of each read, the routes
// and the grades of the proof).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { listFiles } from '../src/collect.mjs';
import { planIntents } from '../src/intents.mjs';
import { startPathsOf } from '../src/needs.mjs';
import { readSessions } from '../src/sessions.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const artifact = path.join(repo, 'out', 'e2e-gcontext-sessions');
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-gsessions-')));
const project = path.join(work, 'tides');
const home = path.join(work, 'home');
const claudeHome = path.join(work, 'claude-home');
const data = path.join(work, 'gcontext-data');
const cache = path.join(work, 'cache');
const calls = path.join(work, 'claude-calls.txt');
const write = (file, text) => { mkdirSync(path.dirname(file), { recursive: true }); writeFileSync(file, text); };

// The gcontext package with the rules text of its start hook, and the hook in the settings of Claude Code.
const pkg = path.join(work, 'gcontext-pkg');
write(path.join(pkg, 'dist', 'src', 'local', 'start.md'), 'This project keeps its knowledge in {{handbook}}. Read {{handbook}}/index.md now.\n');
write(path.join(pkg, 'bin', 'gcontext.js'), '// A stand-in for the command of gcontext. The test never runs it.\n');
write(path.join(claudeHome, 'settings.json'), JSON.stringify({ hooks: { SessionStart: [{ hooks: [{ type: 'command',
  command: `'${process.execPath}' '${path.join(pkg, 'bin', 'gcontext.js')}' 'local-event' 'claude' 'SessionStart'` }] }] } }));
write(path.join(work, 'bin', 'claude'), `#!/bin/sh\necho called >> "${calls}"\nexit 1\n`);
spawnSync('chmod', ['+x', path.join(work, 'bin', 'claude')]);

// The project: commit 1 (before the registration) and commit 2 (after it) both link the tide note from the start page.
// Today the start page links the moon note too, so a moon note that is Served in the proof comes from today's page (G7).
const gitEnv = date => ({ ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com', GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date });
const git = (args, date) => execFileSync('git', ['-C', project, ...args], { encoding: 'utf8', env: gitEnv(date) }).trim();
const PAGE = '# Handbook of tides\n\n- [notes/tide.md](notes/tide.md): the tide rule\n';
write(path.join(project, 'AGENTS.md'), '# Tides\n\nThe code is in `src/`.\n');
write(path.join(project, 'handbook', 'index.md'), PAGE);
write(path.join(project, 'handbook', 'notes', 'tide.md'), '# Tide\n\nHigh tide comes twice a day.\n');
write(path.join(project, 'handbook', 'notes', 'moon.md'), '# Moon\n\nThe moon moves the tide.\n');
write(path.join(project, 'src', 'app.js'), 'console.log("tides");\n');
git(['init', '-q', '-b', 'main'], '2026-11-05T12:00:00Z');
git(['add', '-A'], '2026-11-05T12:00:00Z');
git(['commit', '-q', '-m', 'Commit 1'], '2026-11-05T12:00:00Z');
write(path.join(project, 'handbook', 'notes', 'tide.md'), '# Tide\n\nHigh tide comes twice a day. Low tide too.\n');
git(['add', '-A'], '2026-11-12T12:00:00Z');
git(['commit', '-q', '-m', 'Commit 2'], '2026-11-12T12:00:00Z');
write(path.join(project, 'handbook', 'index.md'), `${PAGE}- [notes/moon.md](notes/moon.md): the moon\n`);
write(path.join(data, '.local', 'projects', (await import('node:crypto')).createHash('sha256').update(project).digest('hex').slice(0, 24), 'project.json'),
  JSON.stringify({ project, name: 'local-tides', phase: 'active', since: '2026-11-10T00:00:00.000Z' }));

// The sessions. A: before the registration, no hook text. B: after it, with the hook text, and a second hook text later.
const HOOK_TEXT = `This project keeps its knowledge in ${project}/handbook. Read ${project}/handbook/index.md now.\n\n${PAGE}`;
const sessionsDir = path.join(claudeHome, 'projects', project.replace(/[^A-Za-z0-9]/g, '-'));
const ID_A = 'aaaaaaaa-0000-0000-0000-000000000000';
const ID_B = 'bbbbbbbb-0000-0000-0000-000000000000';
function writeSession(id, start, { hook = false } = {}) {
  const base = { isSidechain: false, userType: 'external', cwd: project, sessionId: id, version: '2.1.300', gitBranch: 'main', entrypoint: 'cli' };
  let k = 0;
  const rec = extra => { k += 1; return { ...base, uuid: `${id.slice(0, 8)}-${k}`, timestamp: new Date(Date.parse(start) + k * 1000).toISOString(), ...extra }; };
  const hookRecord = text => rec({ type: 'attachment', attachment: { type: 'hook_additional_context', content: [text], hookName: 'SessionStart', toolUseID: 'SessionStart', hookEvent: 'SessionStart', hookKinds: ['SettingsHookText'] } });
  const usage = { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 };
  const records = [];
  if (hook) records.push(hookRecord(HOOK_TEXT));
  records.push(rec({ type: 'attachment', attachment: { type: 'instructions', files: [{ path: `${project}/AGENTS.md`, content: '# Tides\n\nThe code is in `src/`.\n', type: 'Project' }] } }));
  records.push(rec({ type: 'user', message: { role: 'user', content: 'Fix the tide rule.' }, promptSource: 'typed', origin: { kind: 'human' } }));
  const read = rel => {
    const toolId = `toolu_${id.slice(0, 8)}_${k}`;
    const text = readFileSync(path.join(project, rel), 'utf8');
    records.push(rec({ type: 'assistant', message: { id: `msg_${k}`, role: 'assistant', model: 'claude-test', content: [{ type: 'tool_use', id: toolId, name: 'Read', input: { file_path: `${project}/${rel}` } }], usage } }));
    records.push(rec({ type: 'user', message: { role: 'user', content: [{ tool_use_id: toolId, type: 'tool_result', content: text }] } }));
  };
  if (!hook) read('handbook/index.md');
  read('handbook/notes/tide.md');
  if (hook) read('handbook/notes/moon.md');
  if (hook) records.push(hookRecord(`A later text that names ${project}/handbook/index.md and is much longer than the first one. `.repeat(10)));
  records.push(rec({ type: 'assistant', message: { id: `msg_${k}`, role: 'assistant', model: 'claude-test', content: [{ type: 'text', text: 'Done.' }], usage } }));
  records.push(rec({ type: 'user', message: { role: 'user', content: 'Thanks.' }, promptSource: 'typed', origin: { kind: 'human' } }));
  write(path.join(sessionsDir, `${id}.jsonl`), `${records.map(record => JSON.stringify(record)).join('\n')}\n`);
}
writeSession(ID_A, '2026-11-07T10:00:00.000Z');
writeSession(ID_B, '2026-11-16T10:00:00.000Z', { hook: true });

// The answers of the intents, in the place where a run with calls writes them.
{
  const { report, memory } = readSessions({ root: project, home, claudeSettingsHome: claudeHome, files: listFiles(project).files });
  for (const item of planIntents({ sessions: report, memory, options: { cacheDir: cache } }).pending) {
    write(item.file, JSON.stringify({ result: JSON.stringify({ intents: [{ start: 1, goal: 'Fix the tide rule', corrections: [] }] }), costUsd: 0 }));
  }
}

const env = { ...process.env, HOME: home, GCONTEXT_DATA_DIR: data, CONTEXT_HEALTH_HOME: path.join(work, 'health'), PATH: `${path.join(work, 'bin')}:${process.env.PATH}` };
delete env.CONTEXT_HEALTH_ASK;
const out = path.join(work, 'out');
const run = spawnSync(process.execPath, [path.join(repo, 'bin', 'context-health.mjs'), project, '--no-calls', '--no-open', '--no-save', '--out', out, '--cache', cache, '--claude-settings-home', claudeHome], { encoding: 'utf8', env });
assert.equal(run.status, 0, `${run.stdout}\n${run.stderr}`);
const model = JSON.parse(readFileSync(path.join(out, 'report.json'), 'utf8'));
const sessionOf = id => model.sessions.list.find(item => item.sessionId === id);
const readOf = (id, rel) => sessionOf(id).events.find(event => event.kind === 'read' && event.path === rel);
const needsOf = id => model.routes.intents.filter(intent => intent.sessionId === id).flatMap(intent => intent.needs);

test('the hook text is a start source of the session, with its real tokens (G1, G2)', () => {
  const start = sessionOf(ID_B).startLoad.find(item => item.path === 'handbook/index.md');
  assert.ok(start, 'the start of session B holds the start page');
  assert.equal(start.tokens, Math.ceil(HOOK_TEXT.length / 4));
  assert.deepEqual(readOf(ID_B, 'handbook/notes/tide.md').knownFrom, { kind: 'start', path: 'handbook/index.md', message: null, event: null });
});

test('only the first hook text counts (G3)', () => {
  assert.equal(sessionOf(ID_B).startLoad.filter(item => item.path === 'handbook/index.md').length, 1);
  assert.equal(sessionOf(ID_B).startLoad.find(item => item.path === 'handbook/index.md').tokens, Math.ceil(HOOK_TEXT.length / 4));
});

test('a session that never got the hook text does not have the page at its start (G4)', () => {
  assert.equal(sessionOf(ID_A).startLoad.some(item => item.path === 'handbook/index.md'), false);
  assert.ok(model.startLoad.find(item => item.hook === 'gcontext'), 'today the project has the start item of the hook');
  assert.equal(startPathsOf(model, sessionOf(ID_A)).has('handbook/index.md'), false);
  assert.equal(startPathsOf(model, sessionOf(ID_B)).has('handbook/index.md'), true);
  const pageNeed = needsOf(ID_A).find(need => need.path === 'handbook/index.md');
  assert.ok(pageNeed, 'session A needed the page');
  assert.notEqual(pageNeed.state, 'in_context', 'session A read the page: it was not in its context');
  const tide = needsOf(ID_B).find(need => need.path === 'handbook/notes/tide.md');
  assert.deepEqual(tide.route.map(step => [step.path, step.how]), [['handbook/index.md', 'start'], ['handbook/notes/tide.md', 'link']]);
});

test('the proof uses the page of each commit, only after the registration (G5, G6, G7)', () => {
  const proof = model.health.v1.proof;
  assert.equal(proof.commits.length, 2, JSON.stringify(proof.sessions));
  assert.notEqual(proof.commits[0].commit, proof.commits[1].commit);
  // B (commit 2, after the registration): the tide note is 1 link from the start page of the commit: Served. The moon
  // note is linked only by the page of today: Missed.
  // A (commit 1, before it): no start page, and no file links the page or the note: both Missed.
  assert.equal(proof.grades.served.needs, 1);
  assert.equal(proof.grades.missed.needs, 3);
  mkdirSync(artifact, { recursive: true });
  writeFileSync(path.join(artifact, 'summary.json'), `${JSON.stringify({
    start: Object.fromEntries([ID_A, ID_B].map(id => [id, sessionOf(id).startLoad])),
    reads: Object.fromEntries([ID_A, ID_B].map(id => [id, sessionOf(id).events.filter(event => event.kind === 'read').map(event => ({ path: event.path, knownFrom: event.knownFrom }))])),
    routes: model.routes.intents.map(intent => ({ sessionId: intent.sessionId, needs: intent.needs.map(need => ({ path: need.path, state: need.state, route: need.route })) })),
    proof: { commits: proof.commits, served: proof.grades.served.needs, slow: proof.grades.slow.needs, missed: proof.grades.missed.needs }
  }, null, 2)}\n`);
});

test('no model call (G8)', () => {
  assert.throws(() => readFileSync(calls, 'utf8'), /ENOENT/);
});
