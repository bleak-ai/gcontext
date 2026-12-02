// E2E for --estimate, the question that the gcontext Dashboard asks each time a project page opens. The answer is saved
// with what it depended on (src/estimate-memo.mjs), and each parsed session is saved too (src/session-cache.mjs), so
// a second estimate with nothing changed is quick. A stale answer is worse than a slow one.
// It runs the real command on a git copy of fixtures/indoeuromap with a copy of fixtures/claude-settings-home, and the
// fake binary test/fake-claude.mjs in place of claude. No real model call, and no run with calls: a new model answer
// is written into the cache by the test, in the place where a run with calls writes it.
//
// The ways it can fail (written before the code):
// E1  A second estimate with nothing changed is worked out again, not read back from the saved answer.
// E2  The saved answer is not exactly the answer of a run with an empty cache.
// E3  A new session file does not change the answer at once.
// E4  A changed session file (fewer messages) keeps the old answer.
// E5  A changed setting (the session limit in settings.json, the model, the ignore option) keeps the answer of the old setting.
// E6  A new model answer in the cache (what a run with calls writes) keeps the old count.
// E7  A changed context file keeps the old saved answer.
// E8  A saved parse of a session is used after its file changed, so the report differs from a report with an empty cache.
// E9  A new project file that a session reads is not seen by the saved parse of that session.
// E10 The estimate makes a model call.
// The lists of the estimate (which sessions an analysis reads, and why the others are left out):
// E11 `ids` is not what an analysis reads: its length is not `sessions`, an id is twice in it, or it holds a session with
//     a saved answer, a session with one message, or a session past the limit.
// E12 A session that is left out is missing from `skipped`, or has the wrong reason: `one-message` (fewer than 2
//     messages of the person), `over-limit` (past the session limit), `not-a-person` (a session of a command, such as the
//     analysis itself). A session is in `ids` and in `skipped` at the same time.
// E13 `skipped` is not cut at SKIPPED_MAX, it keeps old sessions and cuts new ones, or the cut is not said
//     (`skippedTotal` is the full count).
// E14 The saved answer gives old `ids` or `skipped` after a session changed (covered by E2 on each step, and E3, E4).
// E15 A field of before is gone or changed, so an older Dashboard breaks: sessions, total, model, limit, ignore.
// Artifact: out/e2e-estimate/answers.json (each step: the answer, the answer with an empty cache, saved answer read or not).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(repo, 'bin', 'context-health.mjs');
const OLD = '/Users/example/projects/indoeuromap';
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-estimate-')));
const project = path.join(work, 'indoeuromap');
cpSync(path.join(repo, 'fixtures', 'indoeuromap'), project, { recursive: true });
execFileSync('git', ['-C', project, 'init', '-q']);
execFileSync('git', ['-C', project, 'add', '-A']);
const settingsHome = path.join(work, 'claude-settings-home');
cpSync(path.join(repo, 'fixtures', 'claude-settings-home'), settingsHome, { recursive: true });
const sessionsDir = path.join(settingsHome, 'projects', '-Users-example-projects-indoeuromap');
const out = path.join(work, 'report');
const cache = path.join(work, 'cache');
const claudeLog = path.join(work, 'claude.log');
const artifact = path.join(repo, 'out', 'e2e-estimate');
mkdirSync(artifact, { recursive: true });
const steps = [];

const env = { ...process.env, CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test', 'fake-claude.mjs'), CONTEXT_HEALTH_FAKE_LOG: claudeLog,
  CONTEXT_HEALTH_HOME: path.join(work, 'health'), GCONTEXT_DATA_DIR: path.join(work, 'gcontext') };
delete env.CONTEXT_HEALTH_ASK;
const run = args => {
  const result = spawnSync(process.execPath, [cli, project, '--out', out, '--no-open', ...args], { env, encoding: 'utf8' });
  assert.equal(result.status, 0, `context-health failed:\n${result.stdout}\n${result.stderr}`);
  return result.stdout;
};
const memoFile = path.join(cache, 'estimate.json');
const stampOf = file => (existsSync(file) ? String(statSync(file, { bigint: true }).mtimeNs) : null);

