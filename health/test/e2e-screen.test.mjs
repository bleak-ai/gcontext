// E2E for the data and the versions of the new project screen (src/screen.mjs, src/screen-data.mjs,
// src/screen-versions.mjs): the real command on a small project with its own git repository in a temporary folder.
// No model call: the rule check answer and the test result are rows that this file writes, as a run would.
// It checks: `screen` prints every key of ScreenData; a draft changes no file of the project; a rule fix written by
// apply after an unsaved edit saves the files from before the fix first, and leaves a new version with only the fix; version-use writes exactly the files of version-diff and deletes none; the
// time, the files and the tokens of a result match the row. Artifact: out/e2e-screen/result.json.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(repo, 'bin', 'context-health.mjs');
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-screen-')));
const project = path.join(work, 'tides');
const data = path.join(work, 'data');
const home = path.join(work, 'home');
mkdirSync(home, { recursive: true });
const write = (rel, text) => { mkdirSync(path.dirname(path.join(project, rel)), { recursive: true }); writeFileSync(path.join(project, rel), text); };
write('CLAUDE.md', '# Tides\n\n- Run Python with uv run.\n- Read [the docs](docs/index.md) first.\n');
write('docs/index.md', '# Docs\n\n- [How to run](run.md)\n');
write('docs/run.md', '# Run\n\nRun the pipeline with make run.\n');
const git = (...args) => execFileSync('git', ['-C', project, ...args], { encoding: 'utf8' });
git('init', '-q');
git('add', '-A');
git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'start');

const key = `tides-${createHash('sha256').update(project).digest('hex').slice(0, 6)}`;
const outDir = path.join(data, key);
const env = { ...process.env, HOME: home, CONTEXT_HEALTH_HOME: data, GCONTEXT_DATA_DIR: path.join(work, 'gcontext'),
  CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test', 'fake-claude.mjs') };
function cmd(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', env });
  const last = result.stdout.trim().split('\n').at(-1) ?? '';
  let value = null;
  try { value = JSON.parse(last); } catch { /* no JSON */ }
  return { status: result.status, value, stderr: result.stderr };
}
const screen = () => {
  const out = cmd('screen', project);
  assert.equal(out.status, 0, out.stderr);
  return out.value;
};
// Every file of the project with its text, and the git status, to prove what changed.
function snapshot() {
  const files = {};
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      if (name === '.git') continue;
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else files[path.relative(project, full)] = readFileSync(full, 'utf8');
    }
  };
  walk(project);
  return { files, status: git('status', '--porcelain', '--untracked-files=all') };
}

// The saved answer of the rule check of one session: the rule of CLAUDE.md line 3 was broken.
const SESSION = 'a1a1a1a1-0000-0000-0000-000000000000';
mkdirSync(path.join(outDir, 'rule-check'), { recursive: true });
writeFileSync(path.join(outDir, 'rule-check', `${SESSION}.json`), JSON.stringify({ sessionId: SESSION, startedAt: '2026-11-20T10:00:00.000Z',
  key: 'fixture', at: '2026-11-21T10:00:00.000Z', model: 'sonnet', ok: true, tokens: 10, rules: [{ file: 'CLAUDE.md', line: 3,
    rule: 'Run Python with uv run', verdict: 'broken', times: 1, evidence: [{ step: 'S1', quote: 'pip install tides' }],
    why: 'The agent ran pip instead of uv run. It read the rule first.', sharper: 'Run every Python command with uv run, never pip.',
    text: '- Run Python with uv run.' }, { file: 'CLAUDE.md', line: 4, rule: 'Read the docs first', verdict: 'broken', times: 1,
    evidence: [{ step: 'S2', quote: 'cat docs/run.md' }], why: 'The agent opened run.md before the index.', sharper: 'Open docs/index.md before any other file.',
    text: '- Read [the docs](docs/index.md) first.' }] }));
writeFileSync(path.join(outDir, 'settings.json'), JSON.stringify({ root: project }));

const result = {};
const KEYS = ['name', 'root', 'key', 'project', 'intents', 'problems', 'tests', 'versions', 'map', 'score', 'sessions'];
const RULE = 'rule:CLAUDE.md:3';
const RULE4 = 'rule:CLAUDE.md:4';

