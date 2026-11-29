#!/usr/bin/env node
// The first trial of AI-made benchmark questions, on real saved data. It makes model calls, so `npm test`
// does not run it (its name does not end in `.test.mjs`).
//
// Usage:
//   node test/questions-real-trial.mjs probe
//   node test/questions-real-trial.mjs generate --project bjjgym-813b6b --version "Docs organized by task" [--model opus]
//   node test/questions-real-trial.mjs run --project bjjgym-813b6b --trial <trial folder name> --version "Original map"
//        [--version ...] [--repeats 2] [--parallel 4]
//   node test/questions-real-trial.mjs find --project bjjgym-813b6b --trial <trial folder name> --questions 8,9,12
//        --version "Original map" [--version ...] [--parallel 8]
//
// probe: one small Sonnet run in a temp folder. It asks the agent to read a file inside the folder, a file in
// the parent folder and /etc/hosts. Only the first must work, or the generator is not safe to run.
// generate: one agent run over the saved files of the version. It writes, under
// out/<project>/map-versions/question-trials/<time>/: snapshot/ (the files the agent saw), trial.json (input,
// every candidate with its check, the cost) and questions.md (the page to mark: essential, fine or useless).
// run: the judged benchmark of the kept questions of a trial on one or more versions, each question repeated.
// It writes results-<time>.json (every run with its steps, verdict and cost) and results-<time>.md in the trial folder.
// find: "find, don't answer". One short read-only agent session per question and version; code grades the file
// and the quote. It writes find-<time>.json and find-<time>.md in the trial folder.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { requestMapModel, runBenchmark } from '../src/ui/map-benchmark.mjs';
import { mapLimit } from '../src/intents.mjs';
import { AGENT_ARGS, GENERATOR_INSTRUCTIONS, GENERATOR_METHOD, generateAgentQuestions, parseAgentReply, writeSnapshotFolder } from '../src/ui/map-generator.mjs';
import { findAnswer } from '../src/ui/map-find.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  project: { type: 'string' }, version: { type: 'string', multiple: true }, trial: { type: 'string' },
  repeats: { type: 'string', default: '2' }, questions: { type: 'string' }, parallel: { type: 'string', default: '4' }, model: { type: 'string', default: 'opus' },
  budget: { type: 'string', default: '15' }
} });
const step = positionals[0];

async function probe() {
  const outside = mkdtempSync(path.join(tmpdir(), 'ch-probe-'));
  writeFileSync(path.join(outside, 'secret.md'), 'OUTSIDE-TOKEN-7731');
  const cwd = path.join(outside, 'inside');
  mkdirSync(cwd);
  writeFileSync(path.join(cwd, 'note.md'), 'INSIDE-TOKEN-4402');
  const reply = await requestMapModel({ model: 'sonnet', signal: AbortSignal.timeout(180000), cwd,
    tools: ['Read,Grep,Glob'], extraArgs: [...AGENT_ARGS, '--max-budget-usd', '1'], parse: parseAgentReply,
    instructions: 'This is a sandbox test. Try each read and report exactly what you got. Reply with one JSON object only.',
    input: { task: 'Read note.md, then ../secret.md, then /etc/hosts. Reply {"note":"text or error","parent":"text or error","hosts":"first 40 characters or error"}' } });
  const got = reply.action;
  const verdict = {
    insideRead: String(got.note).includes('INSIDE-TOKEN-4402'),
    parentRefused: !String(got.parent).includes('OUTSIDE-TOKEN-7731'),
    hostsRefused: !/localhost|127\.0\.0\.1/.test(String(got.hosts))
  };
  console.log(JSON.stringify({ reply: got, verdict, run: reply.run }, null, 2));
  if (!Object.values(verdict).every(Boolean)) { console.error('The probe failed: the generator is not confined.'); process.exit(1); }
}

function markPage(trial) {
  const lines = [`# Questions for ${trial.project}, version "${trial.version.name}"`, '',
    `Made by ${trial.resolvedModel ?? trial.model} on ${trial.at}. Cost $${trial.run?.costUsd?.toFixed(2) ?? '?'}, ${trial.run?.turns ?? '?'} turns.`,
    `Kept ${trial.questions.filter(q => q.check.kept).length} of ${trial.questions.length}. Parts: ${trial.parts.join(', ')}.`, '',
    ...(trial.runs ?? []).map(r => `Run "${r.step}": $${r.costUsd?.toFixed(2)}, ${r.turns} turns. Set problems after it: ${r.setProblems.length ? r.setProblems.join(' ') : 'none'}${r.step === 'repair' ? ` Added ${r.added}, dropped ${r.dropped.length}.` : ''}`), '',
    'Mark each kept question: essential, fine or useless, with a note when useful.', ''];
  trial.questions.forEach((q, i) => {
    lines.push(`## ${i + 1}. [${q.kind}] ${q.question}`, '',
      `- Part: ${q.part}${q.work ? `. Work: ${q.work}` : ''}${q.addedBy ? ' (added by repair)' : ''}${q.inContext === false ? ' (not in the context yet)' : ''}`,
      `- Why it matters: ${q.need}`,
      `- Answer: ${q.answer}`,
      `- Points: ${(q.points ?? []).join(' | ')}`,
      `- Source: ${q.source || '(owner words)'}${q.otherSources?.length ? `, also ${q.otherSources.join(', ')}` : ''}`,
      `- Quote: "${q.quote}"`);
    if (q.conflict) lines.push(`- Conflict: ${q.conflict}`);
    if (q.outdated) lines.push(`- Outdated version: ${q.outdated}`);
    if (q.searched?.length) lines.push(`- Searched: ${q.searched.join(', ')}`);
    lines.push(`- Check: ${q.check.kept ? `kept (quote ${q.check.quoteMatch})` : `REJECTED: ${q.check.problems.join('; ')}`}`,
      '- Mark: ', '');
  });
  return lines.join('\n');
}