// A copy of the model answers of the cache, with no saved parse and no saved estimate: the answer with no saved work.
let copies = 0;
function emptyCache() {
  const dir = path.join(work, `cache-copy-${copies += 1}`);
  mkdirSync(dir, { recursive: true });
  for (const name of existsSync(cache) ? readdirSync(cache) : []) {
    if (name === 'sessions' || name.startsWith('estimate.json')) continue;
    cpSync(path.join(cache, name), path.join(dir, name), { recursive: true });
  }
  return dir;
}
const lastJson = stdout => JSON.parse(stdout.trim().split('\n').at(-1));
const SKIPPED_MAX = 30;
const REASONS = new Set(['one-message', 'over-limit', 'too-long', 'not-a-person', 'no-message', 'fix-session']);
const reasonOf = (answer, id) => answer.skipped.find(item => item.id === id)?.reason ?? null;

// The rules that each answer keeps (E11, E13, E15).
function checkShape(step, answer) {
  const at = `${step}: ${JSON.stringify(answer)}`;
  for (const key of ['sessions', 'total', 'limit']) assert.equal(typeof answer[key], 'number', `${at} (E15 ${key})`);
  assert.equal(typeof answer.model, 'string', `${at} (E15 model)`);
  assert.ok(Array.isArray(answer.ignore), `${at} (E15 ignore)`);
  assert.ok(Array.isArray(answer.ids) && answer.ids.every(id => typeof id === 'string'), `${at} (E11)`);
  assert.equal(answer.ids.length, answer.sessions, `${at}: sessions is the length of ids (E11)`);
  assert.equal(new Set(answer.ids).size, answer.ids.length, `${at}: no id twice (E11)`);
  assert.ok(Array.isArray(answer.skipped) && answer.skipped.length <= SKIPPED_MAX, `${at} (E13)`);
  assert.equal(typeof answer.skippedTotal, 'number', `${at} (E13)`);
  assert.ok(answer.skippedTotal >= answer.skipped.length, `${at} (E13)`);
  assert.ok(answer.skippedTotal === answer.skipped.length || answer.skipped.length === SKIPPED_MAX, `${at}: cut only at the cap (E13)`);
  for (const item of answer.skipped) {
    assert.ok(typeof item.id === 'string' && REASONS.has(item.reason), `${at}: ${JSON.stringify(item)} (E12)`);
    assert.ok(!answer.ids.includes(item.id), `${at}: ${item.id} is in ids and in skipped (E12)`);
  }
  assert.equal(new Set(answer.skipped.map(item => item.id)).size, answer.skipped.length, `${at}: no skipped id twice (E12)`);
}

// The estimate, and the same estimate with no saved work. `read` is true when the saved answer was used as it was.
function estimate(step, args = []) {
  const before = stampOf(memoFile);
  const answer = lastJson(run(['--estimate', ...args]));
  const read = before !== null && stampOf(memoFile) === before;
  const fresh = lastJson(run(['--estimate', '--cache', emptyCache(), ...args]));
  steps.push({ step, args, answer, fresh, read });
  assert.deepEqual(answer, fresh, `${step}: the answer is the answer with an empty cache (E2)`);
  checkShape(step, answer);
  return { answer, read };
}

// The full local report with the shared cache and with no saved work.
function reports(step) {
  const flags = ['--no-calls', '--no-save', '--claude-settings-home', settingsHome, '--old-path', OLD, '--ignore', 'none'];
  run([...flags, '--out', path.join(work, `${step}-cached`), '--cache', cache]);
  run([...flags, '--out', path.join(work, `${step}-empty`), '--cache', emptyCache()]);
  const read = kind => JSON.parse(readFileSync(path.join(work, `${step}-${kind}`, 'report.json'), 'utf8'));
  return { cached: read('cached'), empty: read('empty') };
}

test('setup: a first local report saves the options', () => {
  run(['--no-calls', '--claude-settings-home', settingsHome, '--old-path', OLD, '--cache', cache]);
  assert.ok(existsSync(path.join(out, 'settings.json')));
});

