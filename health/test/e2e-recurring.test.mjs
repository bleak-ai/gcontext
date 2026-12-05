// E2E for the recurring intents step (src/recurring.mjs): the real command on a small project in a temporary folder,
// with session files that this test writes, and the fake claude binary test/fake-claude.mjs. No real model call.
// The ways the step can fail, written before the code. Each test names its cases.
//   F1  Fewer than 2 moments: no call, status not-needed, an empty list.
//   F2  No saved answer and calls are not allowed: status not-analysed, an empty list, and the call counts as pending.
//   F3  The answer is not JSON or has no intents list: one retry, then status failed, an empty list.
//   F4  A moment number that does not exist, or one moment in two intents: a bad answer (retry, then failed).
//   F5  An intent whose moments come from one session only: code drops it.
//   F6  A home that is not in Files: code drops that home and adds a note.
//   F7  An old id used twice: the second one becomes new. An unknown id: new.
//   F8  An old intent that the answer does not name: status gone, kept only in the state file.
//   F9  The input is above INPUT_LIMIT: status failed with the reason, no call.
//   F10 A run with no new moment makes 0 calls, also after the answer changed the list, and also with a new file.
//   F11 A name or meaning with a dash or too many words: code cuts the words, puts a comma for the dash, adds a note.
//   F12 An old saved session parse with no agent field: the session is parsed again.
// Also: a read moment counts the sessions that an agent started (3 headless files), start files are no moment, and
// `context-health screen` prints the intents. Artifact: out/e2e-recurring/result.json.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(repo, 'bin', 'context-health.mjs');
const fake = path.join(repo, 'test', 'fake-claude.mjs');
const DASH = '\u2014';

const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-recurring-')));
const project = path.join(work, 'tides');
const files = {
  'CLAUDE.md': '# Tides\n\nRead [the docs](docs/index.md) first.\n',
  'docs/index.md': '# Docs\n\n- [How to run](run.md)\n',
  'docs/run.md': '# Run\n\nRun the pipeline with make.\n',
  'pipeline/README.md': '# Pipeline\n\nThe pipeline reads the tide tables.\n',
  'pipeline/METHOD.md': '# Method\n\nThe sources and the steps.\n',
  'src/app.py': 'print("tides")\n'
};
for (const [name, text] of Object.entries(files)) {
  mkdirSync(path.dirname(path.join(project, name)), { recursive: true });
  writeFileSync(path.join(project, name), text);
}
const git = (...args) => execFileSync('git', ['-C', project, ...args], { encoding: 'utf8' });
git('init', '-q');
git('add', '-A');
git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'start');

const encode = folder => folder.replace(/[^A-Za-z0-9]/g, '-');
const id = n => `${String(n).padStart(8, '0')}-0000-0000-0000-000000000000`;
const [U1, U2, U3, U4, U5, H1, H2, H3, B1, B2] = [0xa1, 0xa2, 0xa3, 0xa4, 0xa5, 0xb1, 0xb2, 0xb3, 0xc1, 0xc2].map(n => id(n.toString(16)));

// One session file. items: { user }, { agent }, { read: <project path> }.
function writeSession(home, sessionId, start, items, { headless = false } = {}) {
  const dir = path.join(home, 'projects', encode(project));
  mkdirSync(dir, { recursive: true });
  const base = { isSidechain: false, userType: 'external', cwd: project, sessionId, version: '2.1.300', gitBranch: 'main', entrypoint: headless ? 'sdk-cli' : 'cli' };
  let k = 0;
  const rec = extra => { k += 1; return { ...base, uuid: `${sessionId.slice(0, 8)}-${k}`, timestamp: new Date(Date.parse(start) + k * 1000).toISOString(), ...extra }; };
  const usage = { input_tokens: 1, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 1 };
  const records = [];
  for (const item of items) {
    if (item.user != null) records.push(rec({ type: 'user', message: { role: 'user', content: item.user }, promptSource: 'typed', origin: { kind: 'human' } }));
    if (item.agent != null) records.push(rec({ type: 'assistant', message: { id: `msg_${k}`, role: 'assistant', model: 'claude-test', content: [{ type: 'text', text: item.agent }], usage } }));
    if (item.read != null) {
      const toolId = `toolu_${sessionId.slice(0, 8)}_${k}`;
      records.push(rec({ type: 'assistant', message: { id: `msg_${k}`, role: 'assistant', model: 'claude-test',
        content: [{ type: 'tool_use', id: toolId, name: 'Read', input: { file_path: path.join(project, item.read) } }], usage } }));
      records.push(rec({ type: 'user', message: { role: 'user', content: [{ tool_use_id: toolId, type: 'tool_result', content: files[item.read] ?? 'text' }] } }));
    }
  }
  writeFileSync(path.join(dir, `${sessionId}.jsonl`), `${records.map(record => JSON.stringify(record)).join('\n')}\n`);
}