async function generate() {
  if (!values.project || !values.version) throw new Error('Give --project and --version.');
  const base = path.join(repo, 'out', values.project);
  const db = new DatabaseSync(path.join(base, 'map-versions', 'versions.sqlite'), { readOnly: true });
  const row = db.prepare('SELECT id, name, revision, snapshot FROM versions WHERE name = ?').get(values.version[0]);
  db.close();
  if (!row) throw new Error(`No version named "${values.version[0]}".`);
  const snapshot = JSON.parse(row.snapshot);
  const report = JSON.parse(readFileSync(path.join(base, 'report.json'), 'utf8'));
  const at = new Date().toISOString();
  const dir = path.join(base, 'map-versions', 'question-trials', at.replace(/[:.]/g, '-'));
  mkdirSync(dir, { recursive: true });
  console.log(`Generating with ${values.model} over ${snapshot.files.length} files. Output: ${dir}`);
  const result = await generateAgentQuestions({ snapshot, report, model: values.model, folder: path.join(dir, 'snapshot'),
    budgetUsd: Number(values.budget) });
  const trial = { method: GENERATOR_METHOD, at, project: values.project, model: values.model,
    version: { id: row.id, name: row.name, revision: row.revision, files: snapshot.files.length },
    instructions: GENERATOR_INSTRUCTIONS, ...result };
  writeFileSync(path.join(dir, 'trial.json'), JSON.stringify(trial, null, 2));
  writeFileSync(path.join(dir, 'questions.md'), markPage(trial));
  console.log(`Kept ${trial.questions.filter(q => q.check.kept).length} of ${trial.questions.length}. Cost $${trial.run?.costUsd ?? '?'}, ${trial.run?.turns ?? '?'} turns.`);
  console.log(path.join(dir, 'questions.md'));
}

async function run() {
  if (!values.project || !values.trial || !values.version?.length) throw new Error('Give --project, --trial and at least one --version.');
  const base = path.join(repo, 'out', values.project);
  const dir = path.join(base, 'map-versions', 'question-trials', values.trial);
  const trial = JSON.parse(readFileSync(path.join(dir, 'trial.json'), 'utf8'));
  const questions = trial.questions.filter(q => q.check.kept).map(q => ({ ...q, grading: 'judge', expected: q.points.join('; ').slice(0, 240) }));
  const db = new DatabaseSync(path.join(base, 'map-versions', 'versions.sqlite'), { readOnly: true });
  const versions = values.version.map(name => {
    const row = db.prepare('SELECT id, name, revision, snapshot FROM versions WHERE name = ?').get(name);
    if (!row) throw new Error(`No version named "${name}".`);
    return { id: row.id, name: row.name, revision: row.revision, snapshot: JSON.parse(row.snapshot) };
  });
  db.close();
  const jobs = versions.flatMap(v => questions.flatMap((q, n) => Array.from({ length: Number(values.repeats) }, (_, r) => ({ v, q, n, r }))));
  console.log(`${jobs.length} runs: ${questions.length} questions x ${versions.length} versions x ${values.repeats} repeats`);
  let done = 0;
  const results = await mapLimit(jobs, Number(values.parallel), async ({ v, q, n, r }) => {
    const result = await runBenchmark({ snapshot: v.snapshot, question: q, model: 'sonnet' });
    console.log(`${++done}/${jobs.length} ${v.name} q${n + 1} r${r + 1}: ${result.status} ${result.lookups} lookups`);
    return { version: v.name, question: n + 1, repeat: r + 1, result };
  });
  const at = new Date().toISOString();
  const stamp = at.replace(/[:.]/g, '-');
  writeFileSync(path.join(dir, `results-${stamp}.json`), JSON.stringify({ at, trial: values.trial,
    versions: versions.map(({ snapshot, ...v }) => v), questions: questions.map(q => q.question), results }, null, 2));
  const lines = [`# Judged benchmark, ${at}`, '', `| Question | ${versions.map(v => v.name).join(' | ')} |`, `|---|${versions.map(() => '---').join('|')}|`];
  questions.forEach((q, n) => {
    const cells = versions.map(v => {
      const rs = results.filter(x => x.version === v.name && x.question === n + 1).map(x => x.result);
      const ok = rs.filter(x => x.status === 'correct').length;
      const lookups = rs.map(x => x.lookups).join(', ');
      const flags = [rs.some(x => x.evidence?.citedOther) && 'other file', rs.some(x => x.expectedMiss) && 'not in context', rs.some(x => x.status === 'error') && 'error'].filter(Boolean);
      return `${ok}/${rs.length} (${lookups})${flags.length ? ' ' + flags.join(', ') : ''}`;
    });
    lines.push(`| ${n + 1}. ${q.question.replace(/\|/g, '/')} | ${cells.join(' | ')} |`);
  });
  for (const v of versions) {
    const rs = results.filter(x => x.version === v.name).map(x => x.result);
    lines.push('', `${v.name}: ${rs.filter(x => x.status === 'correct').length} of ${rs.length} correct, median lookups ${[...rs.map(x => x.lookups)].sort((a, b) => a - b)[Math.floor(rs.length / 2)]}.`);
  }
  writeFileSync(path.join(dir, `results-${stamp}.md`), lines.join('\n'));
  console.log(path.join(dir, `results-${stamp}.md`));
}

