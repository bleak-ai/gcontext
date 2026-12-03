// E2E for --read-only: a free fresh report from the saved model answers and the files of today, for the "Check the
// files again" action of the gcontext Dashboard. That action must never change the data of the user.
// It runs the real command on a git copy of fixtures/indoeuromap with a copy of fixtures/claude-settings-home. The
// saved report is made first by a normal run with the fake binary test/fake-claude.mjs in place of claude (no real
// model call), with --sessions 2 (the fixture has 2 sessions to analyse). Then the project moves on: a file that a saved
// fix names is moved out of the project, two newer sessions come (with no saved answer), and a new commit comes before
// the analysed sessions (so the proof needs a commit that the cache does not have).
//
// The ways it can fail (written before the code):
// R1  The run writes, changes or renames a file in the data folder: settings.json, history.json, summary.json,
//     report.json, report.html, fix-outcome.json, or the move of an old report folder.
// R2  The run writes, changes or removes a file in the cache: the parse of a new session (also from a worker thread),
//     the prune of old parses, the files of a new commit for the proof, the estimate memo, a model answer.
// R3  The run makes a model call, or it asks a question.
// R4  The run does not use the saved model answers: no analysed session, no fix.
// R5  The run does not use the saved options of the project (old path, settings home, ignore), so it reads other sessions.
// R6  The fresh fixes are not the fixes of a normal local run with the same answers and the files of today.
// R7  A saved fix that names a file that is gone today is still in the fresh report as the same fix.
// R8  A fresh fix does not say which saved fix it is (since, savedId), or a saved fix that is gone is not listed with
//     the files that no longer exist.
// R9  A combination that makes no sense runs: --yes, --intents, fix, ui, --estimate, no --out, --out in the data
//     folder or in the cache folder, also when --out reaches the data folder through a link.
// R10 The report goes somewhere else than --out.
// R11 The files of the new commit stay in --out after the run, or they go to the system temporary folder (the caller
//     removes only --out).
// R12 The newer sessions push the sessions of the saved report out of the newest N, so the fresh report analyses
//     sessions with no answer and loses its score and its fixes.
// R13 A fix that asks to create a file is shown as "a file it names is gone": the `root` fix of a project with no
//     start file (its target is the new start file), each fix whose target is the start file that is not there yet,
//     the index file that a folder fix asks to write. A saved fix of that kind is counted as gone for that reason.
// R14 The test leaves its work folder in the system temporary folder (megabytes for each run).
// R16 A session of the saved report that went on after the report (its text grew) has no saved answer for its text of
//     today. The run leaves it out, its needs leave the fresh report, and the saved fixes that rest on it are counted
//     as gone (the Dashboard says "done or moved" when nothing was done).
// R17 A session of the saved report that the run can not analyse at all is not named, so a caller can not tell a gone
//     fix that rests on it from a fix that is done (readOnly.droppedSessions, gone[].unchecked).
// R18 After a change of the files, the saved check of the corrections no longer fits its input. Each correction is then
//     not-checked, counts as a missing need and becomes a new typed rule fix, also a fact that the saved check called
//     a task fact.
// R19 Two one-source fixes of one target match each other (they have no files, so each pair "shares" no file), and the
//     match takes the first fitting saved fix in list order, not the one with the most files in common.
// Artifact: out/e2e-read-only/ with the fresh report.json and report.html, and check.json (the files of the data
// folder before and after, the saved and the fresh fixes, and their match).
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { projectKey } from '../src/data-folder.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cli = path.join(repo, 'bin', 'context-health.mjs');
const OLD = '/Users/example/projects/indoeuromap';
const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-read-only-test-')));
// R14: the work folder goes at the end, also when a test fails.
test.after(() => rmSync(work, { recursive: true, force: true }));
const project = path.join(work, 'indoeuromap');
cpSync(path.join(repo, 'fixtures', 'indoeuromap'), project, { recursive: true });
const git = (args, date) => execFileSync('git', ['-C', project, ...args], { env: { ...process.env, ...(date ? { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } : {}) } });
git(['init', '-q']);
git(['add', '-A']);
git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'first'], '2026-11-01T00:00:00Z');
const settingsHome = path.join(work, 'claude-settings-home');
cpSync(path.join(repo, 'fixtures', 'claude-settings-home'), settingsHome, { recursive: true });
const sessionsDir = path.join(settingsHome, 'projects', '-Users-example-projects-indoeuromap');
const dataRoot = path.join(work, 'health');
const savedDir = path.join(dataRoot, projectKey(project));
const cacheDir = path.join(dataRoot, '.cache', projectKey(project));
const tmp = path.join(work, 'tmp');
mkdirSync(tmp);
const claudeLog = path.join(work, 'claude.log');
const artifact = path.join(repo, 'out', 'e2e-read-only');
mkdirSync(artifact, { recursive: true });