// The fake answers of this test: step 4 per session, and the recurring answer of each phase.
const answers = path.join(work, 'answers');
mkdirSync(answers, { recursive: true });
const answer = (name, result) => writeFileSync(path.join(answers, name), JSON.stringify({ result, total_cost_usd: 0.01 }));
const fix = (message, quote, text) => ({ message, quote, text, cause: 'missing-context' });

const homeA = path.join(work, 'home-a');
writeSession(homeA, U1, '2026-11-20T10:00:00.000Z', [
  { user: 'How do I run the pipeline here?' }, { read: 'pipeline/README.md' }, { agent: 'I run it with pip.' },
  { user: 'No, always use uv run for Python, never pip.' }, { agent: 'Done.' }, { user: 'Thanks, that works.' }]);
answer(`${U1}.intents.json`, { intents: [{ start: 1, goal: 'Know how to run the pipeline', corrections: [fix(2, 'always use uv run for Python, never pip', 'Python runs with uv run')] }] });
writeSession(homeA, U2, '2026-11-22T10:00:00.000Z', [
  { user: 'Run the pipeline for Madrid.' }, { read: 'pipeline/README.md' }, { agent: 'Running python.' },
  { user: 'Use uv run, not python directly.' }, { agent: 'Done.' }, { user: 'Where does the output go?' }, { agent: 'To data/.' }]);
answer(`${U2}.intents.json`, { intents: [
  { start: 1, goal: 'Run the pipeline for Madrid', corrections: [fix(2, 'Use uv run, not python directly', 'Python runs with uv run')] },
  { start: 3, goal: 'Know where the output of the pipeline goes', corrections: [] }] });
writeSession(homeA, U3, '2026-11-24T10:00:00.000Z', [
  { user: 'What does METHOD.md say about sources?' }, { read: 'pipeline/METHOD.md' }, { agent: 'Any source.' },
  { user: 'No, sources are only public records.' }, { agent: 'Noted.' }, { user: 'Good.' }]);
answer(`${U3}.intents.json`, { intents: [{ start: 1, goal: 'Know which sources the pipeline uses', corrections: [fix(2, 'sources are only public records', 'The pipeline uses public records only')] }] });
for (const [n, sessionId] of [H1, H2, H3].entries()) {
  writeSession(homeA, sessionId, `2026-11-2${5 + n}T10:00:00.000Z`, [
    { user: 'Work in this repo as the implementer. Read docs/index.md first.' },
    { read: 'CLAUDE.md' }, { read: 'pipeline/METHOD.md' }, { read: 'src/app.py' }, { agent: 'Done.' }], { headless: true });
}

const log = path.join(work, 'calls.jsonl');
writeFileSync(log, '');
const allCalls = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line));
const recurringCalls = () => allCalls().filter(call => call.stdin.startsWith('context-health recurring-intents '));
const cacheA = path.join(work, 'cache-a');
const dataDir = path.join(work, 'data');