test('E1, E2: a second estimate with nothing changed reads the saved answer, and it is the exact answer', () => {
  const first = estimate('first');
  assert.ok(first.answer.sessions > 0, JSON.stringify(first.answer));
  // 55555555 is a session of a command (each record has entrypoint sdk-cli): it is left out, and the reason says so (E12).
  assert.equal(reasonOf(first.answer, '55555555-0000-0000-0000-000000000000'), 'not-a-person', JSON.stringify(first.answer));
  // 22222222 and 33333333 have 2 or more messages of the person and no saved answer: an analysis reads them (E11).
  assert.ok(first.answer.ids.includes('33333333-0000-0000-0000-000000000000'), JSON.stringify(first.answer));
  const second = estimate('second, nothing changed');
  assert.equal(second.read, true, 'the saved answer is read back');
  assert.deepEqual(second.answer, first.answer);
});

let base;
test('E3: a new session file changes the answer at once', () => {
  base = estimate('before the new session').answer;
  const source = readdirSync(sessionsDir).filter(name => name.endsWith('.jsonl')).map(name => path.join(sessionsDir, name))
    .find(file => readFileSync(file, 'utf8').split('\n').filter(line => /"type":"user"/.test(line) && !/tool_result/.test(line)).length >= 2);
  cpSync(source, path.join(sessionsDir, '99999999-0000-0000-0000-000000000000.jsonl'));
  const next = estimate('new session');
  assert.equal(next.read, false);
  assert.equal(next.answer.sessions, base.sessions + 1);
  assert.ok(next.answer.ids.includes('99999999-0000-0000-0000-000000000000'), 'the new session is in ids at once (E14)');
});

test('E4: a changed session file changes the answer at once', () => {
  const file = path.join(sessionsDir, '99999999-0000-0000-0000-000000000000.jsonl');
  // Keep only the lines before the second message of the user: the session has fewer than 2 messages now.
  const lines = readFileSync(file, 'utf8').split('\n');
  const users = lines.map((line, i) => (/"type":"user"/.test(line) && !/tool_result/.test(line) ? i : -1)).filter(i => i >= 0);
  writeFileSync(file, `${lines.slice(0, users[1]).join('\n')}\n`);
  const next = estimate('changed session');
  assert.equal(next.read, false);
  assert.deepEqual(next.answer.ids, base.ids, 'the changed session leaves ids at once (E14)');
  assert.equal(reasonOf(next.answer, '99999999-0000-0000-0000-000000000000'), 'one-message', 'E12');
  base = next.answer;
});

test('E5: a changed setting changes the answer at once', () => {
  const limit = estimate('limit of 1 session', ['--sessions', '1']);
  assert.equal(limit.read, false);
  assert.equal(limit.answer.limit, 1);
  assert.equal(limit.answer.sessions, 1);
  // The newest session to analyse is read. The others past the limit are left out as over-limit (E11, E12).
  assert.deepEqual(limit.answer.ids, base.ids.slice(0, 1));
  for (const id of base.ids.slice(1)) assert.equal(reasonOf(limit.answer, id), 'over-limit', `${id}: ${JSON.stringify(limit.answer)}`);
  const model = estimate('another model', ['--intents-model', 'haiku']);
  assert.equal(model.read, false);
  assert.equal(model.answer.model, 'haiku');
  const ignore = estimate('ignore none', ['--ignore', 'none']);
  assert.equal(ignore.read, false);
  assert.deepEqual(ignore.answer.ignore, []);
  // The dashboard changes a setting in settings.json, and the next estimate has no option on the command line.
  const settingsFile = path.join(out, 'settings.json');
  const settings = JSON.parse(readFileSync(settingsFile, 'utf8'));
  writeFileSync(settingsFile, JSON.stringify({ ...settings, sessions: '1' }));
  const saved = estimate('limit of 1 in settings.json');
  assert.equal(saved.read, false);
  assert.equal(saved.answer.limit, 1);
  writeFileSync(settingsFile, JSON.stringify(settings));
  assert.deepEqual(estimate('settings back').answer, base);
});