const env = { ...process.env, CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test', 'fake-claude.mjs'), CONTEXT_HEALTH_FAKE_LOG: claudeLog,
  CONTEXT_HEALTH_HOME: dataRoot, GCONTEXT_DATA_DIR: path.join(work, 'gcontext'), TMPDIR: tmp };
delete env.CONTEXT_HEALTH_ASK;
const cmd = (args, extra = {}) => spawnSync(process.execPath, [cli, ...args], { env: { ...env, ...extra }, encoding: 'utf8', input: 'y\n' });
const ok = result => { assert.equal(result.status, 0, `context-health failed:\n${result.stdout}\n${result.stderr}`); return result.stdout; };
const calls = () => (existsSync(claudeLog) ? readFileSync(claudeLog, 'utf8').trim().split('\n').filter(Boolean).length : 0);
const json = file => JSON.parse(readFileSync(file, 'utf8'));

// Each file and folder under a folder: its kind, size, mtime, change time and the hash of its bytes.
function snapshot(top) {
  const rows = {};
  const walk = dir => {
    for (const name of readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const st = lstatSync(full, { bigint: true });
      const rel = path.relative(top, full);
      if (st.isDirectory()) { rows[rel] = `dir ${st.mtimeNs} ${st.ctimeNs}`; walk(full); }
      else rows[rel] = `file ${st.size} ${st.mtimeNs} ${st.ctimeNs} ${createHash('sha256').update(readFileSync(full)).digest('hex')}`;
    }
  };
  rows['.'] = `dir ${lstatSync(top, { bigint: true }).mtimeNs}`;
  walk(top);
  return rows;
}
const diff = (before, after) => [...new Set([...Object.keys(before), ...Object.keys(after)])]
  .filter(key => before[key] !== after[key]).map(key => ({ path: key, before: before[key] ?? null, after: after[key] ?? null }));

let saved;
let moved;
const refHome = path.join(work, 'claude-settings-home-before');
test('setup: a saved report with fixes, then the project moves on', () => {
  ok(cmd([project, '--yes', '--no-open', '--claude-settings-home', settingsHome, '--old-path', OLD, '--ignore', 'none', '--sessions', '2']));
  saved = json(path.join(savedDir, 'report.json'));
  assert.ok(saved.fixes.list.length > 0, 'the saved report has fixes');
  assert.ok(existsSync(path.join(cacheDir, 'history')), 'the saved run kept the proof commits in the cache');
  assert.ok(existsSync(path.join(cacheDir, 'sessions')), 'the saved run kept the session parses in the cache');
  // A file that a saved fix names, and not the start file: it goes out of the project.
  const fix = saved.fixes.list.find(item => item.files.some(file => file !== item.target && existsSync(path.join(project, file))));
  assert.ok(fix, 'a saved fix names a file of the project');
  moved = fix.files.find(file => file !== fix.target && existsSync(path.join(project, file)));
  renameSync(path.join(project, moved), path.join(work, 'moved-away.md'));
  // The settings home of today, before the new sessions: the reference run of R6 reads it.
  cpSync(settingsHome, refHome, { recursive: true });
  // Two newer sessions (two, so a normal run would start parse workers), and a commit before the analysed sessions.
  const source = readFileSync(path.join(sessionsDir, '22222222-0000-0000-0000-000000000000.jsonl'), 'utf8').replaceAll('"timestamp":"2026-11-09', '"timestamp":"2026-11-20');
  writeFileSync(path.join(sessionsDir, '99999991-0000-0000-0000-000000000000.jsonl'), source);
  writeFileSync(path.join(sessionsDir, '99999992-0000-0000-0000-000000000000.jsonl'), source);
  git(['add', '-A']);
  git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'second'], '2026-11-09T00:00:00Z');
});