function run({ home = homeA, cache = cacheA, calls = true, out = path.join(work, `out-${Math.random().toString(36).slice(2)}`), save = false }) {
  const args = [cli, project, '--claude-settings-home', home, '--cache', cache, '--no-open', '--ignore', 'none', calls ? '--intents' : '--no-calls'];
  if (!save) args.push('--out', out, '--no-save');
  const before = recurringCalls().length;
  const result = spawnSync('node', args, { encoding: 'utf8', env: { ...process.env, CONTEXT_HEALTH_CLAUDE_BIN: fake, CONTEXT_HEALTH_FAKE_LOG: log,
    CONTEXT_HEALTH_FAKE_ANSWERS: answers, CONTEXT_HEALTH_HOME: dataDir } });
  const file = save ? null : path.join(out, 'report.json');
  const report = file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  return { status: result.status, stderr: result.stderr, stdout: result.stdout, report, calls: recurringCalls().length - before, input: recurringCalls().at(-1)?.stdin ?? null };
}

// The moment numbers of the last input, found by a piece of their line.
function numbers(input) {
  const lines = input.split('\n').filter(line => /^\d+\. /.test(line));
  return piece => {
    const line = lines.find(item => item.includes(piece));
    assert.ok(line, `no moment line with "${piece}" in:\n${lines.join('\n')}`);
    return Number(line.split('.')[0]);
  };
}
const ids = report => report.recurring.list.map(item => item.id);
const result = { cases: {} };
const state = () => JSON.parse(readFileSync(path.join(cacheA, 'recurring', 'state.json'), 'utf8'));

// F3: a failed call, then a text that is not JSON, then a first good answer, then the same run again.
writeFileSync(path.join(answers, 'recurring-intents.json'), JSON.stringify({ exit: 1, stderr: 'fake failure' }));
const r0 = run({});
answer('recurring-intents.json', 'this is not json');
const r0b = run({});
const m = numbers(r0b.input);
const firstAnswer = {
  project: 'A pipeline that reads tide tables.',
  intents: [
    { id: 'new', name: 'How to run Python here', meaning: 'Python runs with uv run, never pip.', group: 'know-how',
      moments: [m('always use uv run'), m('Use uv run, not python'), m('Know how to run the pipeline')], change: [m('Use uv run, not python')], home: ['docs/run.md'] },
    { id: 'new', name: 'Which sources the pipeline uses', meaning: 'Only public records.', group: 'knowledge',
      moments: [m('only public records'), m('Know which sources'), m('read: pipeline/METHOD.md')], change: [], home: ['pipeline/METHOD.md', 'docs/nope.md'] },
    { id: 'new', name: `What the app does ${DASH} and all of its many small parts here`, meaning: 'It prints the tides.', group: 'knowledge',
      moments: [m('read: src/app.py')], change: [], home: [] },
    { id: 'new', name: 'Where the output goes', meaning: 'To data.', group: 'knowledge', moments: [m('Know where the output')], change: [], home: [] }
  ]
};
answer('recurring-intents.json', firstAnswer);
const r1 = run({});
const r2 = run({});
// A new file and no new moment: still no call.
writeFileSync(path.join(project, 'docs', 'notes.md'), '# Notes\n\nMore notes.\n');
git('add', '-A');
const r2b = run({});

test('F3: a failed call and a text that is not JSON: one retry each, status failed, an empty list', () => {
  for (const item of [r0, r0b]) {
    assert.equal(item.calls, 2);
    assert.equal(item.report.recurring.status, 'failed');
    assert.deepEqual(item.report.recurring.list, []);
  }
  assert.match(r0b.report.recurring.reason, /bad answer/);
  result.cases.F3 = { calls: [r0.calls, r0b.calls], status: r0b.report.recurring.status, reason: r0b.report.recurring.reason };
});

test('read moments: agent sessions count, start files do not, and the input names the run', () => {
  const first = r1.input.split('\n')[0];
  assert.match(first, /^context-health recurring-intents recurring-intents-v1 session run-[0-9a-f]{12}$/);
  assert.match(r1.input, /read: pipeline\/METHOD\.md \(4 sessions\)/);
  assert.match(r1.input, /read: src\/app\.py \(3 sessions\)/);
  assert.doesNotMatch(r1.input, /read: CLAUDE\.md/);
  assert.doesNotMatch(r1.input, /read: pipeline\/README\.md/);
  assert.equal(r1.report.sessions.agents.length, 3);
  assert.deepEqual(r1.report.sessions.agents[0].reads, ['CLAUDE.md', 'pipeline/METHOD.md', 'src/app.py']);
  assert.match(r1.report.sessions.agents[0].first, /^Work in this repo/);
  assert.equal(r1.report.sessions.list.length, 3);
  result.input = r1.input;
  result.agents = r1.report.sessions.agents;
});

