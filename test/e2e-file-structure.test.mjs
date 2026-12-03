// The file structure check (docs/file-structure-method.md). It builds a project with known structure problems,
// runs the questions on it in find mode, gives the evidence of the failed and slow questions to the refactor
// prompt, saves a good and a bad refactor, and compares the versions.
// The structure problems (an old value, a long chain of links, a fact far down a long file, a file without a
// link) are a reference for the refactor. No code gives a question a cause.
//
// The ways this can fail, written before the code:
// 1. Find mode runs in the project folder, not in a folder of the saved files, so a version is tested with the files of another version.
// 2. The agent gets the reference quote, the points, the source or the outdated version in its input, so it does not have to find them.
// 3. The agent runs without Read, Grep and Glob, or with tools that can change files or run commands.
// 4. A tool call is not recorded, is recorded two times, or is recorded in the wrong order.
// 5. A tool call keeps text that the agent did not get, or a path outside the saved files.
// 6. A question saved with its reference loses the quote, the sources or the held-out mark.
// 7. A held-out question, or a question that was found with few tool calls, goes into the refactor evidence.
// 8. The refactor evidence leaves out the four principles, the causes, the right files or the path of the agent.
// 9. The verdict says that a version with fewer found questions is better.
// 10. A question that was found on the old version and missed on the new version is not shown.
// 11. Held-out questions are mixed into the main count, so the light check is gone.
// 12. The comparison mixes results of another benchmark method with find results.
// 13. The import of a generator trial adds a gap question, a question that failed its checks, or a question that is already there,
//     or reads a file outside the trials folder of the project.
// When a refactor rewrites the reference text, so no file of the version holds the quote any more:
// 14. The question stays "no reference" (not compared) although the agent cited real text that answers it.
// 15. The judge is called when a file still holds the reference quote, so every run costs a judge call.
// 16. The judge is called for a quote that is not in the cited file, or for an empty finding.
// 17. A judge verdict that misses a point, or says the text is outdated, counts as found.
// 18. A judge verdict that cannot be used counts as found or missed, instead of not compared.
// 19. A question whose fact the refactor deleted (the agent finds nothing) is not compared, so the loss is hidden.
// 20. A judged question is left out of the verdict, or counts in it when the judge was not usable.
// 21. The judge sees no text around the agent's quote, so it cannot check points next to the quote.
// 22. A point is in another file the agent read (for example the entry file), and the judge does not see it.
// 23. The judge gets files the agent never read, or the whole project, so a find with no path still passes.
// 24. The cited text contradicts the reference but is not the known old value (the reference may be stale, as
//     after a refactor that corrects it), and it counts as missed instead of needing a review.
// 25. A cited old value (the judge says outdated) needs a review instead of counting as missed.
// 26. A question that needs a review is counted in the verdict, or is not shown.
// 27. Grading a saved result again runs a new agent session, changes its path, or changes a result that code grades.
// 33. The cited file has long lines, and the text for the judge is cut before the line that the agent quoted,
//     so the judge does not see the cited text and fails a right answer. Seen on bjjgym: in a decision log of
//     30,580 characters the quoted line was 16,835 characters after the start of the cut, which keeps 12,000.
// The noise of the agent (two runs of the same version differ, docs/file-structure-trials.md, "Noise"):
// 28. A version that changes nothing an agent reads gets "better".
// 29. A token cut that is inside the measured noise of the tokens counts as better, so two runs of the same
//     version can give "better".
// 30. A token cut that is larger than the noise is "not better", so the rule can never say better on tokens.
// 31. The verdict does not show the noise that it used, so a reader cannot check the rule.
// 32. The noise rule changes the held-out line, or hides a question that got worse.
// The problem questions (a real agent with a question finds the text in any structure, so the found count
// alone shows no structure problem; docs/file-structure-trials.md, trials 3 and 4):
// 34. The verdict shows only the found count, so a refactor that makes slow questions fast shows nothing.
// 35. A question that was missed, or passed with more than 4 tool calls, is not counted as a problem, or a
//     question that passed with few tool calls is counted as one.
// 36. A problem of the old version that the new version solves is not counted as fixed, or a question that
//     becomes a problem only in the new version is not counted as new.
// 37. Held-out questions are mixed into the main line of the problems.
// 38. The line of the problems changes the verdict. Only the found count and the tokens decide.
// 39. The verdict does not show the noise of the problem count.
// The refactor prompt after the analysis of the trials (docs/file-structure-trials.md, "Why two refactors were
// better and two were not"). Written before the prompt changed:
// 40. The evidence lists the questions in the order they were added, so the missed questions and the questions
//     with the most tool calls, where the trials found the gain, are not first.
// 41. The evidence leaves out what the trials showed: one short guide for a task, the entry file that must not
//     get longer, text that moves with its own words, and missing content that must not be written from a guess.
// 42. The evidence does not give the size of the entry files of the version, so the refactor cannot keep them
//     from growing. Or it gives the size of the entry file of another version, or of a file that is no entry file.
// 43. The page text of the prompt still asks for a rewrite in new words or for a new file tree, or it does not
//     ask to list missing content and to keep the entry file from growing, or it loses the approval of the plan.
//     Checked in e2e-dashboard-workflow.test.mjs, where the page builds the prompt.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { projectKey } from '../src/data-folder.mjs';