let fresh;
let changes;
const freshDir = path.join(work, 'fresh');
test('R1, R2, R3, R10, R11: the read-only run changes no file of the data folder or the cache, and makes no call', () => {
  const before = snapshot(dataRoot);
  const callsBefore = calls();
  // No option but --read-only and --out: the saved options of the project count (R5).
  const stdout = ok(cmd([project, '--read-only', '--no-open', '--out', freshDir], { CONTEXT_HEALTH_ASK: '1' }));
  const after = snapshot(dataRoot);
  changes = diff(before, after);
  assert.deepEqual(changes, [], 'no file of the data folder or the cache changed (R1, R2)');
  assert.equal(calls(), callsBefore, 'no model call (R3)');
  assert.doesNotMatch(stdout, /Run them\?/, 'no question (R3)');
  assert.deepEqual(readdirSync(freshDir).sort(), ['report.html', 'report.json'], 'the report goes only to --out (R10)');
  assert.deepEqual(readdirSync(tmp), [], 'the run writes nothing in the system temporary folder (R11)');
  fresh = json(path.join(freshDir, 'report.json'));
  // The proof read the new commit (it is not in the cache, so it went to the temporary folder).
  const shas = fresh.health.v1.proof.commits.map(item => item.commit);
  assert.ok(shas.length > 0, 'the proof used commits');
  const second = git(['rev-parse', '--short=7', 'HEAD']).toString().trim();
  assert.ok(shas.includes(second), 'the proof used the commit that the cache does not have');
  assert.ok(!existsSync(path.join(cacheDir, 'history', git(['rev-parse', 'HEAD']).toString().trim())), 'that commit is not in the cache');
});

test('R4, R5, R12: the fresh report uses the saved answers, the saved options and the sessions of the saved report', () => {
  assert.ok(fresh.intents.sessions.some(item => item.status === 'ok'), 'saved answers are used (R4)');
  assert.ok(fresh.fixes.list.length > 0, 'fresh fixes (R4)');
  const ids = list => list.map(item => item.sessionId).sort();
  // The new sessions have no saved answer: they are in the report but not analysed.
  assert.deepEqual(ids(fresh.sessions.list).filter(id => !id.startsWith('9999999')), ids(saved.sessions.list), 'the same sessions as the saved report (R5)');
  assert.ok(fresh.sessions.list.some(item => item.sessionId.startsWith('99999991')), 'the new session is read');
  assert.deepEqual(fresh.ignore, saved.ignore, 'the saved ignore option (R5)');
  const analysed = report => report.intents.sessions.filter(item => item.status === 'ok').map(item => item.sessionId).sort();
  assert.equal(analysed(saved).length, 2);
  assert.deepEqual(analysed(fresh), analysed(saved), 'the sessions of the saved report are analysed (R12)');
  for (const id of ['99999991', '99999992']) {
    const item = fresh.intents.sessions.find(entry => entry.sessionId.startsWith(id));
    assert.equal(item.status, 'not-selected', 'a newer session with no answer is not selected (R12)');
    assert.match(item.reason, /no saved answer/);
  }
  assert.equal(fresh.health.v1.shown, saved.health.v1.shown, 'the fresh report shows a score like the saved one (R12)');
});

// The reference: a normal local run with a copy of the cache and the settings home without the newer sessions.
test('R6: the fresh fixes are the fixes of a normal local run with a copy of the cache', () => {
  const copy = path.join(work, 'cache-copy');
  cpSync(cacheDir, copy, { recursive: true });
  const refDir = path.join(work, 'reference');
  ok(cmd([project, '--no-calls', '--no-save', '--no-open', '--out', refDir, '--cache', copy,
    '--claude-settings-home', refHome, '--old-path', OLD, '--ignore', 'none', '--sessions', '2']));
  const ref = json(path.join(refDir, 'report.json'));
  const plain = list => list.map(({ since, savedId, missing, ...fix }) => fix);
  assert.deepEqual(plain(fresh.fixes.list), plain(ref.fixes.list));
  assert.deepEqual(plain(fresh.fixes.smaller), plain(ref.fixes.smaller));
  assert.deepEqual(fresh.map.totals ?? null, ref.map.totals ?? null);
  assert.deepEqual(fresh.health.v1.score ?? null, ref.health.v1.score ?? null);
});

