// The fix from one test: the commands test-prompt, test-fix and test-work-close (dispatched by screen-tests.mjs). Each
// handler gets { root, outDir, toolRoot, home, values, log } and returns the JSON object that the command prints.
//   test-prompt:     { prompt }: the brief of the test in plain text (prompts/test-fix-copy-v1.md), for the owner's own
//                    agent. No model call.
//   test-fix:        one agent run (Opus) in a temporary copy of the saved files of the version (prompts/test-fix-v1.md).
//                    Code reads the folder back, and the changed files become a draft version (createChildFromFiles)
//                    and a testWork row. No file of the project changes.
//   test-work-close: marks a rewrite or a fix as discarded. A discarded fix also marks its draft version as discarded.
// The brief (testFixBrief) is built by code from the saved test, its result on the version, and the saved files: the
// likely cause and the decision are sentences by rule, with no model.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { writeRunFile } from './data-folder.mjs';
import { hasHandbook } from './gcontext.mjs';
import { jsonOf } from './intents.mjs';
import { traceRun } from './request-inspection.mjs';
import { conflictParts, savedOrder, testsOf } from './screen-questions.mjs';
import { lineCounts } from './screen-versions.mjs';
import { normalized, requestMapModel } from './ui/map-benchmark.mjs';
import { AGENT_ARGS, resolvedModelOf, runEffort, writeSnapshotFolder } from './ui/map-generator.mjs';
import { chosenExpectation, effectiveSource, evidenceSources, resultHistory, changedFiles, closeTestWork, createChildFromFiles, mapState, readSnapshot, readTestWork, saveTestWork } from './ui/map-versions.mjs';

export const TEST_FIX_TASK = 'context-health-test-fix-v1';
const SYSTEM = readFileSync(new URL('./prompts/test-fix-v1.md', import.meta.url), 'utf8').trimEnd();
const INFORMATION_SYSTEM = readFileSync(new URL('./prompts/test-fix-v2.md', import.meta.url), 'utf8').trimEnd();
const INFORMATION_COPY = readFileSync(new URL('./prompts/test-fix-copy-v2.md', import.meta.url), 'utf8').trimEnd();
const COPY = readFileSync(new URL('./prompts/test-fix-copy-v1.md', import.meta.url), 'utf8').trimEnd();
// Propose changes runs with Opus (the owner's answer 4 of the tests plan). The tools let it read and edit its folder
// only: --restricted keeps the file tools inside the folder and removes the tools that run code.
const MODEL = 'opus';
const TOOLS = ['Read', 'Grep', 'Glob', 'Edit', 'Write'];
const TIME_LIMIT_MS = 30 * 60 * 1000;
// A last limit for one agent run, never shown on the screen.
const BUDGET_USD = 5;
const MAX_STREAM_BYTES = 16 * 1024 * 1024;
const ID = /^[0-9a-f-]{36}$/;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// ---------- text helpers ----------