test('F5, F6, F11: the first good answer', () => {
  const rec = r1.report.recurring;
  assert.equal(r1.calls, 1);
  assert.equal(rec.status, 'ok');
  assert.equal(rec.project, 'A pipeline that reads tide tables.');
  assert.deepEqual(ids(r1.report), ['r1', 'r2', 'r3']);
  assert.ok(rec.list.every(item => item.status === 'new'));
  // F5: "Where the output goes" comes from one session.
  assert.ok(!rec.list.some(item => item.name === 'Where the output goes'));
  assert.ok(rec.notes.some(note => /one session/.test(note)));
  // F6
  const sources = rec.list.find(item => item.id === 'r2');
  assert.deepEqual(sources.homes.map(home => home.path), ['pipeline/METHOD.md']);
  assert.ok(rec.notes.some(note => /docs\/nope\.md/.test(note)));
  assert.equal(sources.sessions.length, 4);
  // F11
  const app = rec.list.find(item => item.id === 'r3');
  assert.ok(!app.name.includes(DASH));
  assert.ok(app.name.split(' ').length <= 8);
  assert.ok(rec.notes.some(note => /Cut the name/.test(note)));
  // Moments: oldest first, with their quotes and dates. A read moment counts its sessions.
  const run1 = rec.list.find(item => item.id === 'r1');
  assert.equal(run1.group, 'know-how');
  assert.equal(run1.moments[0].kind, 'explained');
  assert.equal(run1.moments[0].quote, 'always use uv run for Python, never pip');
  assert.ok(run1.moments.every((item, k, list) => !k || (list[k - 1].at ?? '') <= (item.at ?? '')));
  assert.equal(run1.changedAt.length, 1);
  const read = sources.moments.find(item => item.kind === 'read');
  assert.equal(read.path, 'pipeline/METHOD.md');
  assert.equal(read.sessions, 4);
  assert.equal(read.sessionId, null);
  result.firstRun = rec;
});

test('F10: a run with no new moment makes no call, also with a new file', () => {
  assert.equal(r2.calls, 0);
  assert.equal(r2b.calls, 0);
  assert.deepEqual(ids(r2b.report), ['r1', 'r2', 'r3']);
  assert.deepEqual(ids(r2.report), ['r1', 'r2', 'r3']);
  assert.equal(r2.report.recurring.status, 'ok');
  result.cases.F10 = { calls: r2.calls };
});

// F7, F8: one more session, and an answer that reuses r1 twice, names an unknown id, and leaves r2 out.
writeSession(homeA, U4, '2026-11-28T10:00:00.000Z', [
  { user: 'Run the tests.' }, { agent: 'With python.' }, { user: 'No, with uv run inside the venv.' }, { agent: 'Done.' }, { user: 'Ok.' }]);
answer(`${U4}.intents.json`, { intents: [{ start: 1, goal: 'Run the tests', corrections: [fix(2, 'with uv run inside the venv', 'Tests run with uv run in the venv')] }] });
answer('recurring-intents.json', 'not json');
const r3probe = run({});
const m3 = numbers(r3probe.input);
answer('recurring-intents.json', {
  project: 'A pipeline that reads tide tables.',
  intents: [
    { id: 'r1', name: 'How to run Python here', meaning: 'Python runs with uv run inside the venv.', group: 'know-how',
      moments: [m3('always use uv run'), m3('Use uv run, not python'), m3('inside the venv')], change: [m3('inside the venv')], home: ['docs/run.md'] },
    { id: 'r1', name: 'What the pipeline needs to know', meaning: 'How to run it and its sources.', group: 'knowledge',
      moments: [m3('Know how to run the pipeline'), m3('Know which sources')], change: [], home: [] },
    { id: 'r77', name: 'Which records are allowed', meaning: 'Only public records.', group: 'knowledge',
      moments: [m3('only public records'), m3('read: pipeline/METHOD.md')], change: [], home: [] },
    { id: 'r3', name: 'What the app does, and all of its', meaning: 'It prints the tides.', group: 'knowledge',
      moments: [m3('read: src/app.py')], change: [], home: [] }
  ]
});
const r3 = run({});

