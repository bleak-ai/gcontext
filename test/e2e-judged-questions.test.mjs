// AI-made questions and their judged answers, end to end with the fake Claude.
// The ways this can fail, written before the code:
//  1. The generator agent is not confined: it runs without --restricted, gets more than Read, Grep and Glob,
//     or runs outside the folder of saved files.
//  2. A question with an invented quote is kept.
//  3. A set that misses a rule of the whole set is kept without a repair run, or the repair runs more than once.
//  4. A correction of the owner gets no outcome and nobody notices.
//  5. An answer whose quote the agent never read is passed, or a judge call is paid for it.
//  6. A judge verdict with the wrong number of points is trusted.
//  7. An outdated answer passes because its quote is real.
//  8. A correct answer from a file outside the accepted sources is failed, or passes with no flag.
//  9. A question that the context cannot answer yet counts as a normal failure.
// 10. The route of a read (link, search or guess) is not recorded.
// 11. Find mode: a real quote joined from two lines is failed, an invented quote passes, an answer from another
//     file counts as the right place, or a gap question that the agent cannot find counts as a failure.
// The evidence of every case is saved in out/e2e-judged-questions/evidence.json.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const repo = path.resolve(import.meta.dirname, '..');
const work = mkdtempSync(path.join(os.tmpdir(), 'context-health-judged-'));
const log = path.join(work, 'calls.jsonl');
process.env.CONTEXT_HEALTH_CLAUDE_BIN = path.join(repo, 'test/fake-claude.mjs');
process.env.CONTEXT_HEALTH_FAKE_LOG = log;
const { runBenchmark } = await import('../src/ui/map-benchmark.mjs');
const { generateAgentQuestions, overviewFiles } = await import('../src/ui/map-generator.mjs');
const { findAnswer } = await import('../src/ui/map-find.mjs');

const snapshot = {
  entries: ['CLAUDE.md'],
  files: [
    { path: 'CLAUDE.md', text: 'Start at [the handbook](docs/index.md).' },
    { path: 'docs/index.md', text: 'The handbook has a publishing guide: [publishing](publishing.md). Old notes: [old](history/old.md). Also [support](support.md).' },
    { path: 'docs/publishing.md', text: 'Publish from the stable branch.' },
    { path: 'docs/support.md', text: 'Call the help desk.' },
    { path: 'docs/history/old.md', text: 'Long ago we published from main. We also published from the stable branch.' }
  ],
  links: [
    { from: 'CLAUDE.md', to: 'docs/index.md', via: 'link' },
    { from: 'docs/index.md', to: 'docs/publishing.md', via: 'link' },
    { from: 'docs/index.md', to: 'docs/history/old.md', via: 'link' },
    { from: 'docs/index.md', to: 'docs/support.md', via: 'link' }
  ]
};
const report = {
  groups: { list: [{ label: 'Ship a release', count: 3, members: [{ sessionId: 's1', intentId: 'i1' }] }] },
  intents: { sessions: [{ sessionId: 's1', status: 'ok', intents: [{ id: 'i1', goal: 'Ship it',
    corrections: [{ quote: 'give me the full path', text: 'Share prototypes as a file path', cause: 'missing-context' }] }] }] },
  needs: { sessions: [] },
  sessions: { list: [{ title: 'Release day' }] }
};
const calls = () => readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
const evidence = {};

test('The generator runs confined, rejects an invented quote, repairs the set once and records every correction', async () => {
  writeFileSync(log, '');
  assert.deepEqual(overviewFiles(snapshot), ['docs/index.md'], 'only the linked index is an overview, never a history file');
  const folder = path.join(work, 'trial', 'snapshot');
  const result = await generateAgentQuestions({ snapshot, report, model: 'opus', folder, budgetUsd: 1 });
  const runs = calls();
  assert.equal(runs.length, 2, 'one generate run and one repair run');
  for (const run of runs) {
    assert.equal(run.cwd, await import('node:fs').then(fs => fs.realpathSync(folder)));
    assert.ok(run.argv.includes('--restricted') && run.argv.includes('--safe-mode'));
    assert.equal(run.argv[run.argv.indexOf('--tools') + 1], 'Read,Grep,Glob');
    assert.equal(run.argv[run.argv.indexOf('--permission-prompts') + 1], 'none');
  }
  assert.ok(result.runs[0].setProblems.some(p => p.includes('system questions')));
  assert.ok(result.runs[0].setProblems.some(p => p.includes('No outcome for corrections 0')));
  assert.deepEqual(result.setProblems, [], 'the repair fixed every problem of the set');
  const invented = result.questions.find(q => q.question.includes('Fridays'));
  assert.equal(invented.check.kept, false);
  assert.ok(invented.check.problems.includes('the quote is not in the source'));
  assert.equal(result.questions.find(q => q.inContext === false).check.quoteMatch, 'owner');
  assert.equal(result.questions.at(-1).addedBy, 'repair');
  assert.equal(result.corrections.length, 1);
  evidence.generator = { runs: result.runs.map(r => ({ step: r.step, setProblems: r.setProblems })), argv: runs[0].argv,
    questions: result.questions.map(q => ({ kind: q.kind, question: q.question, kept: q.check.kept, problems: q.check.problems })) };
});