test('R7, R8: each fresh fix says what it was, and the gone fixes name the missing files', () => {
  const all = [...fresh.fixes.list, ...fresh.fixes.smaller];
  for (const fix of all) {
    assert.ok(['same', 'changed', 'new'].includes(fix.since), `since of ${fix.id}`);
    assert.equal(fix.savedId === null, fix.since === 'new');
    assert.ok(Array.isArray(fix.missing) && fix.missing.every(rel => !existsSync(path.join(project, rel))), `missing of ${fix.id}`);
  }
  for (const fix of all.filter(item => item.since === 'same')) {
    const old = [...saved.fixes.list, ...saved.fixes.smaller].find(item => item.id === fix.savedId);
    assert.equal(old.fingerprint, fix.fingerprint);
  }
  assert.ok(!all.some(fix => fix.files.includes(moved)), 'no fresh fix names the moved file (R7)');
  const before = [...saved.fixes.list, ...saved.fixes.smaller].filter(fix => fix.files.includes(moved)).map(fix => fix.id);
  assert.ok(!all.some(fix => fix.since === 'same' && before.includes(fix.savedId)), 'the fix of the moved file is not the same fix (R7)');
  const info = fresh.readOnly;
  assert.equal(info.savedReport.fixes, saved.fixes.list.length);
  assert.ok(info.savedReport.missingFiles.includes(moved), 'the missing file is listed (R8)');
  const gone = info.gone.filter(item => item.files.includes(moved));
  const changed = all.filter(fix => fix.since === 'changed' && before.includes(fix.savedId));
  assert.ok(gone.length + changed.length >= before.length, 'each saved fix of the moved file is gone or changed (R7, R8)');
  for (const item of gone) assert.ok(item.missing.includes(moved));
  writeFileSync(path.join(artifact, 'check.json'), `${JSON.stringify({ moved, dataFolderChanges: changes,
    saved: saved.fixes.list.map(({ id, kind, target, files }) => ({ id, kind, target, files })),
    fresh: fresh.fixes.list.map(({ id, kind, target, files, since, savedId }) => ({ id, kind, target, files, since, savedId })),
    readOnly: info }, null, 2)}\n`);
  for (const name of ['report.json', 'report.html']) cpSync(path.join(freshDir, name), path.join(artifact, name));
});

// R15 A saved report of an older context-health has no `fingerprint` and no `rule` on its fixes. Then a saved fix whose
//     fresh twin is in the fresh list (the same kind, target and text, or the same typed rule) must match it, and must
//     never be in `gone` too: the Dashboard showed the same change as "fits your files now" and "no longer fits".
test('R15: a saved report with no fingerprint and no rule still matches each fix that is still there', () => {
  const reportPath = path.join(savedDir, 'report.json');
  const original = readFileSync(reportPath, 'utf8');
  const old = JSON.parse(original);
  for (const fix of [...old.fixes.list, ...(old.fixes.smaller || [])]) { delete fix.fingerprint; delete fix.rule; }
  // A typed rule of the saved report gets another count in its text, so only its rule (in quotes) is the same.
  const told = [...old.fixes.list, ...(old.fixes.smaller || [])].find(fix => fix.kind === 'told');
  if (told) told.text = `${told.text.replace(/\s*The user typed it [^.]*\.\s*$/, '')} The user typed it 9 times.`;
  writeFileSync(reportPath, JSON.stringify(old));
  const dir = path.join(work, 'fresh-old-saved');
  try {
    ok(cmd([project, '--read-only', '--no-open', '--out', dir], { CONTEXT_HEALTH_ASK: '1' }));
  } finally { writeFileSync(reportPath, original); }
  const next = json(path.join(dir, 'report.json'));
  const all = [...next.fixes.list, ...next.fixes.smaller];
  const oldAll = [...old.fixes.list, ...(old.fixes.smaller || [])];
  for (const fix of all) {
    const twin = oldAll.find(item => item.kind === fix.kind && item.target === fix.target && item.text === fix.text);
    if (twin) assert.equal(fix.since, 'same', `${fix.id} has the same text as saved ${twin.id}`);
  }
  const textOf = fix => `${fix.kind}|${fix.target}|${fix.text}`;
  const freshTexts = new Set(all.map(textOf));
  for (const item of next.readOnly.gone) assert.ok(!freshTexts.has(textOf(item)), `gone ${item.id} is also a fresh fix`);
  if (told) assert.ok(all.some(fix => fix.kind === 'told' && fix.savedId === told.id), 'the typed rule with another count matches its fresh twin');
  // The same gone fixes as with the fingerprints and rules of a new saved report.
  assert.deepEqual(next.readOnly.gone.map(item => item.id).sort(), fresh.readOnly.gone.map(item => item.id).sort());
  writeFileSync(path.join(artifact, 'check-old-saved.json'), `${JSON.stringify({ told: told?.id ?? null, freshFirst: fresh.fixes.list.map(({ id, kind, since, savedId }) => ({ id, kind, since, savedId })),
    fresh: all.map(({ id, kind, target, since, savedId }) => ({ id, kind, target, since, savedId })), gone: next.readOnly.gone.map(({ id, kind, target }) => ({ id, kind, target })) }, null, 2)}\n`);
});