const s0 = screen();
test('screen prints every key of ScreenData, and keeps the old fields', () => {
  for (const name of KEYS) assert.ok(Object.hasOwn(s0, name), name);
  for (const name of ['header', 'failing', 'working', 'watching', 'questions']) assert.ok(Object.hasOwn(s0, name), name);
  assert.deepEqual(Object.keys(s0.problems), ['open', 'fixed', 'works', 'dismissed']);
  assert.deepEqual(Object.keys(s0.tests), ['list', 'problem', 'suggest']);
  assert.deepEqual(Object.keys(s0.versions), ['list', 'inHandbook', 'changed']);
  assert.deepEqual(Object.keys(s0.score), ['value', 'label', 'checkedAt', 'goals', 'parts', 'sessions', 'recheck', 'actions', 'change']);
  for (const name of ['entries', 'files', 'links', 'now']) assert.ok(Object.hasOwn(s0.map, name), name);
  assert.deepEqual(Object.keys(s0.sessions), ['list', 'you', 'agents']);
  assert.equal(s0.intents.status, 'not-analysed');
  const problem = s0.problems.open.find(item => item.id === RULE);
  assert.ok(problem, 'the broken rule is a problem');
  assert.equal(problem.type, 'not-followed');
  assert.equal(problem.title, 'The agent ran pip instead of uv run');
  assert.equal(problem.where, 'CLAUDE.md, line 3');
  assert.deepEqual(problem.files, ['CLAUDE.md']);
  assert.equal(problem.rule, 'Run Python with uv run.');
  assert.equal(problem.fix.how, 'diff');
  assert.equal(problem.fix.same, false);
  assert.equal(problem.newestAt, '2026-11-20T10:00:00.000Z');
  assert.equal(s0.versions.list.length, 0);
  assert.equal(s0.versions.changed, true);
  result.screen = { keys: Object.keys(s0), problem };
});

// A draft with the rule fix. The files of the project must not change.
const before = snapshot();
const draft = cmd('version-new', project, '--name=Draft with the rule', `--fix=${RULE}`);
const afterDraft = snapshot();
const s1 = screen();
const draftId = draft.value?.versionId;

test('a draft saves a version and changes no file of the project', () => {
  assert.equal(draft.status, 0, draft.stderr);
  assert.ok(draftId);
  assert.deepEqual(afterDraft, before);
  assert.equal(s1.versions.list.length, 2, 'the files now were saved first, then the draft');
  const row = s1.versions.list.find(item => item.id === draftId);
  assert.equal(row.draft, true);
  assert.equal(row.name, 'Draft with the rule');
  assert.deepEqual(row.fixes.map(fix => fix.id), [RULE]);
  assert.deepEqual(row.changes, [{ path: 'CLAUDE.md', kind: 'edited', add: 1, rm: 1 }]);
  const base = s1.versions.list.find(item => item.id !== draftId);
  assert.match(base.name, /^Version of \d{1,2} [A-Z][a-z]{2}/);
  assert.equal(row.parentId, base.id);
  assert.equal(s1.versions.inHandbook, base.id);
  assert.equal(s1.versions.changed, false);
  result.draft = row;
});

// Each command runs here, in order. The tests below only look at the answers.
const draftDiff = cmd('version-diff', project, '--a=handbook', `--b=${draftId}`);
const draftMap = cmd('version-map', project, `--version=${draftId}`);

test('version-diff and version-map of the draft', () => {
  const diff = draftDiff;
  assert.equal(diff.status, 0, diff.stderr);
  assert.deepEqual(diff.value, { changes: [{ path: 'CLAUDE.md', kind: 'edited', add: 1, rm: 1 }], stays: [] });
  const map = draftMap;
  assert.equal(map.status, 0, map.stderr);
  assert.deepEqual(map.value.entries, ['CLAUDE.md']);
  assert.deepEqual(map.value.files.map(file => file.path).sort(), ['CLAUDE.md', 'docs/index.md', 'docs/run.md']);
});

// A test, and one saved result of it on the draft, as a run writes it.
const added = cmd('question-add', project, '--question=Which file says how to run the pipeline?', '--expected-file=docs/run.md', '--intent=r1');
const db = new DatabaseSync(path.join(outDir, 'map-versions', 'versions.sqlite'));
const question = db.prepare('SELECT id, question, metadata FROM questions').get();
const meta = JSON.parse(question.metadata);
// The revision of a question graded by file, as ui/map-versions.mjs counts it.
const questionRevision = createHash('sha256').update(JSON.stringify([question.question, meta.grading, meta.expectedFile])).digest('hex');
const version = db.prepare('SELECT revision, snapshot FROM versions WHERE id = ?').get(draftId);
const row = { status: 'found', answer: 'Run the pipeline with make run.', source: 'docs/run.md', method: 'context-health-map-benchmark-source-v1',
  elapsedMs: 12345, lookups: 2, steps: [{ action: 'read', path: 'docs/index.md', offset: 0, route: 'link' }, { action: 'search', query: 'run' },
    { action: 'read', path: 'docs/run.md', offset: 0, route: 'link' }], evidence: {}, versionId: draftId, questionId: question.id,
  measuredAt: '2026-12-05T10:00:00.000Z', revision: version.revision, questionRevision };
db.prepare('INSERT INTO results (versionId, questionId, data) VALUES (?, ?, ?)').run(draftId, question.id, JSON.stringify(row));
db.close();
const s2 = screen();

