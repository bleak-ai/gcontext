// The questions and the map of the project screen (screen.mjs).
//   questions: the questions a good context must let an agent answer, with their result on the current files and on
//              the map from before the first applied fix ("before your fixes"), and new questions suggested from the
//              sessions (what agents needed and had to search for). It makes no model call.
//   map:       the context files, their links and their distance from the start files, now and before the fixes.
// The questions run with `context-health questions-run <folder> --yes` (one bench run for each map, paid).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { resultsOf, verdictOf } from './bench.mjs';
import { addTokens } from './rule-check.mjs';
import { CHUNK_SIZE, entryExcerpts, excerpt } from './ui/map-benchmark.mjs';
import { addQuestion, createVersion, mapWorkingState, projectContents, readSnapshot, removeQuestion } from './ui/map-versions.mjs';

const SESSION = 'session:';
const byTime = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

// ---------- the map ----------

// Distance from the start files: one step per link or mention, no step for an @ import. The same count for every map,
// so a change of distance comes from the files.
function distances(contents) {
  const out = new Map(contents.entries.map(entry => [entry, 0]));
  const next = new Map();
  for (const link of contents.links) (next.get(link.from) ?? next.set(link.from, []).get(link.from)).push(link);
  const queue = [...contents.entries];
  while (queue.length) {
    const from = queue.shift();
    for (const link of next.get(from) ?? []) {
      const steps = out.get(from) + (link.via === 'import' ? 0 : 1);
      if (out.has(link.to) && out.get(link.to) <= steps) continue;
      out.set(link.to, steps);
      if (link.via === 'import') queue.unshift(link.to); else queue.push(link.to);
    }
  }
  return out;
}

export function mapOf(contents) {
  const steps = distances(contents);
  const files = contents.files.map(file => ({ path: file.path, steps: steps.get(file.path) ?? null, tokens: Math.round(file.text.length / 4) }))
    .sort((a, b) => (a.steps ?? 99) - (b.steps ?? 99) || a.path.localeCompare(b.path));
  const seen = new Set();
  const links = contents.links.filter(link => {
    const key = `${link.from}>${link.to}`;
    if (link.from === link.to || seen.has(key)) return false;
    seen.add(key);
    return true;
  }).map(({ from, to, via }) => ({ from, to, via }));
  return { entries: contents.entries, files, links };
}

function compare(before, now) {
  if (!before) return null;
  const old = new Map(before.files.map(file => [file.path, file.steps]));
  const fresh = new Map(now.files.map(file => [file.path, file.steps]));
  const far = steps => steps ?? Infinity;
  const linkKeys = map => new Set(map.links.map(link => `${link.from}>${link.to}`));
  const oldLinks = linkKeys(before), newLinks = linkKeys(now);
  const reached = map => map.files.filter(file => file.steps !== null).length;
  const average = map => {
    const near = map.files.filter(file => file.steps !== null);
    return near.length ? Math.round(near.reduce((sum, file) => sum + file.steps, 0) / near.length * 10) / 10 : null;
  };
  return {
    added: now.files.filter(file => !old.has(file.path)).map(file => file.path),
    removed: before.files.filter(file => !fresh.has(file.path)).map(file => file.path),
    closer: now.files.filter(file => old.has(file.path) && far(file.steps) < far(old.get(file.path))).map(file => ({ path: file.path, from: old.get(file.path), to: file.steps })),
    farther: now.files.filter(file => old.has(file.path) && far(file.steps) > far(old.get(file.path))).map(file => ({ path: file.path, from: old.get(file.path), to: file.steps })),
    linksAdded: [...newLinks].filter(key => !oldLinks.has(key)).length,
    linksRemoved: [...oldLinks].filter(key => !newLinks.has(key)).length,
    reached: { before: reached(before), now: reached(now) },
    files: { before: before.files.length, now: now.files.length },
    average: { before: average(before), now: average(now) },
  };
}

// ---------- the questions ----------

// The map from before the fixes: the newest saved map made before the first applied fix. null with no applied fix.
export function baselineOf(versions, applied) {
  const first = applied.map(item => item.at).filter(Boolean).sort()[0];
  if (!first) return null;
  return versions.filter(version => version.createdAt <= first).sort(byTime).at(-1) ?? null;
}

const originOf = question => question.intentId?.startsWith(SESSION) ? 'session' : question.intentId || question.grading === 'find' ? 'generated' : 'hand';