// R16, R17, R18: the project moves on again. A session of the saved report gets one more message (its text grows), and
// a context file changes (so no saved check fits its input). The saved verdict of the correction of session 22222222
// is turned into a task fact in the saved report, so the run must follow the saved report and not make a typed rule of it.
test('R16, R17, R18: a session that went on keeps its saved answer, the saved verdicts count, and a dropped session is named', () => {
  const reportPath = path.join(savedDir, 'report.json');
  const original = readFileSync(reportPath, 'utf8');
  const report = JSON.parse(original);
  const analysed = report.intents.sessions.filter(item => item.status === 'ok').map(item => item.sessionId);
  const grown = analysed[0];
  const sessionFile = path.join(sessionsDir, `${grown}.jsonl`);
  const sessionText = readFileSync(sessionFile, 'utf8');
  const lines = sessionText.trim().split('\n');
  const lastUser = [...lines].reverse().map(line => JSON.parse(line)).find(record => record.type === 'user' && typeof record.message?.content === 'string');
  assert.ok(lastUser, 'the session has a plain user message to copy');
  const more = { ...lastUser, uuid: '00000000-0000-4000-8000-00000000abcd', parentUuid: JSON.parse(lines.at(-1)).uuid ?? null,
    timestamp: '2026-11-25T10:00:00.000Z', message: { ...lastUser.message, content: 'One more question after the report.' } };
  // The verdict of each correction: a task fact in the saved report from now on.
  const toTask = [];
  for (const session of report.needs.sessions) for (const intent of session.intents) {
    intent.taskFacts ??= [];
    intent.needs = intent.needs.filter(need => {
      if (need.kind !== 'missing' || !need.correctionId) return true;
      intent.taskFacts.push({ correctionId: need.correctionId, message: need.message, text: need.text, quote: need.quote, checkResult: need.checkResult, savedPath: null, savedQuote: null, factKind: 'task' });
      toTask.push(`${session.sessionId}:${need.correctionId}`);
      return false;
    });
  }
  writeFileSync(reportPath, JSON.stringify(report));
  writeFileSync(sessionFile, `${sessionText.trimEnd()}\n${JSON.stringify(more)}\n`);
  const context = path.join(project, 'CLAUDE.md');
  const contextText = readFileSync(context, 'utf8');
  writeFileSync(context, `${contextText}\nOne more line after the report.\n`);
  const dir = path.join(work, 'fresh-grown');
  // R17: the other analysed session loses its answers: its saved intents leave the saved report, and its cache files go aside.
  const dropDir = path.join(work, 'intents-aside');
  mkdirSync(dropDir);
  const dropped = analysed[1];
  const intentsDir = path.join(cacheDir, 'intents');
  const moved2 = readdirSync(intentsDir).filter(name => name.startsWith(`${dropped}.`));
  const dir2 = path.join(work, 'fresh-dropped');
  let next, next2;
  try {
    ok(cmd([project, '--read-only', '--no-open', '--out', dir], { CONTEXT_HEALTH_ASK: '1' }));
    next = json(path.join(dir, 'report.json'));
    const report2 = JSON.parse(readFileSync(reportPath, 'utf8'));
    report2.intents.sessions.find(item => item.sessionId === dropped).intents = null;
    writeFileSync(reportPath, JSON.stringify(report2));
    for (const name of moved2) renameSync(path.join(intentsDir, name), path.join(dropDir, name));
    ok(cmd([project, '--read-only', '--no-open', '--out', dir2], { CONTEXT_HEALTH_ASK: '1' }));
    next2 = json(path.join(dir2, 'report.json'));
  } finally {
    for (const name of moved2) if (existsSync(path.join(dropDir, name))) renameSync(path.join(dropDir, name), path.join(intentsDir, name));
    writeFileSync(reportPath, original);
    writeFileSync(sessionFile, sessionText);
    writeFileSync(context, contextText);
  }
  const ids = r => r.intents.sessions.filter(item => item.status === 'ok').map(item => item.sessionId).sort();
  assert.deepEqual(ids(next), [...analysed].sort(), 'the session that went on is still analysed (R16)');
  const entry = next.intents.sessions.find(item => item.sessionId === grown);
  assert.ok(entry.notes.some(note => /^read-only: /.test(note)), 'the session says that it uses an earlier answer (R16)');
  const lastTo = entry.intents.at(-1).to;
  assert.ok(lastTo < entry.messages, 'the earlier answer ends where the earlier text ended (R16)');
  assert.deepEqual(next.readOnly.droppedSessions, [], 'no dropped session (R17)');
  assert.equal(next.readOnly.savedVerdicts, true);
  const needSessions = r => r.needs.sessions.map(item => item.sessionId).sort();
  assert.deepEqual(needSessions(next), needSessions(report), 'the needs of each saved session are in the fresh report (R16)');
  // R18: each correction that the saved report calls a task fact is a task fact, and no typed rule fix is new.
  const facts = next.needs.sessions.flatMap(session => session.intents.flatMap(intent => (intent.taskFacts || []).map(fact => `${session.sessionId}:${fact.correctionId}`)));
  for (const key of toTask) assert.ok(facts.includes(key), `${key} keeps the saved verdict (R18)`);
  const missing = next.needs.sessions.flatMap(session => session.intents.flatMap(intent => intent.needs.filter(need => need.kind === 'missing')));
  assert.equal(missing.length, 0, 'no correction becomes a missing need (R18)');
  assert.ok(missing.every(need => need.checkResult !== 'not-checked'));
  assert.ok(![...next.fixes.list, ...next.fixes.smaller].some(fix => fix.kind === 'told'), 'no typed rule fix (R18)');
  // R17
  assert.deepEqual(next2.readOnly.droppedSessions, [dropped], 'the dropped session is named (R17)');
  for (const item of next2.readOnly.gone) {
    assert.equal(typeof item.unchecked, 'boolean');
    assert.equal(item.unchecked, Array.isArray(item.sessionIds) ? item.sessionIds.includes(dropped) : true, `unchecked of ${item.id} (R17)`);
  }
  writeFileSync(path.join(artifact, 'check-grown.json'), `${JSON.stringify({ grown, toTask, dropped,
    grownEntry: { messages: entry.messages, lastTo, notes: entry.notes }, readOnly: next.readOnly, readOnlyDropped: next2.readOnly }, null, 2)}\n`);
});

