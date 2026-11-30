#!/usr/bin/env node
// Real trials of the file structure method (docs/file-structure-trials.md). It drives a running dashboard
// through its API, so the find sessions make model calls. `npm test` does not run it.
//
// Usage (the dashboard must run: node bin/context-health.mjs ui --port 4767 --no-open):
//   node test/structure-real-trial.mjs state --project <key> --out <file.json>
//        save the versions, questions and results of the project in a file
//   node test/structure-real-trial.mjs find --project <key> --version <name> [--like <version name>]
//        [--trial <question trial id>] [--rerun]
//        run the find questions on a version, one after the other. --like: only the questions that have a
//        find result on that other version. --trial: only the questions of that generator trial.
//        --rerun: run a question again when it has a result (the old result is replaced).
//   node test/structure-real-trial.mjs noise --project <key> --before <file.json> --version <name> [--like <name>]
//        compare the find results of a version in a saved state file with the results of now
//   node test/structure-real-trial.mjs verdict --project <key> --version <name>
//        print the verdict of a version against its parent, and the cost of its find sessions
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { tokensOf } from '../src/ui/structure-verdict.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  base: { type: 'string', default: 'http://127.0.0.1:4767' }, project: { type: 'string' }, version: { type: 'string' },
  like: { type: 'string' }, trial: { type: 'string' }, rerun: { type: 'boolean', default: false },
  out: { type: 'string' }, before: { type: 'string' }
} });

const FIND = 'context-health-map-find-v1';
const PASSED = new Set(['found', 'found-elsewhere', 'found-judged']);
let token;
async function api(method, route, body) {
  token ??= (await (await fetch(values.base + '/')).text()).match(/[0-9a-f]{48}/)?.[0];
  const response = await fetch(values.base + '/api' + route, { method,
    headers: { 'x-context-health-token': token, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  const answer = await response.json();
  if (!response.ok) throw new Error(method + ' ' + route + ': ' + (answer.error ?? response.status));
  return answer;
}
const state = () => api('GET', `/projects/${values.project}/map-versions`);
function versionOf(saved, name) {
  const found = saved.versions.find(v => v.name === name || v.id === name);
  if (!found) throw new Error('No version is named ' + name + '. Saved: ' + saved.versions.map(v => v.name).join(', '));
  return found;
}
const findResults = (saved, versionId) => new Map(saved.results.filter(r => r.versionId === versionId && r.method === FIND).map(r => [r.questionId, r]));
const cost = result => result?.run?.costUsd ?? result?.run?.total_cost_usd ?? 0;

// The find questions to use: all, or those of --like and --trial.
function chosen(saved) {
  let list = saved.questions.filter(q => q.grading === 'find' && q.inContext !== false);
  if (values.like) {
    const has = findResults(saved, versionOf(saved, values.like).id);
    list = list.filter(q => has.has(q.id));
  }
  if (values.trial) {
    const file = path.join(repo, 'out', values.project, 'map-versions', 'question-trials', values.trial, 'trial.json');
    const texts = new Set(JSON.parse(readFileSync(file, 'utf8')).questions.map(q => q.question.trim()));
    list = list.filter(q => texts.has(q.question.trim()));
  }
  return list;
}

function summary(results, questions) {
  const rows = questions.map(q => results.get(q.id)).filter(Boolean);
  const count = status => rows.filter(r => r.status === status).length;
  return { runs: rows.length, passed: rows.filter(r => PASSED.has(r.status)).length, found: count('found'), elsewhere: count('found-elsewhere'),
    judged: count('found-judged'), missed: count('missed'), review: count('needs-review'), noReference: count('no-reference'), error: count('error'),
    tokens: rows.reduce((sum, r) => sum + tokensOf(r), 0), calls: rows.reduce((sum, r) => sum + (r.steps?.length ?? 0), 0),
    costUsd: Number(rows.reduce((sum, r) => sum + cost(r), 0).toFixed(2)) };
}

const step = positionals[0];
if (step === 'state') {
  writeFileSync(values.out, JSON.stringify(await state()));
  console.log('saved ' + values.out);
} else if (step === 'find') {
  const saved = await state();
  const version = versionOf(saved, values.version);
  const questions = chosen(saved);
  const done = findResults(saved, version.id);
  console.log(`${questions.length} questions on "${version.name}"`);
  let n = 0;
  for (const q of questions) {
    n++;
    const old = done.get(q.id);
    if (old && old.status !== 'error' && !values.rerun) { console.log(`${n} kept ${old.status}`); continue; }
    let result;
    for (let attempt = 0; attempt < 3; attempt++) {
      try { result = await api('POST', `/projects/${values.project}/map-benchmark`, { versionId: version.id, questionId: q.id, rerun: true }); }
      catch (error) { result = { status: 'error', error: error.message }; }
      if (result.status !== 'error') break;
    }
    console.log(`${n} ${result.status}${result.error ? ' ' + result.error : ''} calls=${result.steps?.length ?? '-'} tokens=${tokensOf(result)} ${q.heldOut ? 'held-out ' : ''}| ${q.question.slice(0, 70)}`);
  }
  console.log(JSON.stringify(summary(findResults(await state(), version.id), questions)));
} else if (step === 'noise') {
  const before = JSON.parse(readFileSync(values.before, 'utf8'));
  const now = await state();
  const version = versionOf(now, values.version);
  const questions = chosen(now);
  const a = findResults(before, version.id);
  const b = findResults(now, version.id);
  const both = questions.filter(q => a.has(q.id) && b.has(q.id) && a.get(q.id).measuredAt !== b.get(q.id).measuredAt);
  const flips = both.filter(q => PASSED.has(a.get(q.id).status) !== PASSED.has(b.get(q.id).status));
  const changed = both.filter(q => a.get(q.id).status !== b.get(q.id).status);
  const ratios = both.map(q => tokensOf(b.get(q.id)) / tokensOf(a.get(q.id))).sort((x, y) => x - y);
  const one = summary(a, both);
  const two = summary(b, both);
  console.log(JSON.stringify({ version: version.name, questions: both.length, run1: one, run2: two,
    passedDifference: two.passed - one.passed, passFlips: flips.length, statusChanges: changed.length,
    tokenRatio: Number((two.tokens / one.tokens).toFixed(3)), perQuestionTokenRatio: { min: ratios[0]?.toFixed(2), median: ratios[Math.floor(ratios.length / 2)]?.toFixed(2), max: ratios.at(-1)?.toFixed(2) },
    changes: changed.map(q => ({ question: q.question.slice(0, 80), heldOut: q.heldOut, run1: a.get(q.id).status, run2: b.get(q.id).status })) }, null, 2));
} else if (step === 'verdict') {
  const saved = await state();
  const version = versionOf(saved, values.version);
  const comparison = saved.comparisons.find(c => c.toId === version.id);
  console.log(JSON.stringify({ version: version.name, parent: saved.versions.find(v => v.id === version.parentId)?.name ?? null,
    comparison, all: summary(findResults(saved, version.id), saved.questions) }, null, 2));
} else {
  console.error('Use state, find, noise or verdict. The usage is at the top of this file.');
  process.exit(1);
}