test('F7, F8: ids stay, a second use of an old id and an unknown id become new, a missing old intent is gone', () => {
  const rec = r3.report.recurring;
  assert.equal(r3.calls, 1);
  assert.match(r3.input, /^Intents of the last run: 3$/m);
  assert.match(r3.input, /^r1\. How to run Python here: Python runs with uv run, never pip\.$/m);
  assert.deepEqual(ids(r3.report), ['r1', 'r4', 'r5', 'r3']);
  assert.deepEqual(rec.list.map(item => item.status), ['changed', 'new', 'new', 'same']);
  assert.ok(!ids(r3.report).includes('r2'));
  const saved = state();
  assert.equal(saved.next, 6);
  assert.ok(saved.history.some(entry => entry.id === 'r2' && entry.status === 'gone'));
  result.cases.F7 = ids(r3.report);
  result.cases.F8 = saved.history.filter(entry => entry.status === 'gone');
});

// F4: a bad moment number, then one moment in two intents. Each in a new cache, so no saved state answers.
const cacheB = path.join(work, 'cache-b');
answer('recurring-intents.json', { project: null, intents: [{ id: 'new', name: 'Bad', meaning: 'Bad.', group: 'knowledge', moments: [999], change: [], home: [] }] });
const r4a = run({ cache: cacheB });
answer('recurring-intents.json', { project: null, intents: [
  { id: 'new', name: 'A', meaning: 'A.', group: 'knowledge', moments: [1, 2], change: [], home: [] },
  { id: 'new', name: 'B', meaning: 'B.', group: 'knowledge', moments: [2, 3], change: [], home: [] }] });
const r4b = run({ cache: cacheB });

test('F4: an unknown moment or a moment in two intents is a bad answer', () => {
  for (const item of [r4a, r4b]) {
    assert.equal(item.calls, 2);
    assert.equal(item.report.recurring.status, 'failed');
    assert.deepEqual(item.report.recurring.list, []);
  }
  assert.match(r4a.report.recurring.reason, /moment 999/);
  assert.match(r4b.report.recurring.reason, /two intents/);
  result.cases.F4 = [r4a.report.recurring.reason, r4b.report.recurring.reason];
});

// F2: the saved answers of step 4, but no saved recurring answer, and no calls.
const cacheC = path.join(work, 'cache-c');
cpSync(cacheA, cacheC, { recursive: true, filter: source => !source.includes(`${path.sep}recurring`) });
const r5 = run({ cache: cacheC, calls: false });
const r5saved = run({ calls: false });

test('F2: no saved answer and no calls: not-analysed, and the call is pending', () => {
  assert.equal(r5.calls, 0);
  assert.equal(r5.report.recurring.status, 'not-analysed');
  assert.deepEqual(r5.report.recurring.list, []);
  assert.equal(r5saved.report.recurring.status, 'ok');
  assert.equal(r5.report.analysis.pending.total - r5saved.report.analysis.pending.total, 1);
  result.cases.F2 = { status: r5.report.recurring.status, pending: [r5.report.analysis.pending.total, r5saved.report.analysis.pending.total] };
});

// F1: one session with one moment.
const homeB = path.join(work, 'home-b');
writeSession(homeB, U5, '2026-11-29T10:00:00.000Z', [{ user: 'Fix the title.' }, { agent: 'Done.' }, { user: 'No, titles are short.' }, { agent: 'Ok.' }]);
answer(`${U5}.intents.json`, { intents: [{ start: 1, goal: 'Fix the title', corrections: [fix(2, 'titles are short', 'Titles are short')] }] });
const r6 = run({ home: homeB, cache: path.join(work, 'cache-f1') });