// R19: the match of the one-source fixes, on the pure function.
test('R19: one-source fixes match by their quoted fact, and the pairs with the most files in common go first', async () => {
  const { sinceSaved } = await import('../src/since-saved.mjs');
  const one = (id, fact) => ({ id, kind: 'one-source', target: 'CLAUDE.md', files: [], editFiles: ['CLAUDE.md', 'docs/a.md'],
    text: `Make the files agree on "${fact}": CLAUDE.md: "x"; docs/a.md: "y". Ask the user which value is right.` });
  const route = (id, files, n) => ({ id, kind: 'no-route', target: 'README.md', files, text: `In README.md, add links (${n}).` });
  const saved = { fixes: { list: [one('x1', 'the port'), one('x2', 'the branch'), route('x3', ['a.md', 'b.md', 'c.md'], 1), route('x4', ['a.md'], 2)], smaller: [] } };
  const fresh = { list: [one('x1', 'the branch'), route('x2', ['a.md'], 5), route('x3', ['a.md', 'b.md', 'c.md'], 6), one('x4', 'the colour')], smaller: [] };
  const result = sinceSaved({ saved, summary: null, fixes: fresh, root: work, home: work, exists: () => true });
  assert.deepEqual(fresh.list.map(fix => fix.savedId), ['x2', 'x4', 'x3', null]);
  assert.deepEqual(result.gone.map(item => item.id), ['x1']);
});