// The same rule as the grade (ui/map-find.mjs): marks * _ and backtick left out, case and spaces normalized.
const plain = text => normalized(String(text ?? '').replace(/[*_`]/g, ''));
const sentences = text => text.split(/(?<=[.!?:])\s+/u).map(part => part.trim()).filter(part => part.length >= 12);
function holds(text, quote) {
  const file = plain(text), words = plain(quote);
  if (!words) return false;
  return file.includes(words) || (sentences(words).length > 0 && sentences(words).every(part => file.includes(part)));
}
// The line of the quote in the text: the first line that holds its first sentence (or the line where a quote that
// runs over a line break starts). null when no line holds it.
export function lineOf(text, quote) {
  const words = plain(quote);
  if (!text || !words) return null;
  const first = sentences(words)[0] ?? words;
  const lines = String(text).split('\n');
  for (let size = 1; size <= 3; size++)
    for (let i = 0; i < lines.length; i++) if (plain(lines.slice(i, i + size).join(' ')).includes(first)) return i + 1;
  return null;
}
const day = at => { const d = new Date(at ?? ''); return Number.isNaN(d.getTime()) ? null : `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
// Only the frame of the prompt loses its long dashes. The values keep them: a quote holds the exact words of a file.
const noDash = text => String(text).replace(/[–—]/g, '-');
const fill = (template, values) => noDash(template).replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] ?? '');
const at = (file, line) => (line ? `${file}:${line}` : file);

// ---------- the test, its result and the files ----------

// The number of each saved test: its position among all saved tests, retired ones too, so a number never moves.
const testNumbers = dir => new Map(savedOrder(dir).map((id, n) => [id, n + 1]));

function checkIds(values, { version = true } = {}) {
  if (!ID.test(values.id ?? '')) throw new Error('Choose a saved test with --id.');
  if (version && !ID.test(values.version ?? '')) throw new Error('Choose a saved version with --version.');
}

// The saved test, the version and its files, and the result of the test on that version (null: not run on it).
function loadTest({ dir, id, versionId, logId, root }) {
  const saved = mapState({ dir });
  const test = saved.questions.find(q => q.id === id);
  if (!test) throw new Error('This test is not saved any more. Reload the page.');
  const version = saved.versions.find(v => v.id === versionId);
  if (!version) throw new Error('This version is not saved any more. Reload the page.');
  const snapshot = readSnapshot({ dir, versionId });
  const latest = resultHistory({dir,questionId:id}).findLast(r => r.current && r.sameFiles && r.versionId === versionId && r.method === 'context-health-test-answer-v2');
  if (latest || logId) {
    if (!latest || latest.logId !== Number(logId)) throw new Error('This result changed. Reload the test.');
    const decision = readTestWork({dir,questionId:id,kind:'decision'}).find(e => e.logId === latest.logId);
    const source = effectiveSource(readTestWork({dir,questionId:id,kind:'source'}).filter(e => e.rev === latest.rev),snapshot);
    let cause = latest.reasonCode;
    if (cause === 'conflict' && (!decision || chosenExpectation(latest,decision.pick)))
      throw new Error('Choose what is true before proposing changes.');
    if (cause === 'duplicate' && decision?.pick === 'both') throw new Error('The owner accepted both files.');
    if (!['conflict','duplicate','hard-to-find','missing-content'].includes(cause)) {
      if (latest.grade !== 'pass' || !testsOf({outDir:dir,root}).list.find(t => t.id === id)?.results[versionId]?.heavy)
        throw new Error('This result has no file change to propose.');
      cause = 'Reduce the reading needed for this answer.';
    }
    return {saved,test,version,snapshot,result:latest,numbers:testNumbers(dir),information:{decision,source,cause}};
  }
  const result = saved.results.find(r => r.versionId === versionId && r.questionId === id) ?? null;
  return { saved, test, version, snapshot, result, numbers: testNumbers(dir) };
}

// How many links from the entry files to this file. null when no link reaches it.
function linkDistance(snapshot, file) {
  const next = new Map();
  for (const link of snapshot.links ?? []) next.set(link.from, [...(next.get(link.from) ?? []), link.to]);
  const seen = new Map((snapshot.entries ?? []).map(entry => [entry, 0]));
  const queue = [...seen.keys()];
  while (queue.length) {
    const from = queue.shift();
    for (const to of next.get(from) ?? []) if (!seen.has(to)) { seen.set(to, seen.get(from) + 1); queue.push(to); }
  }
  return seen.get(file) ?? null;
}

// conflict of the generator: "<file>: <exact sentence>", with the line of that sentence in the files of the version.
function conflictOf(test, texts) {
  const parts = conflictParts(String(test.conflict ?? '').trim());
  return parts && { file: parts.file, sentence: parts.text, line: lineOf(texts.get(parts.file), parts.text) };
}

// ---------- the brief ----------

const STATUS_WORDS = {
  found: 'found in the expected file', 'found-judged': 'found', correct: 'found', 'found-elsewhere': 'found in another file',
  missed: 'missed', incorrect: 'missed', 'not-in-context': 'not in the context: the agent found no file that says this',
  'claims-found': 'the agent now cites a file', 'needs-review': 'not sure', 'no-reference': 'no file holds the expected words any more',
  error: 'the run failed'
};

// The facts of one test for the fix agent and for the prompt to copy. place: 'handbook' or 'project'.
export function testFixBrief({ test, result, snapshot, saved, numbers, information, place = 'project' }) {
  if (information) {
    const {decision,source,cause} = information;
    return { task:'context-health-test-fix-v2', question:test.question,expected:result.reference,
      actual:{answer:result.answer,citations:result.citations,marks:result.marks,flags:result.flags,coverage:result.coverage},
      source:source?.after ?? result.reference.source, duplicate:evidenceSources(result).complete,
      decision:decision ? {pick:decision.pick,passages:decision.passages} : null,pick:decision?.pick ?? null,cause,
      otherTests:saved.questions.filter(q => q.id !== test.id).map(q => ({question:q.question,answer:q.answer ?? q.expected,
        points:q.points ?? [],exact:q.grading !== 'find',quote:q.quote ?? null,source:q.source ?? q.expectedFile})),entryFiles:snapshot.entries };
  }
  const texts = new Map(snapshot.files.map(file => [file.path, file.text]));
  // An old test with an expected file (grading source) has its file in expectedFile.
  const source = test.source || test.expectedFile || null;
  const gap = test.inContext === false || !source;
  const conflict = conflictOf(test, texts);
  const steps = result?.steps ?? [];
  const read = [...new Set(steps.filter(s => s.tool === 'Read' && s.path).map(s => s.path))];
  const searches = steps.filter(s => s.tool !== 'Read' && s.query).map(s => s.query);
  const cited = result?.finding?.source ? String(result.finding.source).replace(/^\.\//, '') : null;
  const citedQuote = result?.finding?.quote || null;
  const citedLine = cited ? lineOf(texts.get(cited), citedQuote) : null;
  const sourceLine = gap ? null : lineOf(texts.get(source), test.quote);
  const marks = Array.isArray(result?.pointCheck?.points) && result.pointCheck.points.length === (test.points ?? []).length
    ? result.pointCheck.points : null;
  const said = (test.corrections ?? []).find(c => c?.said)?.at ?? test.createdAt ?? null;

  let cause;
  if (!result) cause = 'The test has not run on this version yet.';
  else if (result.status === 'error') cause = 'The run of the test failed, so nothing is known about the files.';
  else if (gap && result.status === 'claims-found') cause = `No file said it when the test was written. The agent now cites ${at(cited, citedLine)}.`;
  else if (gap && conflict) cause = `No file says it, and ${at(conflict.file, conflict.line)} says the opposite.`;
  else if (gap) cause = `No file says it. The agent searched for: ${searches.length ? searches.map(q => `"${q}"`).join(', ') : 'nothing'}.`;
  else if (result.status === 'found-elsewhere') cause = `The same fact is in ${at(source, sourceLine)} and ${at(cited, citedLine)}.`;
  else if (['found', 'found-judged', 'correct'].includes(result.status)) cause = `The agent found it in ${at(cited ?? source, citedLine ?? sourceLine)}.`;
  else if (read.includes(source)) cause = `The agent read ${source}, but did not cite the expected words.`;
  else {
    const links = linkDistance(snapshot, source);
    cause = `The agent read ${read.length} ${read.length === 1 ? 'file' : 'files'} and searched ${searches.length} ${searches.length === 1 ? 'time' : 'times'}, and did not reach ${source}, ${links === null ? 'which no link reaches from the start' : `which is ${links} ${links === 1 ? 'link' : 'links'} from the start`}.`;
  }

  const pick = test.decision?.pick ?? null;
  const decision = {
    owner: conflict ? `What the owner said is true. ${conflict.file} line ${conflict.line ?? '?'} says the opposite: "${conflict.sentence}"`
      : `What the owner said is true. Write it in the ${place}.`,
    context: `What ${conflict?.file ?? 'the files'} ${conflict ? 'says' : 'say'} is true. The expected answer must change, not the files.`,
    both: `Both files are right places for this fact: ${source} and ${cited ?? 'the cited file'}. Keep both.`,
    clean: `Keep the fact in one file. The expected file is ${source}. Other files link to it.`,
    other: `Keep the fact in one file. The expected file is ${cited ?? 'the file the agent cited'}.`
  }[pick] ?? null;

  // The other tests whose exact words are in the files of this test, so the agent keeps those words when it can.
  const files = [...new Set([source, cited, conflict?.file, ...(test.accepted ?? [])].filter(file => file && texts.has(file)))];
  const otherTests = saved.questions.filter(q => q.id !== test.id && q.quote && q.inContext !== false).flatMap(q => {
    const file = files.find(f => holds(texts.get(f), q.quote));
    return file ? [{ n: numbers.get(q.id) ?? null, question: q.question, file, words: q.quote }] : [];
  });

  return {
    task: TEST_FIX_TASK, question: test.question, kind: test.kind ?? null, work: test.work ?? null, need: test.need ?? null,
    expected: { answer: test.answer ?? null, points: test.points ?? [],
      ...(gap ? { source: null, ownerWords: test.quote ?? test.expected ?? null, said: day(said) }
        : { source, line: sourceLine, words: test.quote ?? null }),
      accepted: test.accepted ?? [] },
    actual: result ? { status: result.status, file: cited, line: citedLine, words: citedQuote, read, searches,
      steps: steps.map(s => ({ tool: s.tool, path: s.path ?? null, query: s.query ?? null })),
      points: marks ? (test.points ?? []).map((point, n) => ({ point, found: marks[n] === true })) : null } : null,
    decision, pick, cause, otherTests, entryFiles: snapshot.entries ?? []
  };
}

// The brief as plain text, in the frame of prompts/test-fix-copy-v1.md, for a Claude Code session of the owner.
export function copyPrompt({ brief, root, place, version }) {
  if (brief.task === 'context-health-test-fix-v2') return fill(INFORMATION_COPY,{root,place,brief:JSON.stringify(brief,null,2)});
  const { expected, actual } = brief;
  const about = [brief.kind || brief.work ? `Kind: ${brief.kind ?? 'not set'}.${brief.work ? ` It serves this work: ${brief.work}.` : ''}` : null,
    brief.need ? `If the agent does not know it: ${brief.need}` : null].filter(Boolean).join('\n');
  const expectedText = [expected.answer ?? '', expected.points.length ? ['A good answer has these points:', ...expected.points.map(p => `- ${p}`)].join('\n') : '',
    expected.source && !expected.words ? `The expected file is ${expected.source}.`
      : expected.source ? `The exact words, from ${expected.source}${expected.line ? ` (line ${expected.line})` : ''}:\n"${expected.words}"`
      : `No file says this yet. The source is the words of the owner${expected.said ? ` on ${expected.said}` : ''}:\n"${expected.ownerWords}"`,
    expected.accepted.length ? `The owner also accepts these files: ${expected.accepted.join(', ')}.` : ''].filter(Boolean).join('\n\n');
  let actualText = `On the version "${version}": the test has not run yet.`;
  if (actual) {
    const lines = [`On the version "${version}". Result: ${STATUS_WORDS[actual.status] ?? actual.status}.`];
    lines.push(actual.file ? `It answered from ${actual.file}${actual.line ? ` (line ${actual.line})` : ''}:\n"${actual.words ?? ''}"` : 'It cited no file.');
    if (actual.steps.length) {
      lines.push(`It took ${actual.steps.length} ${actual.steps.length === 1 ? 'step' : 'steps'}. In order:`);
      actual.steps.forEach((s, n) => lines.push(`${n + 1}. ${s.tool === 'Read' ? `Read ${s.path}` : s.tool === 'Grep' ? `Search "${s.query ?? ''}" in ${!s.path || s.path === '.' ? 'the whole project' : s.path}`
        : s.tool === 'Glob' ? `List files "${s.query ?? ''}"` : `${s.tool}${s.path ? ` ${s.path}` : ''}`}`));
    }
    if (actual.points) lines.push(['The points in its answer:', ...actual.points.map(p => `- ${p.found ? 'yes' : 'no'}: ${p.point}`)].join('\n'));
    actualText = lines.join('\n');
  }
  const others = brief.otherTests.length
    ? brief.otherTests.map(t => `- Test ${t.n ?? '?'} ("${t.question}") quotes ${t.file}: "${t.words}"`).join('\n')
    : 'None.';
  return fill(COPY, { root, place, entryFiles: brief.entryFiles.join(', ') || 'none', question: brief.question, about,
    expected: expectedText, actual: actualText, cause: brief.cause, decision: brief.decision ?? 'The owner made no decision yet.', otherTests: others });
}

const placeOf = (root, home) => (hasHandbook(root, home) ? 'handbook' : 'project');

// ---------- test-prompt ----------

export async function testPrompt({ root, outDir, home, values }) {
  checkIds(values);
  const loaded = loadTest({ dir: outDir, id: values.id, versionId: values.version,logId:values.result,root });
  const place = placeOf(root, home);
  const brief = testFixBrief({ ...loaded, place });
  return { prompt: copyPrompt({ brief, root, place, version: loaded.version.name }) };
}

// ---------- test-fix ----------

// The files of the folder after the agent, in the form of a saved map: every saved file (removed when it is gone), and
// each new Markdown file. A path with a part that starts with a dot is not a context file.
function folderFiles(folder, snapshot) {
  const files = snapshot.files.map(file => {
    const full = path.join(folder, file.path);
    return existsSync(full) ? { path: file.path, text: readFileSync(full, 'utf8') } : null;
  }).filter(Boolean);
  const known = new Set(snapshot.files.map(file => file.path));
  const walk = rel => {
    for (const entry of readdirSync(path.join(folder, rel), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(child);
      else if (entry.isFile() && child.endsWith('.md') && !known.has(child)) files.push({ path: child, text: readFileSync(path.join(folder, child), 'utf8') });
    }
  };
  walk('');
  return { files };
}

// The patch of one changed file, by git diff --no-index on two temporary files. It applies with git apply -p1, as the
// prepared patches of screen-versions.mjs.
function patchOf(change) {
  const folder = mkdtempSync(path.join(os.tmpdir(), 'context-health-patch-'));
  try {
    const side = (name, text) => {
      if (text === null) return '/dev/null';
      const file = path.join(folder, name, change.path);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, text);
      return `${name}/${change.path}`;
    };
    const args = ['diff', '--no-index', '--no-color', '--no-prefix', side('a', change.before), side('b', change.after)];
    let out = '';
    try { out = execFileSync('git', args, { cwd: folder, encoding: 'utf8' }); } catch (error) { out = String(error.stdout ?? ''); }
    return out.replace(/^diff --git \S+ \S+$/m, `diff --git a/${change.path} b/${change.path}`);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

function uniqueDraftName(versions, n) {
  const base = `Fix for test ${n ?? ''}`.trim();
  const names = new Set(versions.map(v => v.name));
  let name = base;
  for (let k = 2; names.has(name); k++) name = `${base} (${k})`;
  return name;
}

function fixReply(result) {
  let summary = null;
  try { summary = String(jsonOf(result.text)?.summary ?? '').trim() || null; } catch { /* no JSON: the files speak */ }
  return { summary, resolvedModel: resolvedModelOf(result), run: runEffort(result) };
}

export async function testFix({ root, outDir, home, values, log }) {
  checkIds(values);
  const dir = outDir, id = values.id, versionId = values.version;
  const loaded = loadTest({ dir, id, versionId, logId:values.result,root });
  // One open proposal for each test. An empty or failed one is closed by the new run, once the test and the version
  // are known to be saved.
  const open = readTestWork({ dir, questionId: id, kind: 'fix', open: true });
  if (open.some(work => work.status === 'ready')) throw new Error('A proposal for this test is open. Use it or discard it first.');
  for (const work of open) closeTestWork({ dir, id: work.id });
  const { saved, snapshot, numbers } = loaded;
  const brief = testFixBrief({ ...loaded, place: placeOf(root, home) });
  const n = numbers.get(id) ?? null;
  const base = { parentId: versionId, draftId: null, draftName: null, files: [], quotesGone: [], decision: brief.pick, reason: null, summary: null, trace: null, model: null };
  const controller = new AbortController();
  const stop = () => controller.abort();
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  const runFile = path.join(dir, 'map-versions', 'test-fix-run.json');
  let work = null;
  try {
    work = mkdtempSync(path.join(os.tmpdir(), 'context-health-test-fix-'));
    const cwd = writeSnapshotFolder(snapshot, path.join(work, 'files'));
    // traceRunId: the recorded run of the agent, for the live link of the page (viewer/server/screen.ts). The file is
    // deleted at the end.
    const info = { pid: process.pid, versionId, testId: id, startedAt: new Date().toISOString(), traceRunId: randomUUID() };
    writeRunFile(runFile, info);
    let trace = null;
    let reply;
    try {
      log(`Proposing changes for test ${n ?? id} on ${loaded.version.name}`);
      reply = await traceRun({ dir, root, operation: 'test-fix', versionId, revision: snapshot.revision, id: info.traceRunId }, () =>
        requestMapModel({ model: MODEL, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(TIME_LIMIT_MS)]),
          instructions: loaded.information ? INFORMATION_SYSTEM : SYSTEM, tools: TOOLS, cwd, extraArgs: [...AGENT_ARGS, '--max-budget-usd', String(BUDGET_USD)],
          permissionMode: 'acceptEdits', maxOutputBytes: MAX_STREAM_BYTES, parse: fixReply, input: brief,
          label: `Propose changes for test ${n ?? ''}`.trim(), onCall: call => { trace ??= call; } }));
    } catch (error) {
      return { work: saveTestWork({ dir, questionId: id, kind: 'fix', status: 'failed', data: { ...base, reason: error.message, trace } }) };
    }
    const done = { ...base, summary: reply.summary, trace, model: reply.resolvedModel };
    // Code reads the folder back. The answer of the agent is not trusted for what changed. A folder that code cannot
    // read back or save (a folder where a file was, a name the store refuses, a file too large) gives a failed proposal
    // that keeps the recorded call. The draft is saved last, so a failure before it leaves no version.
    let ready;
    try {
      const after = folderFiles(cwd, snapshot);
      const changes = changedFiles(snapshot, after);
      if (!changes.length)
        return { work: saveTestWork({ dir, questionId: id, kind: 'fix', status: 'empty', data: { ...done, reason: 'The agent proposed no change.' } }) };
      // The other tests whose exact words were in a file of the parent and are in no file of the draft.
      const quotesGone = saved.questions.filter(q => q.id !== id && q.quote && q.inContext !== false).flatMap(q => {
        const file = snapshot.files.find(f => holds(f.text, q.quote));
        return file && !after.files.some(f => holds(f.text, q.quote)) ? [{ testId: q.id, n: numbers.get(q.id) ?? null, file: file.path }] : [];
      });
      const files = changes.map(change => ({ path: change.path, status: change.kind, patch: patchOf(change), ...lineCounts(change.before, change.after) }));
      const draftName = uniqueDraftName(saved.versions, n);
      const made = createChildFromFiles({ dir, root, versionId, revision: snapshot.revision, name: draftName,
        fixWork:{ questionId:id,logId:values.result,decisionId:loaded.information?.decision?.id,questionRevision:loaded.test.revision,
          data:{...done,draftName,files,quotesGone} }, files: changes.map(change => ({ path: change.path, text: change.after })),
        metadata: { draft: true, source: 'test-fix', testId: id, fixes: [{ id: `test:${id}`, name: `Fix for test ${n ?? ''}`.trim() }] } });
      ready = made.work;
    } catch (error) {
      return { work: saveTestWork({ dir, questionId: id, kind: 'fix', status: 'failed',
        data: { ...done, reason: `The changes of the agent could not be saved: ${error.message}` } }) };
    }
    return { work: ready };
  } finally {
    try { if (work) rmSync(work, { recursive: true, force: true }); rmSync(runFile, { force: true }); } finally {
      process.off('SIGTERM', stop);
      process.off('SIGINT', stop);
    }
  }
}

// ---------- test-work-close ----------

export async function testWorkClose({ outDir, values }) {
  if (!ID.test(values.work ?? '')) throw new Error('Choose a saved proposal with --work.');
  return { work: closeTestWork({ dir: outDir, id: values.work }) };
}