function tally(questions, result, versionId) {
  const counts = { versionId, found: 0, missed: 0, waiting: 0, notRun: 0, total: questions.length };
  if (!versionId) return { ...counts, notRun: questions.length };
  for (const question of questions) {
    const verdict = verdictOf(result(versionId, question.id));
    counts[verdict === 'not-run' ? 'notRun' : verdict] += 1;
  }
  return counts;
}

// The heading of a file, as a short topic for a question: "Belief generation" gives "belief generation".
function topicOf(root, file, name) {
  let heading = null;
  try { heading = /^#\s+(.+)$/m.exec(readFileSync(path.join(root, file), 'utf8'))?.[1]?.trim() ?? null; } catch { /* the file is gone */ }
  if (!heading) heading = path.basename(file, path.extname(file)).replace(/[-_]+/g, ' ');
  if (heading.toLowerCase() === name.toLowerCase()) return `what ${name} is and how to work on it`;
  const topic = /^[A-Z][a-z]/.test(heading) ? heading[0].toLowerCase() + heading.slice(1) : heading;
  return topic.includes(' ') ? topic : `the ${topic}`;
}

// What agents needed in past sessions and did not reach through a link: each such file is a question with the file
// as its expected answer. Free: it reads the saved report.
function suggestionsOf({ root, report, questions, files }) {
  const goals = new Map();
  for (const session of report?.intents?.sessions ?? []) for (const intent of session.intents ?? []) goals.set(`${session.sessionId}:${intent.id}`, intent.goal);
  const started = new Map((report?.sessions?.list ?? []).map(s => [s.sessionId, s.startedAt]));
  const asked = new Set(questions.map(q => q.expectedFile).filter(Boolean));
  const onMap = new Set(files);
  const byFile = new Map();
  for (const session of report?.needs?.sessions ?? []) for (const intent of session.intents ?? []) for (const need of intent.needs ?? []) {
    if (!['search', 'no_path'].includes(need.state) || need.scope !== 'project' || !need.exists || !onMap.has(need.path) || asked.has(need.path)) continue;
    const item = byFile.get(need.path) ?? { file: need.path, seen: [] };
    if (!item.seen.some(seen => seen.sessionId === session.sessionId)) item.seen.push({ sessionId: session.sessionId, startedAt: started.get(session.sessionId) ?? null,
      intentId: intent.intentId, goal: goals.get(`${session.sessionId}:${intent.intentId}`) ?? null, how: need.state, linked: need.map?.reach === 'path' });
    byFile.set(need.path, item);
  }
  const name = path.basename(root);
  const list = [...byFile.values()].sort((a, b) => b.seen.length - a.seen.length || a.file.localeCompare(b.file)).slice(0, 8).map(item => {
    const first = item.seen[0];
    return { key: item.file, question: `Which file explains ${topicOf(root, item.file, name)}?`, expectedFile: item.file,
      sessions: item.seen.length, sessionId: first.sessionId, intentId: first.intentId, startedAt: first.startedAt, goal: first.goal,
      why: first.how === 'no_path' ? 'No file links to it, and the agent needed it.'
        : first.linked ? 'A link leads to it, but the agent searched for it instead.' : 'The agent had to search for this file: no link led to it.' };
  });
  // Two files with the same heading would give the same question, which the store refuses: the file names it then.
  const taken = new Set(questions.map(q => q.question.trim().toLowerCase()));
  return list.map(item => {
    const text = taken.has(item.question.toLowerCase()) ? `${item.question.slice(0, -1)} (${item.expectedFile})?` : item.question;
    taken.add(text.toLowerCase());
    return { ...item, question: text };
  }).filter(item => !questions.some(q => q.question.trim().toLowerCase() === item.question.toLowerCase()));
}

// The questions and the map for the project screen.
export function questionsAndMap({ root, outDir, report, applied }) {
  let working = null, saved = { versions: [], questions: [], results: [] }, contents = null, problem = null;
  try {
    mkdirSync(outDir, { recursive: true });
    ({ saved, working } = mapWorkingState({ dir: outDir, root }));
    contents = projectContents({ dir: outDir, root });
  } catch (error) { problem = error.message; }
  const versions = [...saved.versions].sort(byTime);
  const result = resultsOf(saved);
  const baseline = baselineOf(versions, applied);
  const nowId = working?.versionId ?? null;
  const filesChanged = !working || working.filesChanged;
  // A run saves the current files as a new map when they changed, so the map before the fixes is then a map of its own
  // even when it is the closest saved map now.
  const before = baseline && (baseline.id !== nowId || filesChanged) ? baseline : null;
  const questions = saved.questions;
  const verdict = (versionId, id) => versionId ? verdictOf(result(versionId, id)) : 'not-run';
  const list = questions.map(q => {
    const now = nowId ? result(nowId, q.id) : null;
    const origin = originOf(q);
    const [sessionId, intentId] = origin === 'session' ? q.intentId.slice(SESSION.length).split(':') : [];
    return { id: q.id, question: q.question, expected: q.grading === 'source' ? null : q.expected, expectedFile: q.grading === 'source' ? q.expectedFile : q.source ?? null,
      origin, from: origin === 'session' ? { sessionId, intentId, goal: q.intentLabel } : null,
      now: verdict(nowId, q.id), before: before ? verdict(before.id, q.id) : null,
      answer: now ? (now.finding?.quote ?? now.answer ?? null) || null : null, citedFile: now?.source || null, route: now?.evidence?.route ?? null };
  });
  const nowMap = contents ? mapOf(contents) : null;
  let beforeMap = null;
  if (baseline && nowMap) { try { beforeMap = mapOf(readSnapshot({ dir: outDir, versionId: baseline.id })); } catch { beforeMap = null; } }
  return {
    questions: {
      problem, filesChanged,
      now: { ...tally(questions, result, nowId), name: working?.name ?? null },
      before: before ? { ...tally(questions, result, before.id), name: before.name, at: before.createdAt } : null,
      list,
      suggestions: contents ? suggestionsOf({ root, report, questions, files: contents.files.map(file => file.path) }) : [],
      // The questions that a run would answer: on the current files (all of them when the files changed) and before.
      toRun: { now: filesChanged ? questions.length : list.filter(q => q.now === 'not-run').length,
        before: before ? list.filter(q => q.before === 'not-run').length : 0 },
    },
    map: nowMap && { now: nowMap, before: beforeMap, beforeName: baseline?.name ?? null, beforeAt: baseline?.createdAt ?? null, changes: compare(beforeMap, nowMap) },
    // The result of the questions on the map just before a fix and on the newest map after it.
    // Only the questions with a result on both maps count, so the two numbers measure the same questions.
    effectOf(at) {
      const ran = version => questions.some(q => verdictOf(result(version.id, q.id)) !== 'not-run');
      const before = versions.filter(v => v.createdAt <= at).reverse().find(ran);
      const after = versions.filter(v => v.createdAt > at).reverse().find(ran);
      if (!before || !after) return null;
      const both = questions.filter(q => verdictOf(result(before.id, q.id)) !== 'not-run' && verdictOf(result(after.id, q.id)) !== 'not-run');
      if (!both.length) return null;
      const found = version => both.filter(q => verdictOf(result(version.id, q.id)) === 'found').length;
      return { before: { found: found(before), answered: both.length }, after: { found: found(after), answered: both.length }, left: questions.length - both.length };
    },
  };
}

// ---------- the tests of the new screen ----------

const tokensOf = chars => Math.round(chars / 4);

// The files that a test opened, in order, with the tokens of the text it got: the start files (the same budget as
// the run), then each read of its steps (one chunk from the offset). A find run (method find) has its own steps with
// the characters it read. The same file twice is one row with the sum. The tokens of the text, not the usage of the model.
export function openedFiles(result, snapshot) {
  const rows = new Map();
  const add = (file, chars) => rows.set(file, (rows.get(file) ?? 0) + tokensOf(chars));
  if (String(result.method ?? '').includes('find')) {
    for (const step of result.steps ?? []) if (step.tool === 'Read' && step.path) add(step.path, Number(step.chars) || 0);
  } else {
    if (!snapshot) return null;
    const files = new Map(snapshot.files.map(file => [file.path, file]));
    try { for (const part of entryExcerpts(snapshot, files)) add(part.path, part.text.length); } catch { return null; }
    for (const step of result.steps ?? []) {
      const file = step.action === 'read' && files.get(step.path);
      if (!file) continue;
      const offset = Number(step.offset) || 0;
      if (offset > file.text.length) continue;
      add(step.path, excerpt(file, offset, CHUNK_SIZE).text.length);
    }
  }
  return [...rows].map(([file, tokens]) => ({ path: file, tokens }));
}

// The recorded call of a result: { runId, callId } of its first model call in the trace, or null. Results saved before
// the bench kept it have none, and then the screen shows no link.
const TRACE_ID = /^[A-Za-z0-9._:-]+$/;
export const traceOf = row => TRACE_ID.test(row?.trace?.runId ?? '') && TRACE_ID.test(row?.trace?.callId ?? '')
  ? { runId: row.trace.runId, callId: row.trace.callId } : null;

// Each test with its result on every saved version. No key for a version = not run there.
// started: the start of each session, for the test that came from a session.
export function testsOf({ outDir, root, started = new Map() }) {
  let saved = { versions: [], questions: [], results: [] }, problem = null;
  try { ({ saved } = mapWorkingState({ dir: outDir, root })); } catch (error) { problem = error.message; }
  const result = resultsOf(saved);
  const snapshots = new Map();
  const snapshotOf = id => {
    if (!snapshots.has(id)) { try { snapshots.set(id, readSnapshot({ dir: outDir, versionId: id })); } catch { snapshots.set(id, null); } }
    return snapshots.get(id);
  };
  const list = saved.questions.map(q => {
    const origin = originOf(q);
    const sessionId = origin === 'session' ? q.intentId.slice(SESSION.length).split(':')[0] : null;
    const results = {};
    for (const version of saved.versions) {
      const row = result(version.id, q.id);
      const verdict = verdictOf(row);
      if (verdict === 'not-run') continue;
      const files = openedFiles(row, snapshotOf(version.id));
      results[version.id] = { verdict, seconds: Number.isFinite(row.elapsedMs) ? Math.round(row.elapsedMs / 100) / 10 : null,
        files: files ?? [], tokens: files ? files.reduce((sum, file) => sum + file.tokens, 0) : null,
        citedFile: row.source || null, answer: (row.finding?.quote ?? row.answer ?? null) || null, at: row.measuredAt ?? null,
        trace: traceOf(row) };
    }
    return { id: q.id, question: q.question, expectedFile: q.grading === 'source' ? q.expectedFile : q.source ?? null,
      expected: q.grading === 'source' ? null : q.expected ?? null, intentId: q.recurringId ?? null,
      from: sessionId ? { sessionId, startedAt: started.get(sessionId) ?? null } : null, results };
  });
  return { list, problem };
}

// ---------- the actions ----------

// A question by hand (words or a file as the answer) or from a suggestion of the sessions (--session <id>:<intent>).
export function addScreenQuestion({ root, outDir, question, expected, expectedFile, session, goal, intent }) {
  if (expectedFile && !existsSync(path.join(root, expectedFile))) throw new Error(`${expectedFile} is not a file of the project.`);
  mkdirSync(outDir, { recursive: true });
  const from = session ? { intentId: `${SESSION}${session}`, intentLabel: goal || 'A past session' } : {};
  addQuestion({ dir: outDir, root, question, ...(expectedFile ? { expectedFile } : { expected }), ...from, ...(intent && { recurringId: intent }) });
  return { ok: true };
}

// The tokens of the benchmark runs that started at or after `since`, from their recorded traces (traces/runs).
export function runTokens(outDir, since) {
  const folder = path.join(outDir, 'traces', 'runs');
  if (!existsSync(folder)) return 0;
  let tokens = 0;
  for (const name of readdirSync(folder)) {
    if (!name.includes('_run-benchmark-questions_') || !name.endsWith('.jsonl')) continue;
    const lines = readFileSync(path.join(folder, name), 'utf8').split('\n').filter(Boolean);
    let run = null;
    try { run = JSON.parse(lines[0]); } catch { continue; }
    if (run?.type !== 'run' || !(run.startedAt >= since)) continue;
    for (const line of lines) {
      let event;
      try { event = JSON.parse(line); } catch { continue; }
      const usage = event.type === 'call.end' ? event.usage : null;
      if (usage) tokens += (usage.input || 0) + (usage.output || 0) + (usage.cacheRead || 0) + (usage.cacheWrite || 0);
    }
  }
  return tokens;
}

// "Current files 2026-12-04 15:20:07": a saved map name must be unique, and a fix and a run can save two in one minute.
export function uniqueName(versions) {
  const base = `Current files ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`;
  const names = new Set(versions.map(version => version.name));
  let name = base;
  for (let n = 2; names.has(name); n++) name = `${base} (${n})`;
  return name;
}

// Delete a question and its results on every saved map. The measure then counts one question less, before and now.
export function removeScreenQuestion({ outDir, id }) {
  removeQuestion({ dir: outDir, questionId: id });
  return { ok: true };
}

// Run the tests that have no result on one version. Paid: Sonnet, one call per test.
// versionId: that saved version (a draft, for example). With no versionId: the files now, saved first as a new version
// when they differ from every saved version, so the count is the count the page showed (all the tests).
// byMap: the old run of the Questions view, on the files now and on the map from before the fixes.
// questionId: only that test, also when it has a result on the version (the new result replaces it). One call.
export async function runQuestions({ root, outDir, toolRoot, applied, expect, log, versionId = null, byMap = false, questionId = null }) {
  if (questionId && byMap) throw new Error('Run one test on a version, not by the map.');
  if (versionId) return runOnVersion({ root, outDir, toolRoot, expect, log, versionId, questionId });
  if (!byMap) {
    let { saved, working } = mapWorkingState({ dir: outDir, root });
    if (!saved.questions.length) throw new Error('Add a test first.');
    if (questionId && !saved.questions.some(q => q.id === questionId)) throw new Error('This test is not saved any more. Reload the page.');
    if (!working || working.filesChanged) {
      if (!questionId && expect !== undefined && expect !== saved.questions.length) throw new Error('The tests changed since the page showed them. Reload the page and run again.');
      createVersion({ dir: outDir, root, name: uniqueName(saved.versions), matchWorking: true });
      ({ saved, working } = mapWorkingState({ dir: outDir, root }));
    }
    return runOnVersion({ root, outDir, toolRoot, expect, log, versionId: working.versionId, questionId });
  }
  // The run answers what the screen showed and the person confirmed, never more.
  if (expect !== undefined) {
    const shown = questionsAndMap({ root, outDir, report: null, applied }).questions.toRun;
    if (shown.now + shown.before !== expect) throw new Error('The questions changed since the page showed them. Reload the page and run again.');
  }
  let { saved, working } = mapWorkingState({ dir: outDir, root });
  if (!saved.questions.length) throw new Error('Add a question first.');
  if (!working || working.filesChanged) {
    createVersion({ dir: outDir, root, name: uniqueName(saved.versions), matchWorking: true });
    ({ saved, working } = mapWorkingState({ dir: outDir, root }));
  }
  const baseline = baselineOf(saved.versions, applied);
  const targets = [...new Set([working.versionId, baseline?.id].filter(Boolean))];
  let failed = 0;
  const started = new Date().toISOString();
  for (const versionId of targets) {
    log(`Running the questions on ${saved.versions.find(v => v.id === versionId)?.name ?? versionId}`);
    const code = await new Promise(resolve => {
      const child = spawn(process.execPath, [path.join(toolRoot, 'bin', 'context-health.mjs'), 'bench', root, '--run', `--version=${versionId}`, '--yes'],
        { stdio: ['ignore', 'ignore', 'inherit'] });
      child.on('exit', resolve);
      child.on('error', () => resolve(1));
    });
    if (code !== 0) failed += 1;
  }
  // The header counts these tokens with the tokens of the checks.
  addTokens(outDir, 'questions', runTokens(outDir, started));
  if (failed) throw new Error('A run of the questions failed. Run them again; the questions that have a result do not run twice.');
  return { ran: targets.length };
}

async function runOnVersion({ root, outDir, toolRoot, expect, log, versionId, questionId = null }) {
  const { saved } = mapWorkingState({ dir: outDir, root });
  const version = saved.versions.find(item => item.id === versionId);
  if (!version) throw new Error('This version is not saved any more. Reload the page.');
  if (!saved.questions.length) throw new Error('Add a test first.');
  // One test: the page showed it, so it must still be saved. All tests: the count must be the count the page showed.
  const question = questionId ? saved.questions.find(q => q.id === questionId) : null;
  if (questionId && !question) throw new Error('This test is not saved any more. Reload the page.');
  if (!questionId) {
    const result = resultsOf(saved);
    const missing = saved.questions.filter(q => verdictOf(result(versionId, q.id)) === 'not-run').length;
    if (expect !== undefined && missing !== expect) throw new Error('The tests changed since the page showed them. Reload the page and run again.');
  }
  const started = new Date().toISOString();
  log(question ? `Running the test "${question.question}" on ${version.name}` : `Running the tests on ${version.name}`);
  const code = await new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(toolRoot, 'bin', 'context-health.mjs'), 'bench', root, '--run', `--version=${versionId}`, ...(questionId ? [`--question-id=${questionId}`] : []), '--yes'],
      { stdio: ['ignore', 'ignore', 'inherit'] });
    child.on('exit', resolve);
    child.on('error', () => resolve(1));
  });
  addTokens(outDir, 'questions', runTokens(outDir, started));
  if (code !== 0) throw new Error('A run of the tests failed. Run them again; the tests that have a result do not run twice.');
  return { ran: 1 };
}