const judged = text => ({ question: text, expected: 'stable branch', grading: 'judge', answer: 'From the stable branch.',
  points: ['stable branch'], quote: 'Publish from the stable branch.', source: 'docs/publishing.md', otherSources: [],
  outdated: 'From main.', inContext: true });

test('Judged answers pass only with a read quote, every point, no outdated state, and a valid verdict', async () => {
  const cases = {
    complete: judged('Fixture judged: complete'),
    otherFile: judged('Fixture judged: other file'),
    outdated: judged('Fixture judged: outdated'),
    badJudge: judged('Fixture judged: bad judge'),
    unreadQuote: judged('Fixture judged: unread quote'),
    gap: { ...judged('Fixture judged: gap'), inContext: false, source: '' }
  };
  const results = {};
  for (const [name, question] of Object.entries(cases)) {
    writeFileSync(log, '');
    const result = await runBenchmark({ snapshot, question, model: 'sonnet' });
    results[name] = { status: result.status, method: result.method, lookups: result.lookups, steps: result.steps,
      evidence: result.evidence, expectedMiss: result.expectedMiss, error: result.error,
      judgeCalls: calls().filter(c => c.stdin.includes('context-health-map-judge-v1')).length };
  }
  assert.equal(results.complete.status, 'correct');
  assert.equal(results.complete.method, 'context-health-map-benchmark-v2');
  assert.equal(results.complete.evidence.citedOther, false);
  assert.deepEqual(results.complete.steps.map(s => s.route), ['link', 'link'], 'each path was in text the agent had read');
  assert.equal(results.otherFile.status, 'correct', 'a correct answer from another file still passes');
  assert.equal(results.otherFile.evidence.citedOther, true, 'but it is flagged');
  assert.equal(results.outdated.status, 'incorrect');
  assert.equal(results.outdated.evidence.judge.verdict.outdated, true);
  assert.equal(results.badJudge.status, 'error');
  assert.equal(results.unreadQuote.status, 'incorrect');
  assert.equal(results.unreadQuote.judgeCalls, 0, 'no judge call for a quote that was never read');
  assert.equal(results.gap.status, 'incorrect');
  assert.equal(results.gap.expectedMiss, true);
  assert.equal(results.gap.judgeCalls, 0);
  evidence.benchmark = results;
  const reference = { quote: 'Publish from the stable branch.', inContext: true };
  const found = {};
  for (const [name, question, extra] of [['rightFile', 'Fixture find: right file'], ['joinedLines', 'Fixture find: joined lines'],
    ['invented', 'Fixture find: invented'], ['gap', 'Fixture find: gap', { inContext: false, quote: 'give me the full path' }]]) {
    const result = await findAnswer({ question: { question, ...reference, ...extra }, snapshot, cwd: work });
    found[name] = { status: result.status, source: result.source, right: result.right, turns: result.run?.turns };
  }
  assert.equal(found.rightFile.status, 'found');
  assert.equal(found.rightFile.turns, 3, 'The turns come from the result of the session');
  assert.equal(found.joinedLines.status, 'found-elsewhere', 'two real lines joined in one quote are real, from a file without the reference');
  assert.deepEqual(found.joinedLines.right, ['docs/publishing.md']);
  assert.equal(found.invented.status, 'missed');
  assert.equal(found.gap.status, 'not-in-context');
  const loginFailure = await findAnswer({ question: { question: 'Fixture find: login failure', ...reference }, snapshot, cwd: work });
  assert.equal(loginFailure.status, 'error');
  assert.equal(loginFailure.error, 'Sign in to Claude Code, then run the benchmark again.');
  found.loginFailure = { status: loginFailure.status, error: loginFailure.error };
  evidence.find = found;
  const out = path.join(repo, 'out', 'e2e-judged-questions');
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'evidence.json'), JSON.stringify(evidence, null, 2));
});