test('F1: fewer than 2 moments: no call, not-needed', () => {
  assert.equal(r6.status, 0, r6.stderr);
  assert.equal(r6.calls, 0);
  assert.equal(r6.report.recurring.status, 'not-needed');
  assert.deepEqual(r6.report.recurring.list, []);
  result.cases.F1 = { status: r6.report.recurring.status };
});

// F9: two long sessions with 260 corrections each.
const homeD = path.join(work, 'home-d');
for (const sessionId of [B1, B2]) {
  const items = [];
  for (let k = 1; k <= 262; k++) items.push({ user: `Step ${k}.` }, { agent: 'ok' });
  writeSession(homeD, sessionId, sessionId === B1 ? '2026-11-10T10:00:00.000Z' : '2026-11-11T10:00:00.000Z', items);
  const corrections = Array.from({ length: 260 }, (_, k) => fix(k + 2, `quote ${k} ${'q'.repeat(300)}`, `text ${k} ${'t'.repeat(300)}`));
  answer(`${sessionId}.intents.json`, { intents: [{ start: 1, goal: 'Do many steps', corrections }] });
}
const r7 = run({ home: homeD, cache: path.join(work, 'cache-f9') });

test('F9: an input above the limit: failed with the reason, no call', () => {
  assert.equal(r7.calls, 0);
  assert.equal(r7.report.recurring.status, 'failed');
  assert.match(r7.report.recurring.reason, /above \d+ characters/);
  result.cases.F9 = { reason: r7.report.recurring.reason };
});

// F12: a saved parse of an agent session with no agent field (as an older version wrote it) is parsed again.
const sessionsDir = path.join(cacheA, 'sessions');
const savedFile = readdirSync(sessionsDir).find(name => name.startsWith(H1));
const [header, body] = readFileSync(path.join(sessionsDir, savedFile), 'utf8').split('\n');
const old = JSON.parse(body);
delete old.agent;
writeFileSync(path.join(sessionsDir, savedFile), `${header}\n${JSON.stringify(old)}\n`);
const r8 = run({ calls: false });

test('F12: a saved parse with no agent field is parsed again', () => {
  assert.equal(r8.report.sessions.agents.length, 3);
  assert.ok(r8.report.sessions.agents.some(item => item.sessionId === H1 && item.reads.length === 3));
  assert.equal(r8.calls, 0);
  assert.equal(r8.report.recurring.status, 'ok');
  result.cases.F12 = { agents: r8.report.sessions.agents.length };
});

// The screen: a saved run in the data folder, then `context-health screen`.
const r9 = run({ calls: false, save: true });
const screenOut = spawnSync('node', [cli, 'screen', project], { encoding: 'utf8', env: { ...process.env, CONTEXT_HEALTH_HOME: dataDir, CONTEXT_HEALTH_CLAUDE_BIN: fake } });

test('screen prints the intents and the project line', () => {
  assert.equal(r9.status, 0, r9.stderr);
  assert.equal(screenOut.status, 0, screenOut.stderr);
  const screen = JSON.parse(screenOut.stdout.trim().split('\n').at(-1));
  assert.equal(screen.intents.status, 'ok');
  assert.deepEqual(screen.intents.list.map(item => item.id), ['r1', 'r4', 'r5', 'r3']);
  assert.equal(screen.project, 'A pipeline that reads tide tables.');
  const first = screen.intents.list.find(item => item.id === 'r1');
  assert.equal(first.sessions, 3);
  assert.equal(typeof first.verdict, 'string');
  result.screen = { project: screen.project, intents: screen.intents };
});

test('artifact', () => {
  const out = path.join(repo, 'out', 'e2e-recurring');
  mkdirSync(out, { recursive: true });
  const clean = value => JSON.parse(JSON.stringify(value).split(work).join('<work>'));
  writeFileSync(path.join(out, 'result.json'), `${JSON.stringify(clean(result), null, 2)}\n`);
});