test('E6: a new model answer in the cache changes the count at once', () => {
  // The model answer files that the estimate looked for and did not find are the files that a run with calls writes.
  const looked = JSON.parse(readFileSync(memoFile, 'utf8')).deps
    .filter(([type, file, value]) => type === 's' && value === 'none' && file.startsWith(path.join(cache, 'intents') + path.sep))
    .map(([, file]) => file);
  const file = looked.find(item => existsSync(path.join(repo, 'fixtures', 'fake-claude', `${path.basename(item).split('.')[0]}.intents.json`)));
  assert.ok(file, 'the estimate looked for an answer of a session that the fake model can answer');
  const fake = JSON.parse(readFileSync(path.join(repo, 'fixtures', 'fake-claude', `${path.basename(file).split('.')[0]}.intents.json`), 'utf8'));
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify({ result: JSON.stringify(fake.result), costUsd: 0 }));
  const next = estimate('a new model answer');
  assert.equal(next.read, false);
  assert.equal(next.answer.sessions, base.sessions - 1);
  base = next.answer;
});

test('E7: a changed context file is not read from the saved answer', () => {
  appendFileSync(path.join(project, 'CLAUDE.md'), '\nThe map data lives in `data/` and the code in `frontend/`.\n');
  const next = estimate('changed CLAUDE.md');
  assert.equal(next.read, false);
  assert.equal(estimate('nothing changed again').read, true);
});

test('E8, E9: the saved parses give the same report as an empty cache, after a session and a project file changed', () => {
  // The session reads notes/later.md, a file that the project does not have yet.
  const session = path.join(sessionsDir, '99999999-0000-0000-0000-000000000000.jsonl');
  const at = '2026-11-30T10:00:00.000Z';
  appendFileSync(session, [
    { type: 'assistant', cwd: OLD, timestamp: at, message: { content: [{ type: 'tool_use', id: 'toolu_e9', name: 'Read', input: { file_path: `${OLD}/notes/later.md` } }] } },
    { type: 'user', cwd: OLD, timestamp: at, message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_e9', content: '# Later' }] } }
  ].map(record => `${JSON.stringify(record)}\n`).join(''));
  const readOf = data => data.sessions.list.flatMap(item => item.events).find(event => event.kind === 'read' && event.path === 'notes/later.md');
  const first = reports('reports-1');
  assert.deepEqual(first.cached, first.empty);
  assert.equal(readOf(first.cached)?.inProject, false);
  // The file appears in the project. The session file does not change.
  mkdirSync(path.join(project, 'notes'), { recursive: true });
  writeFileSync(path.join(project, 'notes', 'later.md'), '# Later\n');
  const second = reports('reports-2');
  assert.deepEqual(second.cached, second.empty);
  assert.equal(readOf(second.cached).inProject, true, 'the saved parse sees the new project file');
  estimate('after the new project file');
});

test('E13: skipped is cut at its cap, keeps the newest, and says the full count', () => {
  // 35 new sessions with one message of the person, newer than each fixture session.
  const source = readFileSync(path.join(sessionsDir, '99999999-0000-0000-0000-000000000000.jsonl'), 'utf8');
  const lines = source.split('\n');
  const users = lines.map((line, i) => (/"type":"user"/.test(line) && !/tool_result/.test(line) ? i : -1)).filter(i => i >= 0);
  const head = lines.slice(0, users[1]).join('\n');
  const idsBefore = steps.at(-1).answer.ids;
  const made = [];
  for (let n = 10; n < 45; n += 1) {
    const id = `aaaaaaaa-0000-0000-0000-0000000000${n}`;
    made.push(id);
    writeFileSync(path.join(sessionsDir, `${id}.jsonl`), `${head.replace(/2026-11-\d\dT\d\d:\d\d/g, `2027-01-01T10:${n}`)}\n`);
  }
  const { answer } = estimate('35 new sessions with one message');
  assert.equal(answer.skipped.length, SKIPPED_MAX);
  assert.ok(answer.skippedTotal >= made.length + 2, JSON.stringify(answer));
  // Newest first: the 30 newest of the new sessions, and none of the old ones.
  assert.deepEqual(answer.skipped.map(item => item.id), made.slice().reverse().slice(0, SKIPPED_MAX));
  assert.ok(answer.skipped.every(item => item.reason === 'one-message'));
  assert.deepEqual(answer.ids, idsBefore, 'sessions with one message do not change ids');
});

test('E10: no model call', () => {
  assert.equal(existsSync(claudeLog), false);
  writeFileSync(path.join(artifact, 'answers.json'), `${JSON.stringify(steps, null, 2)}\n`);
});