const repo = path.resolve(import.meta.dirname, '..');
const METHOD = 'context-health-map-find-v1';
const PRINCIPLES = ['Link every file', 'Name files after the task', 'Give each fact one home', 'Put the important text first'];

// The questions in the order they are added, in the form of the question generator. Every third question is
// held out of the refactor evidence. needle, stale and search are for the fake agent only.
const QUESTIONS = [
  { question: 'Which branch do we publish from?', quote: 'Publish from the stable branch.', source: 'docs/release.md',
    points: ['The stable branch'], needle: 'stable branch', search: 'release branch' },
  { question: 'Where is the data folder?', quote: 'The data folder is ~/.gcontext.', source: 'docs/data.md',
    points: ['~/.gcontext'], outdated: 'The data folder was ~/.old-data.', needle: '~/.gcontext', stale: '~/.old-data', search: 'data folder' },
  { question: 'How do we deploy a build?', quote: 'Upload the build with rsync.', source: 'docs/deploy/upload.md',
    points: ['Build with npm run build', 'Upload with rsync'], needle: 'rsync', search: 'deploy' },
  { question: 'How long are sessions kept?', quote: 'Sessions are kept for 30 days.', source: 'docs/misc/notes-nov.md',
    points: ['30 days'], needle: '30 days', search: 'sessions' },
  { question: 'What is the capture timeout?', quote: 'The capture timeout is 90 seconds.', source: 'docs/limits.md',
    points: ['90 seconds'], needle: '90 seconds', search: 'timeout' },
  { question: 'Which port does the helper use?', quote: 'The door port starts at 47800.', source: 'docs/helper.md',
    points: ['47800'], needle: '47800', search: 'helper port' }
];
const filler = Array.from({ length: 2100 }, (_, i) => `Row ${i + 1} of the limits table.`).join('\n');