test('R9: the combinations that make no sense stop with a message and change nothing', () => {
  symlinkSync(dataRoot, path.join(work, 'link-to-data'));
  const before = snapshot(dataRoot);
  const cases = [
    [[project, '--read-only', '--out', path.join(work, 'x'), '--yes'], /no model call/],
    [[project, '--read-only', '--out', path.join(work, 'x'), '--intents'], /no model call/],
    [['fix', project, '--read-only', '--out', path.join(work, 'x')], /only with the report command/],
    [['ui', '--read-only', '--out', path.join(work, 'x')], /only with the report command/],
    [[project, '--read-only', '--out', path.join(work, 'x'), '--estimate'], /--estimate/],
    [[project, '--read-only'], /needs --out/],
    [[project, '--read-only', '--out', path.join(savedDir, 'fresh')], /outside the data folder/],
    [[project, '--read-only', '--out', path.join(work, 'link-to-data', 'fresh')], /outside the data folder/],
    [[project, '--read-only', '--out', path.join(work, 'c', 'fresh'), '--cache', path.join(work, 'c')], /outside the cache folder/]
  ];
  for (const [args, message] of cases) {
    const result = cmd([...args, '--no-open']);
    assert.equal(result.status, 1, `${args.join(' ')} stops`);
    assert.match(result.stderr, message);
  }
  assert.deepEqual(diff(before, snapshot(dataRoot)), []);
  assert.ok(!existsSync(path.join(work, 'x')));
});

test('R13: a fix that asks to create a file is a normal fix, also when the project has no start file', () => {
  // The project loses its start file (and AGENTS.md, which Claude Code loads when there is no CLAUDE.md): the fresh
  // fixes target the new CLAUDE.md, and the first one is a `root` fix.
  renameSync(path.join(project, 'CLAUDE.md'), path.join(work, 'claude-away.md'));
  renameSync(path.join(project, 'AGENTS.md'), path.join(work, 'agents-away.md'));
  // Two saved fixes that the fresh report does not have: a `root` fix, and a folder fix with an index file to write.
  const reportPath = path.join(savedDir, 'report.json');
  const report = json(reportPath);
  report.fixes.list.push(
    { id: 'x90', kind: 'root', target: 'CLAUDE.md', files: ['Makefile'], text: 'Create CLAUDE.md.', fingerprint: 'test-root' },
    { id: 'x91', kind: 'no-route', target: 'README.md', files: ['Makefile'], editFiles: ['CLAUDE.md', 'pipeline/index.md'],
      text: 'Write one index file in the folder pipeline/.', fingerprint: 'test-folder' });
  writeFileSync(reportPath, JSON.stringify(report));
  const dir = path.join(work, 'fresh-no-start');
  ok(cmd([project, '--read-only', '--no-open', '--out', dir], { CONTEXT_HEALTH_ASK: '1' }));
  const next = json(path.join(dir, 'report.json'));
  const all = [...next.fixes.list, ...next.fixes.smaller];
  const root = all.find(fix => fix.kind === 'root');
  assert.ok(root, 'a project with no start file gets a root fix');
  assert.equal(root.target, 'CLAUDE.md');
  assert.ok(!existsSync(path.join(project, root.target)), 'the root fix asks to create its target');
  assert.deepEqual(root.missing, [], 'the root fix names no gone file: it is shown as a normal fix that fits');
  for (const fix of all) {
    assert.deepEqual(fix.missing, fix.files.filter(rel => !existsSync(path.join(project, rel))), `missing of ${fix.id} counts only its files`);
  }
  assert.ok(all.some(fix => fix.kind !== 'root' && fix.target === 'CLAUDE.md' && !fix.missing.length), 'a fix whose target is the new start file fits');
  const gone = id => next.readOnly.gone.find(item => item.id === id);
  assert.deepEqual(gone('x90')?.missing, [], 'a saved root fix never counts its target');
  // CLAUDE.md was a file of the saved report and is gone now. pipeline/index.md was never a file: the fix asked to write it.
  assert.deepEqual(gone('x91')?.missing, ['CLAUDE.md'], 'a saved fix counts only the edit files that the saved report knew');
  assert.ok(!next.readOnly.savedReport.missingFiles.includes('pipeline/index.md'));
  writeFileSync(path.join(artifact, 'check-no-start.json'), `${JSON.stringify({
    fresh: all.map(({ id, kind, target, files, since, savedId, missing }) => ({ id, kind, target, files, since, savedId, missing })),
    readOnly: next.readOnly }, null, 2)}\n`);
});