test('time, files and tokens of a result match the saved row', () => {
  assert.equal(added.status, 0, added.stderr);
  assert.equal(JSON.parse(question.metadata).recurringId, 'r1');
  const testRow = s2.tests.list[0];
  assert.equal(testRow.intentId, 'r1');
  assert.equal(testRow.expectedFile, 'docs/run.md');
  assert.deepEqual(Object.keys(testRow.results), [draftId]);
  const saved = JSON.parse(version.snapshot);
  const text = rel => saved.files.find(file => file.path === rel).text;
  const expected = ['CLAUDE.md', 'docs/index.md', 'docs/run.md'].map(rel => ({ path: rel, tokens: Math.round(text(rel).length / 4) }));
  const got = testRow.results[draftId];
  assert.equal(got.verdict, 'found');
  assert.equal(got.seconds, 12.3);
  assert.deepEqual(got.files, expected);
  assert.equal(got.tokens, expected.reduce((sum, file) => sum + file.tokens, 0));
  assert.equal(got.citedFile, 'docs/run.md');
  assert.equal(got.at, '2026-12-05T10:00:00.000Z');
  result.test = testRow;
});

// Write the fix of the other rule, after an edit that no version holds: the edit is saved first as its own version,
// the fix version holds only the fix, the problem is fixed and waits.
write('docs/run.md', '# Run\n\nRun the pipeline with make run.\nAn edit of the owner.\n');
const s2problem = s2.problems.open.find(item => item.id === RULE4);
const applied = cmd('apply', project, '--id', RULE4, `--shown=${s2problem.fix.diff}`);
const claudeAfterApply = readFileSync(path.join(project, 'CLAUDE.md'), 'utf8');
const s3 = screen();

test('a rule fix written by apply leaves a new version with the fix', () => {
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(claudeAfterApply, /^- Open docs\/index\.md before any other file\.$/m);
  assert.equal(s3.versions.list.length, 4, 'the files from before the fix, then the fix');
  const made = s3.versions.list.find(item => item.id === applied.value.applied.versionId);
  assert.ok(made, 'the new version is in the list');
  const parent = s3.versions.list.find(item => item.id === made.parentId);
  assert.ok(parent && parent.id !== s2.versions.inHandbook, 'the parent is the new version of the files from before the fix');
  assert.deepEqual(parent.changes.map(change => change.path), ['docs/run.md'], 'the edit of the owner is in the parent, not in the fix');
  assert.deepEqual(made.fixes, [{ id: RULE4, name: s2problem.fixName }]);
  assert.equal(made.draft, false);
  assert.deepEqual(made.changes, [{ path: 'CLAUDE.md', kind: 'edited', add: 1, rm: 1 }]);
  assert.ok(!s3.problems.open.some(item => item.id === RULE4));
  assert.ok(s3.problems.fixed.some(item => item.id === RULE4));
  assert.equal(s3.versions.inHandbook, made.id);
  result.applied = made;
});

// Use the draft: a new file and a changed index in the project first. The new file must stay.
write('docs/extra.md', '# Extra\n\nMore.\n');
write('docs/index.md', '# Docs\n\n- [How to run](run.md)\n- [Extra](extra.md)\n');
const diff = cmd('version-diff', project, '--a=handbook', `--b=${draftId}`).value;
const wrong = cmd('version-use', project, `--version=${draftId}`, '--file', 'docs/run.md');
const beforeUse = snapshot();
const written = diff.changes.filter(change => change.kind !== 'removed').map(change => change.path);
const used = cmd('version-use', project, `--version=${draftId}`, ...written.flatMap(file => ['--file', file]));
const afterUse = snapshot();
const s4 = screen();

test('version-use writes exactly the files of version-diff and deletes none', () => {
  assert.deepEqual(diff.changes, [{ path: 'CLAUDE.md', kind: 'edited', add: 2, rm: 2 }, { path: 'docs/extra.md', kind: 'removed', add: 0, rm: 3 },
    { path: 'docs/index.md', kind: 'edited', add: 0, rm: 1 }, { path: 'docs/run.md', kind: 'edited', add: 0, rm: 1 }]);
  assert.deepEqual(diff.stays, ['docs/extra.md']);
  assert.equal(wrong.status, 1);
  assert.match(wrong.value.error, /changed since the page showed them/);
  assert.equal(used.status, 0, used.stderr);
  assert.deepEqual(used.value.written, written);
  assert.deepEqual(used.value.stays, ['docs/extra.md']);
  assert.ok(used.value.savedAs, 'the files now were saved first');
  const changed = Object.keys(afterUse.files).filter(rel => afterUse.files[rel] !== beforeUse.files[rel]);
  assert.deepEqual(changed, written);
  assert.ok(existsSync(path.join(project, 'docs/extra.md')));
  assert.equal(s4.versions.list.find(item => item.id === draftId).draft, false);
  assert.equal(s4.versions.list.length, 5);
  result.use = { diff, used: used.value };
});

test('artifact', () => {
  const out = path.join(repo, 'out', 'e2e-screen');
  mkdirSync(out, { recursive: true });
  const clean = value => JSON.parse(JSON.stringify(value).split(work).join('<work>'));
  writeFileSync(path.join(out, 'result.json'), `${JSON.stringify(clean(result), null, 2)}\n`);
});