test('Find mode gives the evidence of the failed questions to the refactor, and proves which version is better', { timeout: 60000 }, async t => {
  const work = realpathSync(mkdtempSync(path.join(os.tmpdir(), 'context-health-structure-')));
  const root = path.join(work, 'project');
  const data = path.join(work, 'data');
  const archive = path.join(work, 'archive');
  const key = projectKey(root);
  const project = path.join(data, key);
  const calls = path.join(work, 'calls.jsonl');
  const agentLog = path.join(work, 'agent.jsonl');
  const scripts = path.join(work, 'agent-scripts.json');
  for (const dir of [path.join(root, 'docs/deploy'), path.join(root, 'docs/misc'), project, archive]) mkdirSync(dir, { recursive: true });
  const edit = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  const move = (file, to) => renameSync(path.join(root, file), to.startsWith('/') ? to : path.join(root, to));
  writeFileSync(scripts, JSON.stringify(Object.fromEntries(QUESTIONS.map(q => [q.question, { needle: q.needle, stale: q.stale, search: q.search }]))));

  // The starting structure. Each question has one known problem.
  const startFiles = {
    'docs/release.md': 'Publish from the stable branch.\n',
    'docs/data-old.md': 'The data folder was ~/.old-data in the first version.\n',
    'docs/data.md': 'The data folder is ~/.gcontext.\n',
    'docs/deploy/build.md': 'Build with npm run build.\n',
    'docs/deploy/upload.md': 'Upload the build with rsync.\n',
    'docs/index.md': '- [Misc](misc/index.md)\n',
    'docs/misc/index.md': '- [Notes](notes-nov.md)\n',
    'docs/misc/notes-nov.md': 'Sessions are kept for 30 days.\n',
    'docs/limits.md': filler + '\nThe capture timeout is 90 seconds.\n',
    'docs/helper.md': 'The door port starts at 47800.\n'
  };
  const startEntry = ['# Project', '- [Release](docs/release.md)', '- [Data folder (old)](docs/data-old.md)', '- [Data](docs/data.md)',
    '- [Deploy](docs/deploy/build.md)', '- [Guides](docs/index.md)', '- [Limits](docs/limits.md)'];
  edit('CLAUDE.md', startEntry.join('\n') + '\n');
  for (const [file, text] of Object.entries(startFiles)) edit(file, text);

  writeFileSync(path.join(project, 'settings.json'), JSON.stringify({ root }));
  writeFileSync(path.join(project, 'report.json'), JSON.stringify({
    project: { root }, intents: { sessions: [] }, sessions: { list: [], skipped: [] }, needs: { sessions: [] },
    groups: { list: [] }, routes: { intents: [] }, health: { v1: { method: 'v3', shown: 'score', proof: { status: 'pass' } } }
  }));

  let server, base, token;
  const launch = async () => {
    server = spawn(process.execPath, ['bin/context-health.mjs', 'ui', '--no-open', '--port', '0'], {
      cwd: repo, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, CONTEXT_HEALTH_HOME: data, CONTEXT_HEALTH_CLAUDE_BIN: path.join(repo, 'test/fake-claude.mjs'),
        CONTEXT_HEALTH_FAKE_LOG: calls, CONTEXT_HEALTH_FAKE_AGENT: scripts, CONTEXT_HEALTH_FAKE_AGENT_LOG: agentLog,
        CONTEXT_HEALTH_FAKE_JUDGE_STRICT: '1' }
    });
    const lines = createInterface({ input: server.stdout });
    let address;
    for await (const line of lines) {
      address = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
      if (address) break;
    }
    assert.ok(address, 'The local test server started');
    base = address;
    token = (await (await fetch(base)).text()).match(/name="token" content="([^"]+)"/)[1];
  };
  t.after(() => server?.kill('SIGTERM'));
  await launch();
  const request = async (method, route, body, success = true) => {
    const res = await fetch(base + '/api/projects/' + key + '/' + route, {
      method, headers: { 'content-type': 'application/json', 'x-context-health-token': token },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const reply = await res.json();
    assert.equal(res.ok, success, method + ' ' + route + ' ' + JSON.stringify(reply));
    return reply;
  };
  const state = () => request('GET', 'map-versions');
  const refactor = (action, body, success) => request('POST', 'map-refactor/' + action, body, success);
  const agentRuns = () => readFileSync(agentLog, 'utf8').trim().split('\n').map(line => JSON.parse(line));

  const [parent] = (await request('POST', 'map-versions', { name: 'Starting structure' })).versions;
  let questions;
  for (const { needle, stale, search, ...q } of QUESTIONS) questions = (await request('POST', 'map-questions', q)).questions;
  assert.equal(questions.length, QUESTIONS.length);
  const byText = Object.fromEntries(questions.map(q => [q.question, q]));
  const id = n => byText[QUESTIONS[n].question].id;
  assert.deepEqual(QUESTIONS.map(q => byText[q.question].heldOut), [false, false, true, false, false, true],
    'Every third question is held out of the refactor evidence (failure 6)');
  const saved = byText['Where is the data folder?'];
  assert.deepEqual([saved.grading, saved.quote, saved.source, saved.points, saved.outdated],
    ['find', QUESTIONS[1].quote, 'docs/data.md', ['~/.gcontext'], QUESTIONS[1].outdated], 'The reference is kept (failure 6)');

  const runAll = async versionId => {
    const out = {};
    for (const q of questions) out[q.question] = await request('POST', 'map-benchmark', { versionId, questionId: q.id });
    return out;
  };

  // The starting structure.
  const before = await runAll(parent.id);
  const runsBefore = agentRuns();
  assert.equal(runsBefore.length, 6, 'One agent session for each question');
  for (const run of runsBefore) {
    const sent = JSON.stringify(run.input);
    for (const field of ['quote', 'points', 'source', 'answer', 'outdated']) assert.ok(!sent.includes('"' + field + '"'), 'The agent input has no ' + field + ' (failure 2)');
    assert.ok(!sent.includes('~/.old-data') && !sent.includes('47800'), 'The agent input has no reference text (failure 2)');
    assert.deepEqual(run.input.entryFiles, ['CLAUDE.md']);
    assert.ok(run.files.includes('docs/data-old.md') && run.files.includes('CLAUDE.md'), 'The agent works in the saved files of the version (failure 1)');
  }
  const findCalls = readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line)).filter(call => call.stdin.includes(METHOD));
  assert.equal(findCalls.length, 6);
  for (const call of findCalls) {
    assert.equal(call.argv[call.argv.indexOf('--tools') + 1], 'Read,Grep,Glob', 'Only the read tools (failure 3)');
    assert.ok(call.argv.includes('--restricted') && call.argv.includes('stream-json'), 'A read-only session with the stream of tool calls (failure 3)');
    assert.ok(call.cwd !== root && !call.cwd.startsWith(root + path.sep), 'Not in the project folder (failure 1)');
  }

  const expectBefore = {
    'Which branch do we publish from?': 'found',
    'Where is the data folder?': 'found-elsewhere',
    'How do we deploy a build?': 'missed',
    'How long are sessions kept?': 'found',
    'What is the capture timeout?': 'missed',
    'Which port does the helper use?': 'missed'
  };
  for (const [question, status] of Object.entries(expectBefore)) {
    assert.equal(before[question].status, status, question + ' on the starting structure');
    assert.equal(before[question].method, METHOD);
    assert.ok(before[question].run?.usage?.input_tokens > 0, 'The tokens of the session are kept');
  }
  assert.equal(before['Where is the data folder?'].source, 'docs/data-old.md');
  assert.deepEqual(before['Where is the data folder?'].right, ['docs/data.md']);

  const timeout = before['What is the capture timeout?'];
  assert.deepEqual(timeout.steps.map(s => [s.tool, s.path, s.query]), [
    ['Read', 'CLAUDE.md', null], ['Read', 'docs/release.md', null], ['Read', 'docs/data-old.md', null], ['Read', 'docs/data.md', null],
    ['Read', 'docs/deploy/build.md', null], ['Read', 'docs/index.md', null], ['Read', 'docs/limits.md', null],
    ['Read', 'docs/misc/index.md', null], ['Read', 'docs/misc/notes-nov.md', null], ['Grep', null, 'timeout']
  ], 'Every tool call is recorded once and in order (failure 4)');
  const shownLimits = startFiles['docs/limits.md'].split('\n').slice(0, 2000).map((line, i) => String(i + 1).padStart(6) + '\t' + line).join('\n');
  assert.equal(timeout.steps.find(s => s.path === 'docs/limits.md').chars, shownLimits.length, 'A step keeps the size of the text the tool gave back (failure 5)');
  // Each find session is recorded by agent-trace, with every tool call and the text that it gave back.
  const traced = await request('GET', 'agent-trace/runs');
  const findRuns = traced.filter(run => run.meta?.operation === 'benchmark' && run.meta.versionId === parent.id);
  assert.equal(findRuns.length, 6, 'One recorded run for each question');
  const timeoutRun = [];
  for (const run of findRuns) {
    const calls = (await request('GET', 'agent-trace/runs/' + run.id)).items.filter(item => item.kind === 'call');
    const find = calls.find(call => call.label === 'Find a source file and supporting quote');
    assert.ok(find && find.status === 'done' && find.turns > 0, 'The find session is recorded');
    if (JSON.parse(find.sent.input).question === 'What is the capture timeout?') timeoutRun.push(find);
  }
  assert.equal(timeoutRun.length, 1);
  assert.deepEqual(timeoutRun[0].tools.map(tool => tool.name), timeout.steps.map(step => step.tool));
  assert.equal(timeoutRun[0].tools.find(tool => tool.input.file_path?.endsWith('docs/limits.md')).output.length, shownLimits.length);
  for (const result of Object.values(before)) {
    assert.equal(result.lookups, result.steps.length);
    assert.ok(result.steps.every(s => s.path === null || !s.path.startsWith('..')), 'No path outside the saved files (failure 5)');
  }

  // The evidence for the refactor prompt.
  const { evidence } = await refactor('evidence', { versionId: parent.id });
  for (const principle of PRINCIPLES) assert.ok(evidence.includes(principle), 'The evidence has the principle ' + principle + ' (failure 8)');
  for (const cause of ['Unreachable', 'Wandered', 'Split', 'Conflicting', 'Buried']) assert.ok(evidence.includes(cause), 'The evidence has the guide to ' + cause + ' (failure 8)');
  for (const question of ['Where is the data folder?', 'How long are sessions kept?', 'What is the capture timeout?']) {
    assert.ok(evidence.includes(question), 'The evidence has ' + question);
  }
  assert.match(evidence, /Where is the data folder\?[\s\S]{0,300}right files[^\n]*docs\/data\.md[\s\S]{0,200}cited: docs\/data-old\.md/, 'The right files and the cited file (failure 8)');
  assert.match(evidence, /What is the capture timeout\?[\s\S]{0,600}path of the agent:[^\n]*read docs\/limits\.md[^\n]*grep "timeout"/, 'The path of the agent (failure 8)');
  for (const question of ['Which branch do we publish from?', 'How do we deploy a build?', 'Which port does the helper use?']) {
    assert.ok(!evidence.includes(question), 'The evidence leaves out ' + question + ' (failure 7)');
  }
  // The prompt after the analysis of the trials.
  const at = question => evidence.indexOf('- Question: ' + question);
  assert.ok(at('What is the capture timeout?') < at('How long are sessions kept?') && at('How long are sessions kept?') < at('Where is the data folder?'),
    'The missed question is first, then the question with the most tool calls (failure 40)');
  for (const lesson of [/one short guide for its task/, /Do not make an entry file longer/, /Move text with its own words/, /missing content[^\n]*do not write it from a guess/i])
    assert.match(evidence, lesson, 'The evidence has what the trials showed (failure 41)');
  assert.ok(evidence.includes('CLAUDE.md (' + (startEntry.join('\n') + '\n').length + ' characters)'), 'The size of the entry file of this version (failure 42)');
  assert.doesNotMatch(evidence, /docs\/[\w\/.-]+ \(\d+ characters\)/, 'No size for a file that is not an entry file (failure 42)');

  // A good refactor: the owner's agent applies the principles.
  const start = { versionId: parent.id, revision: parent.revision };
  const goodStart = await refactor('start', start);
  const goodEntry = ['# Project', '- [Release](docs/release.md)', '- [Data folder](docs/data.md)', '- [Deploy](docs/deploy.md)',
    '- [Sessions](docs/sessions.md)', '- [Limits and timeouts](docs/limits.md)', '- [Helper port](docs/helper.md)'].join('\n') + '\n';
  edit('CLAUDE.md', goodEntry);
  move('docs/data-old.md', path.join(archive, 'data-old.md'));
  edit('docs/deploy.md', 'Build with npm run build. Upload the build with rsync.\n');
  move('docs/deploy/build.md', path.join(archive, 'build.md'));
  move('docs/deploy/upload.md', path.join(archive, 'upload.md'));
  move('docs/misc/notes-nov.md', 'docs/sessions.md');
  move('docs/misc/index.md', path.join(archive, 'misc-index.md'));
  move('docs/index.md', path.join(archive, 'index.md'));
  edit('docs/limits.md', 'The capture timeout is 90 seconds.\n' + filler + '\n');
  const goodReview = await refactor('review', { refactorId: goodStart.refactor.id });
  const good = (await refactor('save', { refactorId: goodStart.refactor.id, workingRevision: goodReview.workingRevision, name: 'By task' }))
    .versions.find(v => v.name === 'By task');
  const after = await runAll(good.id);
  const goodRun = agentRuns().at(-1);
  assert.ok(!goodRun.files.includes('docs/data-old.md') && goodRun.files.includes('docs/deploy.md'), 'Each version gets its own files (failure 1)');
  for (const q of QUESTIONS) assert.equal(after[q.question].status, 'found', q.question + ' is found after the refactor');
  assert.deepEqual(after['How do we deploy a build?'].right, ['docs/deploy.md'], 'The right files come from the files of the version');
  const goodEvidence = (await refactor('evidence', { versionId: good.id })).evidence;
  assert.match(goodEvidence, /no question failed or was slow/);
  assert.ok(goodEvidence.includes('CLAUDE.md (' + goodEntry.length + ' characters)') && goodEntry.length !== (startEntry.join('\n') + '\n').length,
    'Each version gives the size of its own entry file (failure 42)');

  // A bad refactor: the link to the release guide goes, and the guide gets a name that no search finds.
  const badStart = await refactor('start', start);
  const accepted = badStart.refactor ? badStart : await refactor('start', { ...start, acceptRevision: badStart.workingRevision });
  for (const [file, text] of Object.entries(startFiles)) edit(file, text);
  for (const file of ['docs/deploy.md', 'docs/sessions.md']) move(file, path.join(archive, 'good-' + path.basename(file)));
  move('docs/release.md', 'docs/r1.md');
  edit('CLAUDE.md', startEntry.filter(line => !line.includes('Release')).join('\n') + '\n');
  const badReview = await refactor('review', { refactorId: accepted.refactor.id });
  const bad = (await refactor('save', { refactorId: accepted.refactor.id, workingRevision: badReview.workingRevision, name: 'Fewer links' }))
    .versions.find(v => v.name === 'Fewer links');
  const worse = await runAll(bad.id);
  assert.equal(worse['Which branch do we publish from?'].status, 'missed');
  assert.deepEqual(worse['Which branch do we publish from?'].right, ['docs/r1.md']);

  // The verdicts.
  const { comparisons } = await state();
  const compare = to => comparisons.find(c => c.fromId === parent.id && c.toId === to.id);
  const goodVerdict = compare(good);
  assert.equal(goodVerdict.verdict, 'better', 'More found questions is better');
  assert.deepEqual(goodVerdict.passed, { from: 3, to: 4, total: 4 }, 'The main count leaves out held-out questions (failure 11)');
  assert.deepEqual(goodVerdict.heldOut, { from: 0, to: 2, total: 2 }, 'Held-out questions have their own line (failure 11)');
  assert.deepEqual(goodVerdict.regressions, []);
  assert.deepEqual(goodVerdict.ungraded, []);
  assert.ok(goodVerdict.tokens.to < goodVerdict.tokens.from);
  const badVerdict = compare(bad);
  assert.equal(badVerdict.verdict, 'not-better', 'Fewer found questions is never better (failure 9)');
  assert.deepEqual(badVerdict.passed, { from: 3, to: 2, total: 4 });
  assert.deepEqual(badVerdict.regressions, [id(0)], 'A question that was found before and is missed now is shown (failure 10)');
  for (const verdict of [goodVerdict, badVerdict]) assert.equal(verdict.method, METHOD, 'Only find results are compared (failure 12)');
  // The problem questions of the starting structure, without the held-out ones: the sessions question passed
  // with 9 tool calls (slow), and the timeout question was missed. Held out: the deploy and the helper port, both missed.
  assert.ok(before['How long are sessions kept?'].steps.length > 4 && before['Which branch do we publish from?'].steps.length <= 4);
  assert.deepEqual(goodVerdict.problems, { from: 2, to: 0, fixed: 2, added: 0, total: 4 }, 'Missed and slow questions are the problems, and the good refactor fixes both (failures 34, 35, 36)');
  assert.deepEqual(goodVerdict.heldOutProblems, { from: 2, to: 0, fixed: 2, added: 0, total: 2 }, 'The held-out problems have their own line (failure 37)');
  assert.deepEqual(badVerdict.problems, { from: 2, to: 3, fixed: 0, added: 1, total: 4 }, 'A question that becomes a problem is counted as new (failure 36)');
  assert.ok(Number.isInteger(goodVerdict.noise.problems) && goodVerdict.noise.problems > 0, 'The verdict shows the noise of the problem count (failure 39)');

  // A refactor that rewrites the reference text in its own words. No file holds the quote of these questions any more:
  // - the helper port: rewritten, and the cited text answers it (the fake judge passes it)
  // - the sessions: rewritten into an outdated rule (the fake judge says outdated)
  // - the timeout: rewritten, but the fake judge gives a verdict that cannot be used
  // - the deploy: the fact is deleted, so the agent finds nothing
  const judgeCalls = () => readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line))
    .filter(call => call.stdin.includes('context-health-map-judge-v1')).map(call => JSON.parse(call.stdin));
  assert.equal(judgeCalls().length, 0, 'No judge call while a file holds the reference quote (failure 15)');
  const rewriteStart = await refactor('start', start);
  const rewriteOpen = rewriteStart.refactor ? rewriteStart : await refactor('start', { ...start, acceptRevision: rewriteStart.workingRevision });
  move('docs/r1.md', 'docs/release.md');
  edit('CLAUDE.md', [...startEntry, '- [Helper port](docs/helper.md)'].join('\n') + '\n');
  for (const [file, text] of Object.entries(startFiles)) edit(file, text);
  // The helper guide becomes a log with long lines, and the new text is far down in it (failure 33).
  const longLine = n => 'Decision ' + n + ': ' + 'a long row of an old decision about the helper. '.repeat(8);
  const helperLog = [...Array.from({ length: 90 }, (_, i) => longLine(i + 1)), 'The helper port is 47800 and the ports after it.',
    ...Array.from({ length: 90 }, (_, i) => longLine(i + 91))].join('\n') + '\n';
  edit('docs/helper.md', helperLog);
  edit('docs/misc/notes-nov.md', 'Sessions stay for 30 days. OUTDATED\n');
  edit('docs/limits.md', 'BADJUDGE: a capture stops after 90 seconds.\n' + filler + '\n');
  edit('docs/deploy/upload.md', 'Ask the owner.\n');
  const rewriteReview = await refactor('review', { refactorId: rewriteOpen.refactor.id });
  const rewritten = (await refactor('save', { refactorId: rewriteOpen.refactor.id, workingRevision: rewriteReview.workingRevision, name: 'Own words' }))
    .versions.find(v => v.name === 'Own words');
  const reworded = await runAll(rewritten.id);
  const status = Object.fromEntries(Object.entries(reworded).map(([question, result]) => [question, result.status]));
  assert.deepEqual(status, {
    'Which branch do we publish from?': 'found',
    'Where is the data folder?': 'found-elsewhere',
    'How do we deploy a build?': 'missed',
    'How long are sessions kept?': 'missed',
    'What is the capture timeout?': 'no-reference',
    'Which port does the helper use?': 'found-judged'
  }, 'Rewritten references are judged (failures 14, 17, 18, 19)');
  const judged = judgeCalls();
  assert.deepEqual(judged.map(call => call.question).sort(),
    ['How long are sessions kept?', 'Which port does the helper use?', 'What is the capture timeout?'].sort(),
    'A judge call only for a real quote with no reference left: not for a found quote or an empty finding (failures 15, 16)');
  const helperCall = judged.find(call => call.question === 'Which port does the helper use?');
  assert.equal(helperCall.given.source, 'docs/helper.md');
  assert.ok(helperCall.given.excerpt.includes('The helper port is 47800'), 'The judge sees the text around the quote, also in a file with long lines (failures 21, 33)');
  assert.ok(helperCall.given.excerpt.includes('Decision 90:') && helperCall.given.excerpt.includes('Decision 91:'), 'The text before and after the quote is there (failure 33)');
  assert.ok(helperCall.given.excerpt.length < helperLog.length, 'A long file is still cut');
  assert.deepEqual(helperCall.reference.points, ['47800'], 'The judge checks the reference points');
  assert.equal(reworded['Which port does the helper use?'].judge.valid, true);
  assert.equal(reworded['What is the capture timeout?'].judge.valid, false, 'A verdict that cannot be used is kept as not usable (failure 18)');
  assert.equal(reworded['How long are sessions kept?'].judge.verdict.outdated, true);
  assert.equal(reworded['How do we deploy a build?'].judge, undefined);

  const rewordVerdict = (await state()).comparisons.find(c => c.fromId === parent.id && c.toId === rewritten.id);
  assert.deepEqual(rewordVerdict.passed, { from: 3, to: 2, total: 3 }, 'The judged sessions question counts as missed (failure 20)');
  assert.deepEqual(rewordVerdict.heldOut, { from: 0, to: 1, total: 2 }, 'The judged helper question counts as found (failure 20)');
  assert.deepEqual(rewordVerdict.regressions, [id(3)], 'A question that the judge failed shows as worse (failure 17)');
  assert.deepEqual(rewordVerdict.ungraded, [id(4)], 'Only the question with no usable verdict is not compared (failures 18, 20)');
  assert.equal(rewordVerdict.verdict, 'not-better');
  assert.equal(reworded['How long are sessions kept?'].judge.verdict.contradicts, true,
    'A cited old value contradicts the reference and still counts as missed (failure 25)');
  assert.deepEqual(rewordVerdict.review, []);

  // A refactor that splits the deploy fact over the entry file and a new guide, and corrects the timeout rule.
  // - the deploy: "Build with npm run build" is in CLAUDE.md, "Upload with rsync" in docs/deploy.md
  // - the timeout: the new text contradicts the reference (CONTRADICTS), but it is not the old value
  const splitStart = await refactor('start', start);
  const splitOpen = splitStart.refactor ? splitStart : await refactor('start', { ...start, acceptRevision: splitStart.workingRevision });
  for (const [file, text] of Object.entries(startFiles)) edit(file, text);
  edit('CLAUDE.md', [...startEntry.map(line => line.replace('docs/deploy/build.md', 'docs/deploy.md')), 'Build with npm run build.'].join('\n') + '\n');
  edit('docs/deploy.md', 'Upload with rsync, after the build.\n');
  edit('docs/deploy/upload.md', 'See the deploy guide.\n');
  edit('docs/limits.md', 'CONTRADICTS: a capture stops after 90 seconds.\n' + filler + '\n');
  const splitReview = await refactor('review', { refactorId: splitOpen.refactor.id });
  const split = (await refactor('save', { refactorId: splitOpen.refactor.id, workingRevision: splitReview.workingRevision, name: 'Split facts' }))
    .versions.find(v => v.name === 'Split facts');
  const judgedBefore = judgeCalls().length;
  const splitResults = await runAll(split.id);
  assert.deepEqual(Object.fromEntries(Object.entries(splitResults).map(([question, result]) => [question, result.status])), {
    'Which branch do we publish from?': 'found',
    'Where is the data folder?': 'found-elsewhere',
    'How do we deploy a build?': 'found-judged',
    'How long are sessions kept?': 'found',
    'What is the capture timeout?': 'needs-review',
    'Which port does the helper use?': 'missed'
  }, 'A point in the entry file counts, and a contradiction that is not the old value needs a review (failures 22, 24)');
  const splitJudge = judgeCalls().slice(judgedBefore);
  assert.equal(splitJudge.length, 2);
  const deployCall = splitJudge.find(call => call.question === 'How do we deploy a build?');
  const deploy = splitResults['How do we deploy a build?'];
  const deployRead = deploy.steps.filter(s => s.tool === 'Read').map(s => s.path);
  assert.ok(deployCall.given.answer.includes('Build with npm run build.') && deployCall.given.answer.includes('Upload with rsync'),
    'The judge sees the cited file and the entry file the agent read (failure 22)');
  assert.deepEqual([...deploy.judge.read].sort(), [...new Set(deployRead)].sort(), 'The judge reads what the agent read');
  for (const file of ['docs/release.md', 'docs/limits.md', 'docs/data.md']) {
    assert.ok(!deployRead.includes(file) && !deployCall.given.answer.includes('--- ' + file), 'No file the agent did not read: ' + file + ' (failure 23)');
  }
  const splitVerdict = (await state()).comparisons.find(c => c.fromId === parent.id && c.toId === split.id);
  assert.deepEqual(splitVerdict.passed, { from: 3, to: 3, total: 3 }, 'A question that needs a review is not counted (failure 26)');
  assert.deepEqual(splitVerdict.heldOut, { from: 0, to: 1, total: 2 });
  assert.deepEqual(splitVerdict.review, [id(4)], 'A question that needs a review is shown (failure 26)');
  assert.deepEqual(splitVerdict.ungraded, [id(4)]);
  assert.deepEqual(splitVerdict.regressions, []);

  // The noise of the agent. Three refactors that keep every question as it was on the starting structure:
  // - one adds a file that no agent reads
  // - one makes the rows of the long limits file a little shorter, so the token cut is inside the noise
  // - one makes them much shorter, so the token cut is larger than the noise
  const rows = make => Array.from({ length: 2100 }, (_, i) => make(i + 1)).join('\n') + '\nThe capture timeout is 90 seconds.\n';
  const sameAsStart = async (name, change, expected = {}) => {
    const opened = await refactor('start', start);
    const open = opened.refactor ? opened : await refactor('start', { ...start, acceptRevision: opened.workingRevision });
    edit('CLAUDE.md', startEntry.join('\n') + '\n');
    for (const [file, text] of Object.entries(startFiles)) edit(file, text);
    if (existsSync(path.join(root, 'docs/deploy.md'))) move('docs/deploy.md', path.join(archive, 'noise-deploy-' + name.replace(/\W/g, '') + '.md'));
    change();
    const review = await refactor('review', { refactorId: open.refactor.id });
    const version = (await refactor('save', { refactorId: open.refactor.id, workingRevision: review.workingRevision, name })).versions.find(v => v.name === name);
    const results = await runAll(version.id);
    assert.deepEqual(Object.fromEntries(Object.entries(results).map(([question, result]) => [question, result.status])), { ...expectBefore, ...expected },
      name + ' keeps every question as on the starting structure');
    return (await state()).comparisons.find(c => c.fromId === parent.id && c.toId === version.id);
  };
  const unread = await sameAsStart('Unread file', () => edit('docs/zz/attic.md', 'Nothing here.\n'));
  assert.equal(unread.tokens.to, unread.tokens.from);
  assert.equal(unread.verdict, 'not-better', 'A version that changes nothing an agent reads is not better (failure 28)');
  const little = await sameAsStart('Shorter rows', () => edit('docs/limits.md', rows(n => 'Row ' + n + ': a limit.')));
  const littleShare = little.tokens.to / little.tokens.from;
  assert.ok(little.noise?.tokens > 0 && little.noise.tokens < 0.5 && Number.isInteger(little.noise.passed), 'The verdict shows the noise it used (failure 31)');
  assert.ok(littleShare < 1 - little.noise.tokens && littleShare > little.cheaperAt,
    'The case is a token cut larger than one noise and smaller than the rule asks for: ' + littleShare);
  assert.equal(little.verdict, 'not-better', 'A token cut inside the noise is not better (failure 29)');
  const large = await sameAsStart('Much shorter rows', () => edit('docs/limits.md', rows(n => String(n))));
  assert.ok(large.tokens.to / large.tokens.from <= large.cheaperAt);
  assert.equal(large.verdict, 'better', 'A token cut larger than the noise is better (failure 30)');
  for (const verdict of [unread, little, large]) {
    assert.deepEqual([verdict.passed, verdict.heldOut, verdict.regressions], [{ from: 3, to: 3, total: 4 }, { from: 0, to: 0, total: 2 }, []],
      'The noise rule leaves the counts and the worse questions as they are (failure 32)');
  }
  assert.deepEqual(badVerdict.regressions, [id(0)], 'A question that got worse is still shown (failure 32)');
  assert.deepEqual([unread.problems, little.problems, little.verdict], [{ from: 2, to: 2, fixed: 0, added: 0, total: 4 }, { from: 2, to: 2, fixed: 0, added: 0, total: 4 }, 'not-better']);
  // A refactor that only makes the slow sessions question fast: a link with the word of the task in the entry file.
  const faster = await sameAsStart('Sessions link', () => edit('CLAUDE.md', [...startEntry, '- [Sessions](docs/misc/notes-nov.md)'].join('\n') + '\n'), { 'How long are sessions kept?': 'found' });
  assert.deepEqual(faster.problems, { from: 2, to: 1, fixed: 1, added: 0, total: 4 }, 'A slow question that becomes fast is a fixed problem (failures 34, 36)');
  assert.deepEqual(faster.passed, { from: 3, to: 3, total: 4 });
  assert.equal(faster.verdict, faster.tokens.to <= faster.cheaperAt * faster.tokens.from ? 'better' : 'not-better', 'Only the found count and the tokens decide (failure 38)');

  // Grade saved results again, with no agent session.
  const sessionsBefore = agentRuns().length;
  const judgesBefore = judgeCalls().length;
  const regraded = await request('POST', 'map-regrade', { versionId: split.id, questionId: id(2) });
  assert.equal(regraded.status, 'found-judged');
  assert.deepEqual(regraded.steps, deploy.steps, 'The path of the agent stays (failure 27)');
  assert.deepEqual(regraded.run, deploy.run, 'The session of the agent stays (failure 27)');
  assert.ok(regraded.regradedAt);
  assert.equal(judgeCalls().length, judgesBefore + 1, 'The judge runs again for a rewritten reference');
  const plain = await request('POST', 'map-regrade', { versionId: split.id, questionId: id(0) });
  assert.equal(plain.status, 'found', 'A result that code grades stays the same (failure 27)');
  assert.equal(judgeCalls().length, judgesBefore + 1, 'No judge call for a result that code grades (failure 27)');
  assert.equal(agentRuns().length, sessionsBefore, 'Grading again runs no agent session (failure 27)');
  await request('POST', 'map-regrade', { versionId: split.id, questionId: 'nope' }, false);
  const stored = (await state()).results.find(r => r.versionId === split.id && r.questionId === id(2));
  assert.equal(stored.regradedAt, regraded.regradedAt, 'The new grade is saved');

  // Import the questions of a question generator trial.
  const trialDir = path.join(project, 'map-versions', 'question-trials', '2026-11-29T10-00-00-000Z');
  mkdirSync(trialDir, { recursive: true });
  const generated = { kind: 'rule', question: 'Who approves a release?', answer: 'The owner.', points: ['The owner approves'],
    quote: 'The owner approves each release.', source: 'docs/release.md', otherSources: ['CLAUDE.md'], outdated: '', inContext: true,
    check: { kept: true, quoteMatch: 'exact', problems: [] } };
  writeFileSync(path.join(trialDir, 'trial.json'), JSON.stringify({ at: '2026-11-29T10:00:00.000Z', version: { name: 'Starting structure' }, questions: [
    generated,
    { ...generated, question: 'How do we roll back?', quote: '', inContext: false },
    { ...generated, question: 'Which branch do we publish from?' },
    { ...generated, question: 'Who signs the build?', check: { kept: false, problems: ['the quote is not in the source'] } }
  ] }));
  const { trials } = await request('GET', 'map-question-trials');
  assert.deepEqual(trials.map(trial => [trial.id, trial.version, trial.questions, trial.usable]), [['2026-11-29T10-00-00-000Z', 'Starting structure', 4, 2]]);
  assert.ok(!('file' in trials[0]), 'The list reads only the trials folder of the project (failure 13)');
  await request('POST', 'map-questions/import', { trial: '../../escape' }, false);
  const imported = await request('POST', 'map-questions/import', { trial: trials[0].id });
  assert.deepEqual(imported.imported, { added: 1, skipped: 3 }, 'Only the new kept question is added (failure 13)');
  const added = imported.questions.find(q => q.question === 'Who approves a release?');
  assert.deepEqual([added.grading, added.quote, added.otherSources, added.heldOut], ['find', generated.quote, ['CLAUDE.md'], false]);
  assert.equal(imported.questions.length, QUESTIONS.length + 1);

  const artifact = path.join(repo, 'out/e2e-file-structure');
  mkdirSync(artifact, { recursive: true });
  writeFileSync(path.join(artifact, 'verdict.json'), JSON.stringify({
    source: 'Temporary project with known structure problems and the fake structure agent in find mode',
    versions: { parent, good, bad, rewritten }, questions, results: { parent: before, good: after, bad: worse, rewritten: reworded },
    evidence, judgeCalls: judgeCalls(), comparisons: { good: goodVerdict, bad: badVerdict, rewritten: rewordVerdict, split: splitVerdict, unread, shorterRows: little, muchShorterRows: large, sessionsLink: faster }
  }, null, 2));
});