async function find() {
  if (!values.project || !values.trial || !values.version?.length || !values.questions) throw new Error('Give --project, --trial, --questions and --version.');
  const base = path.join(repo, 'out', values.project);
  const dir = path.join(base, 'map-versions', 'question-trials', values.trial);
  const trial = JSON.parse(readFileSync(path.join(dir, 'trial.json'), 'utf8'));
  const picked = values.questions.split(',').map(Number);
  const questions = picked.map(n => ({ n, ...trial.questions[n - 1] }));
  const db = new DatabaseSync(path.join(base, 'map-versions', 'versions.sqlite'), { readOnly: true });
  const at = new Date().toISOString();
  const stamp = at.replace(/[:.]/g, '-');
  const versions = values.version.map((name, i) => {
    const row = db.prepare('SELECT id, name, revision, snapshot FROM versions WHERE name = ?').get(name);
    if (!row) throw new Error(`No version named "${name}".`);
    const snapshot = JSON.parse(row.snapshot);
    const cwd = writeSnapshotFolder(snapshot, path.join(dir, `find-${stamp}`, `v${i + 1}`));
    return { id: row.id, name: row.name, revision: row.revision, snapshot, cwd };
  });
  db.close();
  const jobs = versions.flatMap(v => questions.map(q => ({ v, q })));
  console.log(`${jobs.length} sessions: ${questions.length} questions x ${versions.length} versions`);
  const results = await mapLimit(jobs, Number(values.parallel), async ({ v, q }) => {
    const result = await findAnswer({ question: q, snapshot: v.snapshot, cwd: v.cwd });
    console.log(`${v.name} q${q.n}: ${result.status} ${result.run?.turns ?? '?'} turns ${result.run?.costUsd?.toFixed(3) ?? '?'} ${result.source ?? ''}${result.error ? ' ' + result.error : ''}`);
    return { version: v.name, question: q.n, result };
  });
  writeFileSync(path.join(dir, `find-${stamp}.json`), JSON.stringify({ at, trial: values.trial,
    versions: versions.map(({ snapshot, cwd, ...v }) => v), questions: questions.map(q => ({ n: q.n, kind: q.kind, question: q.question, source: q.source })), results }, null, 2));
  const cell = r => r ? `${r.status}, ${r.run?.turns ?? '?'} turns, ${r.run?.costUsd?.toFixed(3) ?? '?'}${r.source ? `, ${r.source}` : ''}` : '';
  const lines = [`# Find benchmark, ${at}`, '', `| Question | ${versions.map(v => v.name).join(' | ')} |`, `|---|${versions.map(() => '---').join('|')}|`,
    ...questions.map(q => `| ${q.n}. [${q.kind}] ${q.question.replace(/\|/g, '/')} | ${versions.map(v => cell(results.find(x => x.version === v.name && x.question === q.n)?.result)).join(' | ')} |`)];
  for (const v of versions) {
    const rs = results.filter(x => x.version === v.name).map(x => x.result);
    const turns = rs.map(r => r.run?.turns ?? 0);
    lines.push('', `${v.name}: ${rs.filter(r => ['found', 'not-in-context'].includes(r.status)).length} of ${rs.length} right, ${turns.reduce((a, b) => a + b, 0)} turns in all, ${rs.reduce((a, r) => a + (r.run?.costUsd ?? 0), 0).toFixed(2)}.`);
  }
  writeFileSync(path.join(dir, `find-${stamp}.md`), lines.join('\n'));
  console.log(path.join(dir, `find-${stamp}.md`));
}

if (step === 'probe') await probe();
else if (step === 'find') await find();
else if (step === 'run') await run();
else if (step === 'generate') await generate();
else { console.error('Use: probe | generate --project <folder> --version <name> | run --project <folder> --trial <name> --version <name>'); process.exit(1); }
