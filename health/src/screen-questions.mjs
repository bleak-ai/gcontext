// The questions and the map of the project screen (screen.mjs).
//   questions: the questions a good context must let an agent answer, with their result on the current files and on
//              the map from before the first applied fix ("before your fixes"), and new questions suggested from the
//              sessions (what agents needed and had to search for). It makes no model call.
//   map:       the context files, their links and their distance from the start files, now and before the fixes.
// The questions run with `context-health questions-run <folder> --yes` (one bench run for each map, paid).
//   tests:     the tests of the Tests view (testsOf), with the state of Suggest tests (test-suggest.mjs).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { callRange, isDue, resultsOf, verdictOf } from './bench.mjs';
import { addTokens } from './rule-check.mjs';
import { DatabaseSync } from 'node:sqlite';
import { draftLinks, suggestState } from './test-suggest.mjs';
import { CHUNK_SIZE, entryExcerpts, excerpt, normalized } from './ui/map-benchmark.mjs';
import { KINDS } from './ui/map-generator.mjs';
import { addQuestion, chosenExpectation, createVersion, effectiveSource, evidenceSources, mapState, generatedBatches, mapWorkingState, projectContents, questionChangesOf, readSnapshot, readTestWork,
  resultHistory, retireQuestion } from './ui/map-versions.mjs';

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
    ({ saved, working } = mapWorkingState({ dir: outDir, root, information: true, allowUnavailable: true }));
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
      toRun: { now: questions.filter(q => isDue(q, filesChanged ? null : result(nowId,q.id))).length,
        before: before ? questions.filter(q => isDue(q,result(before.id,q.id))).length : 0 },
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
  if (result.grade || String(result.method ?? '').includes('find')) {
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

// ---------- the tests of the Tests view (viewer/src/screen/types.ts, TestsPart) ----------

const TEST_KINDS = new Set(KINDS);
const textOf = value => (typeof value === 'string' && value.trim() ? value.trim() : null);
// The text of a quote as the grade compares it: no marks * _ and backtick, lower case, one space.
const plainText = value => normalized(String(value ?? '').replace(/[*_`]/g, ''));
const firstOf = quote => plainText(quote).split(/(?<=[.!?:])\s+/u).map(part => part.trim()).find(part => part.length >= 12) ?? plainText(quote);

// The line (from 1) of a quote in a text, by the rule of the grade: its first sentence, with no marks. A sentence over
// two lines is found by a long line that is part of it. null when the text does not hold it.
export function lineOf(text, quote) {
  const first = firstOf(quote);
  if (!text || !first) return null;
  const lines = String(text).split('\n');
  let at = lines.findIndex(line => plainText(line).includes(first));
  if (at < 0) at = lines.findIndex(line => plainText(line).length >= 12 && first.includes(plainText(line)));
  return at < 0 ? null : at + 1;
}

// The status of a result on the owner's screen, from the grade of bench.mjs and the point check. null: an old result
// with a status that has no place here (it keeps its verdict).
function statusOf(row) {
  if (!String(row.method ?? '').includes('find')) return null;
  const status = row.status;
  if (['found', 'found-judged', 'correct'].includes(status)) return 'found';
  if (['missed', 'incorrect'].includes(status)) return 'missed';
  if (status === 'found-elsewhere' || status === 'not-in-context') return status;
  if (status === 'claims-found') {
    const check = row.pointCheck;
    if (check?.contradicts) return 'opposite';
    if (check?.valid && Array.isArray(check.points) && check.points.length && check.points.every(Boolean)) return 'found-now';
    return 'needs-decision';
  }
  if (status === 'needs-review' || status === 'no-reference') return 'needs-decision';
  return null;
}
const SCREEN_VERDICT = { found: 'found', 'found-elsewhere': 'found', 'found-now': 'found', missed: 'missed', 'not-in-context': 'missed', opposite: 'missed' };

// The reference quote has a Markdown link that leads to the cited file: the expected line only points to that file.
function linksTo(quote, source, cited) {
  if (!quote || !source || !cited) return false;
  for (const match of String(quote).matchAll(/\]\(([^)\s#]+)/g)) {
    const target = match[1].startsWith('/') ? match[1].slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(source), match[1]));
    if (target === cited) return true;
  }
  return false;
}

// One sentence about a result, written by code. place: "handbook" or "project".
function reasonOf({ status, verdict, test, row, cited, fine, place }) {
  const expectedFile = test.grading === 'source' ? test.expectedFile : test.source;
  const allPoints = Array.isArray(row.pointCheck?.points) && row.pointCheck.points.length > 0 && row.pointCheck.points.every(Boolean);
  if (status === 'found') return cited && (test.accepted ?? []).includes(cited) && cited !== expectedFile
    ? `The agent found it in ${cited}, a file you accepted.` : `The agent found it in ${cited ?? 'the expected file'}.`;
  if (status === 'found-elsewhere') {
    if (fine) return `The agent found it in ${cited}. The expected line is only a link to that file.`;
    return `The agent found it in ${cited}, not in ${expectedFile ?? 'the expected file'}.${allPoints ? ' The same fact is in both files.' : ''}`;
  }
  if (status === 'found-now') return `The ${place} did not say this when you wrote the test. Now the agent finds it in ${cited}.`;
  if (status === 'opposite') return `The agent cited ${cited}, which says the opposite of what you expect.`;
  if (status === 'needs-decision') return cited ? `The agent cited ${cited}. Code cannot tell if it answers the question.` : 'Code cannot tell if this answer is right.';
  if (status === 'not-in-context') {
    const conflict = conflictParts(test.conflict);
    const read = conflict && (row.steps ?? []).some(step => step.tool === 'Read' && step.path === conflict.file);
    return `The ${place} does not say what you said.${read ? ` The agent read ${conflict.file}, which says the opposite.` : ''}`;
  }
  if (status === 'missed') {
    if (!cited) return `The agent did not find it in the ${place}.`;
    if (row.real === false) return `The agent cited ${cited}, but that file does not hold the words it gave.`;
    return `The agent cited ${cited}, which does not hold the expected answer.`;
  }
  // An old result: a test graded by its file, or by the words of its answer.
  if (test.grading === 'source') return verdict === 'found' ? 'The agent cited the expected file.'
    : cited ? `The agent cited ${cited}, not the expected file.` : 'The agent cited no file.';
  if (verdict === 'found') return 'The answer has the expected words.';
  if (verdict === 'missed') return 'The answer does not have the expected words.';
  return 'A person must check this answer.';
}

// "file: exact sentence" of the generator, cut at the first ": ".
export function conflictParts(value) {
  const at = typeof value === 'string' ? value.indexOf(': ') : -1;
  return at > 0 ? { file: value.slice(0, at).trim(), text: value.slice(at + 2).trim() } : null;
}

// The tokens of a whole agent session, from the usage that Claude Code reports, or null.
function sessionTokens(usage) {
  if (!usage || typeof usage !== 'object') return null;
  const keys = ['input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'];
  if (!keys.some(name => Number.isFinite(usage[name]))) return null;
  return keys.reduce((sum, name) => sum + (Number(usage[name]) || 0), 0);
}

// The expected answer of a test, or of a change row. rev: its number.
function expectedView(value, rev, line = null) {
  const source = value.grading === 'source' ? value.expectedFile ?? null : value.source || null;
  return { rev, answer: value.answer ?? (value.grading !== 'source' && value.grading !== 'find' ? textOf(value.expected) : null),
    points: Array.isArray(value.points) ? value.points : [], quote: value.grading === 'find' ? value.quote ?? null : null,
    source, line, mine: value.grading === 'find' && value.inContext === false, accepted: Array.isArray(value.accepted) ? value.accepted : [] };
}

// The ids of all saved tests, retired ones too, in the order they were saved: the number of a test never moves.
export function savedOrder(outDir) {
  const file = path.join(outDir, 'map-versions', 'versions.sqlite');
  if (!existsSync(file)) return [];
  const db = new DatabaseSync(file, { readOnly: true });
  try { return db.prepare('SELECT id FROM questions ORDER BY rowid').all().map(row => row.id); } finally { db.close(); }
}

// The tests of the Tests view, each with its result on every saved version (graded on the expected answer now; no key
// for a version = not run there), its history and its open work, and the state of Suggest tests.
// started: the start of each session, for the test that came from a session. place: "handbook" or "project".
export function testsOf({ outDir, root, started = new Map(), place = 'handbook' }) {
  let saved = { versions: [], questions: [], retired: [], results: [] }, working = null, problem = null;
  try {
    const state = mapWorkingState({ dir: outDir, root, information: true, allowUnavailable: true });
    ({ saved, working } = state);
    if (state.comparisonUnavailable) problem = 'The current files are unavailable. You can still open saved test results.';
  } catch (error) { problem = error.message; }
  const result = resultsOf(saved);
  const snapshots = new Map();
  const snapshotOf = id => {
    if (!id) return null;
    if (!snapshots.has(id)) { try { snapshots.set(id, readSnapshot({ dir: outDir, versionId: id })); } catch { snapshots.set(id, null); } }
    return snapshots.get(id);
  };
  const fileText = (versionId, file) => snapshotOf(versionId)?.files.find(item => item.path === file)?.text ?? null;
  // The version whose files give the line of a quote: the one of the files now, else the newest that is not a draft.
  const shownId = working?.versionId ?? [...saved.versions].filter(v => !v.draft && v.discarded !== true).sort(byTime).at(-1)?.id ?? null;
  const safe = (read, empty) => { try { return read(); } catch { return empty; } };
  const order = safe(() => savedOrder(outDir), []);
  const history = safe(() => resultHistory({ dir: outDir }), []);
  const legacy = resultsOf(safe(() => mapState({dir:outDir}), {versions:[],results:[]}));
  const journal = safe(() => readTestWork({dir:outDir}), []);
  const work = safe(() => readTestWork({ dir: outDir, open: true }), []);
  const batches = safe(() => generatedBatches({ dir: outDir, root, working }), []);
  const byKey = new Map();
  for (const batch of batches) batch.candidates.forEach((candidate, index) => {
    const key = keyOfQuestion(candidate.question);
    if (!byKey.has(key) || candidate.status === 'saved') byKey.set(key, { batch, candidate, index });
  });

  const view = (test, row, versionId, historical = false) => {
    const status = statusOf(row);
    const verdict = status ? SCREEN_VERDICT[status] ?? 'waiting' : verdictOf(row);
    const snapshot = row.sameFiles === false ? null : snapshotOf(versionId);
    const files = openedFiles(row, snapshot);
    const readTokens = files ? files.reduce((sum, file) => sum + file.tokens, 0) : null;
    const find = !!row.grade || String(row.method ?? '').includes('find');
    const steps = Array.isArray(row.steps) ? row.steps : null;
    const cited = row.source || null;
    const fine = status === 'found-elsewhere' && linksTo(test.quote, test.source, cited);
    const quote = (row.finding?.quote ?? row.answer ?? null) || null;
    const points = Array.isArray(row.pointCheck?.points) ? row.pointCheck.points.map(mark => (typeof mark === 'boolean' ? mark : null)) : null;
    const base = { verdict, method:row.method, revision:row.revision, logId:row.logId, seconds: Number.isFinite(row.elapsedMs) ? Math.round(row.elapsedMs / 100) / 10 : null,
      files: files ?? [], tokens: (find ? sessionTokens(row.run?.usage) : null) ?? readTokens,
      citedFile: cited, answer: quote, at: row.measuredAt ?? null, trace: traceOf(row),
      status, reason: reasonOf({ status, verdict, test, row, cited, fine, place }), fine,
      steps: find && steps ? steps.length : null,
      reads: steps ? steps.filter(step => step.tool === 'Read' || step.action === 'read').length : files ? files.length : null,
      searches: steps ? steps.filter(step => ['Grep', 'Glob'].includes(step.tool) || step.action === 'search').length : null,
      readTokens, heavy: null, model: row.resolvedModel ?? null,
      citedLine: cited && find && quote ? lineOf(fileText(versionId, cited), quote) : null, points, rev: test.expectedRev ?? 1 };
    if (!row.grade) return { ...base, fileCheck: test.grading === 'find', legacyGrading:test.grading ?? 'words' };
    const {support,complete} = evidenceSources(row);
    const ref = row.reference;
    const events = journal.filter(e => e.questionId === test.id && e.rev === ref.rev);
    const sources = events.filter(e => e.kind === 'source');
    const active = !historical && snapshot && effectiveSource(sources,snapshot);
    const target = support.find(s => complete.includes(s.path) && s.seen) ?? support.find(s => s.seen);
    let code = row.reasonCode;
    if (code === 'update-source' && active && active.path === target?.path) {
      code = active.logId === row.logId ? 'source-updated' : 'complete';
    }
    if (!historical && code === 'duplicate' && complete.every(p => p === ref.source || test.accepted?.includes(p))) code = 'complete';
    const wrong = !!(row.flags?.answerContradicts || row.flags?.usesOldAnswer || Number.isInteger(row.flags?.unsupportedClaim?.point));
    const mark = row.marks?.find(m => code === 'missing-content' ? !m.support.length : code === 'hard-to-find' ? m.support.length && !m.support.some(s => s.seen) : !m.stated && m.support.some(s => s.seen));
    const passage = mark?.support.find(s => s.seen) ?? mark?.support[0];
    const where = passage ? passage.path + ':' + passage.from : 'the passage';
    const reason = {
      complete:'The agent answered every point. Nothing to do.',
      duplicate:'The answer is right. Two files give the same guidance.',
      'update-source':ref.mine && target ? `The answer is right. The test can now cite ${target.path}:${target.from}.` : 'The answer is right. The test points to an old source.',
      'source-updated':'The test now points to the file that explains the answer.',
      'missing-content':'The check found no file that says this point.',
      'hard-to-find':`The answer is in ${where}, but the agent did not reach it.`,
      'answer-missed':wrong ? 'The answer includes a wrong or unsupported claim.' : `The agent read ${where} but left out this point: "${ref.points[mark?.point]}". The question may not ask for it.`,
      conflict:'Two answers disagree.', 'incomplete-test':'This test needs an expected answer and points.',
      'check-failed':row.error || 'The point check did not finish.'
    }[code];
    const citations = (row.citations ?? []).flatMap(c => {
      const line = snapshot && lineOf(fileText(versionId,c.path),c.quote);
      return line && snapshot.files.find(f => f.path === c.path)?.text && plainText(fileText(versionId,c.path)).includes(plainText(c.quote)) ? [{...c,line}] : [];
    });
    const pick = events.find(e => e.kind === 'decision' && e.logId === row.logId && e.revision === row.revision)?.pick;
    return { ...base, grade:row.grade, reasonCode:code, reason, citations, marks:row.marks, flags:row.flags,
      checkedWrong:wrong, missedPoint:mark?.point, reference:ref, coverage:row.coverage, judgeTrace:row.judgeTrace, judgeModel:row.judgeModel,
      sessionMs:row.sessionMs, points:row.marks.map(m => m.stated && m.support.some(s => s.seen)),
      citedFile:citations[0]?.path ?? null, citedLine:citations[0]?.line ?? null, sourceTarget:target?.path, duplicateFiles:complete,
      sourceId:active?.id, previousSource:sources[0]?.id ?? null,
      effectiveReference:historical ? ref : active ? {...ref,quote:active.quote,source:active.path,line:active.line,mine:false} : expectedView(test,test.expectedRev ?? 1,lineOf(fileText(versionId,test.source),test.quote)),
      pick, chosenExpectation:chosenExpectation(row,pick) };
  };

  const list = saved.questions.map(q => {
    const origin = originOf(q);
    const sessionId = origin === 'session' ? q.intentId.slice(SESSION.length).split(':')[0] : null;
    const results = {};
    for (const version of saved.versions) {
      const latest = result(version.id, q.id) ?? legacy(version.id,q.id);
      const attempt = history.findLast(r => r.current && r.sameFiles && r.versionId === version.id && r.questionId === q.id && r.method === latest?.method);
      let row = latest && {...latest,logId:attempt?.logId};
      if (!row?.grade && q.grading === 'find' && !callRange(q).max) row = {method:'context-health-test-answer-v2',grade:'unchecked',
        reasonCode:'incomplete-test',status:'unchecked',marks:[],reference:expectedView(q,q.expectedRev ?? 1)};

      if (verdictOf(row) === 'not-run') continue;
      results[version.id] = view(q, row, version.id);
    }
    // A generated test saved before 5 Dec has no origin, work times or corrections: they come from its draft (by the
    // question text) and from the recorded run of the generator.
    const found = q.grading === 'find' ? byKey.get(keyOfQuestion(q.question)) : null;
    const fromDraft = q.origin?.batchId ? batches.find(batch => batch.id === q.origin.batchId) : found?.batch;
    const index = q.origin?.candidateId ? Number(q.origin.candidateId) - 1 : found?.index;
    const links = fromDraft && (q.workTimes == null || !Array.isArray(q.corrections)) ? draftLinks({ dir: outDir, root, batch: fromDraft }) : null;
    const corrections = Array.isArray(q.corrections) ? q.corrections : links?.byCandidate.get(index) ?? [];
    const workTimes = Number.isFinite(q.workTimes) ? q.workTimes : links?.groups?.find(group => group.work === q.work)?.times ?? null;
    const conflict = conflictParts(q.conflict);
    const shown = results[shownId] ? result(shownId, q.id) : Object.keys(results).length ? result(Object.keys(results).at(-1), q.id) : null;
    const readAt = conflict && shown?.steps ? shown.steps.findIndex(step => step.tool === 'Read' && step.path === conflict.file) : -1;
    const otherTest = conflict ? saved.questions.find(other => other.id !== q.id && other.source === conflict.file && other.quote
      && (plainText(conflict.text).includes(plainText(other.quote)) || plainText(other.quote).includes(plainText(conflict.text))))?.id ?? null : null;
    const rev = q.expectedRev ?? 1;
    const reference = expectedView(q, rev);
    if (reference.quote && reference.source) reference.line = lineOf(fileText(shownId, reference.source), reference.quote);
    const rawChanges = safe(() => questionChangesOf({ dir: outDir, questionId: q.id }), []);
    const changes = rawChanges.map(change => ({ id: change.id, at: change.at, way: change.way,
      before: expectedView(change.before, change.fromRev), after: expectedView(change.after, change.toRev), canUndo: change.canUndo }));
    const older = history.filter(row => row.questionId === q.id && row.logId !== results[row.versionId]?.logId && saved.versions.some(v => v.id === row.versionId))
      .map(row => {
        const previous = rawChanges.find(c => c.fromRev === row.rev)?.before;
        const expectation = row.current ? q : previous;
        return { ...view(expectation ?? {},row,row.versionId,true), reference:row.reference ?? (expectation && expectedView(expectation,row.rev)),
          rev:row.rev ?? 1,versionId:row.versionId };
      });
    const open = kind => work.find(row => row.questionId === q.id && row.kind === kind);
    // Only the fields of RewriteWork and FixWork (viewer/src/screen/types.ts): a work row also keeps the spending of its
    // run, which never goes to the page.
    const traceView = trace => (trace?.runId ? { runId: trace.runId, callId: trace.callId ?? null } : null);
    const rewriteOf = row => row && { id: row.id, at: row.at, status: row.status, versionId: row.versionId ?? null, sentence: row.sentence ?? '',
      proposal: row.proposal ?? null, quoteCheck: row.quoteCheck ?? null, reason: row.reason ?? null, trace: traceView(row.trace) };
    const fixOf = row => row && { id: row.id, at: row.at, status: row.status, parentId: row.parentId ?? null, draftId: row.draftId ?? null,
      draftName: row.draftName ?? null, files: (row.files ?? []).map(file => ({ path: file.path, status: file.status, patch: file.patch ?? '' })),
      quotesGone: row.quotesGone ?? [], decision: row.decision ?? null, reason: row.reason ?? null, trace: traceView(row.trace) };
    const currentSource = snapshotOf(shownId) && effectiveSource(journal.filter(e => e.questionId === q.id && e.kind === 'source' && e.rev === rev),snapshotOf(shownId));
    return { callRange:callRange(q), id: q.id, question: q.question, expectedFile: q.grading === 'source' ? q.expectedFile : q.source ?? null,
      expected: q.grading === 'source' ? null : q.expected ?? null, intentId: q.recurringId ?? null,
      from: sessionId ? { sessionId, startedAt: started.get(sessionId) ?? null } : null, results,
      n: order.indexOf(q.id) + 1 || saved.questions.indexOf(q) + 1,
      kind: TEST_KINDS.has(q.kind) ? q.kind : null, part: textOf(q.part), work: textOf(q.work), workTimes, need: textOf(q.need),
      reference:currentSource ? {...reference,source:currentSource.path,quote:currentSource.quote,line:currentSource.line,mine:false} : reference,
      sourceEvent:currentSource && {id:currentSource.id,rev:currentSource.rev,path:currentSource.path,quote:currentSource.quote},
      sourceHistory:journal.filter(e => e.questionId === q.id && e.kind === 'source').map(({id,at,before,after,undoOf,rev}) => ({id,at,before,after,undoOf,rev})),
      decisions:journal.filter(e => e.questionId === q.id && e.kind === 'decision').map(({pick,at,logId,revision,rev,passages}) => ({pick,at,logId,revision,rev,passages})),
      corrections: corrections.map(c => ({ said: String(c.said ?? ''), at: c.at ?? null, sessionId: c.sessionId ?? null, message: Number.isInteger(c.message) ? c.message : null })),
      conflict: conflict ? { file: conflict.file, line: lineOf(fileText(shownId, conflict.file), conflict.text), text: conflict.text,
        readAtStep: readAt >= 0 ? readAt + 1 : null, otherTest } : null,
      decision: q.decision?.pick ? { pick: q.decision.pick, at: q.decision.at ?? null } : null,
      changes, older, rewrite: rewriteOf(open('rewrite')) ?? null, fix: fixOf(open('fix')) ?? null };
  });

  // heavy: on a version with 4 results or more, the tokens of a result above 2.5 times the median of the others.
  for (const version of saved.versions) {
    const rows = list.map(test => test.results[version.id]).filter(row => row && Number.isFinite(row.tokens));
    if (rows.length < 4) continue;
    for (const row of rows) {
      const others = rows.filter(other => other !== row).map(other => other.tokens).sort((a, b) => a - b);
      const mid = others.length % 2 ? others[(others.length - 1) / 2] : (others[others.length / 2 - 1] + others[others.length / 2]) / 2;
      if (mid > 0 && row.tokens > 2.5 * mid) row.heavy = Math.round(row.tokens / mid);
    }
  }
  const files = safe(() => projectContents({ dir: outDir, root }).files.length, null);
  return { list, problem, suggest: suggestState({ dir: outDir, root, working, files, place }) };
}

// The key of a question as the store compares a generated question (map-versions.mjs, generatedKey).
const keyOfQuestion = question => String(question ?? '').trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').replace(/[?.!]+$/u, '');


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

// Take a test out of the list and the runs (retireQuestion). Its row and its results stay, and test-restore puts it back.
export function removeScreenQuestion({ outDir, id }) {
  retireQuestion({ dir: outDir, questionId: id });
  return { ok: true };
}

// Run the tests that have no result on one version. Paid: Sonnet, one call per test, and one more for the point check
// of each cited answer (--points).
// versionId: that saved version (a draft, for example). With no versionId: the files now, saved first as a new version
// when they differ from every saved version, so the count is the count the page showed (all the tests).
// byMap: the old run of the Questions view, on the files now and on the map from before the fixes.
// questionId: only that test, also when it has a result on the version (the new result replaces it). One call.
export async function runQuestions({ root, outDir, toolRoot, applied, expect, log, versionId = null, byMap = false, questionId = null }) {
  if (questionId && byMap) throw new Error('Run one test on a version, not by the map.');
  if (versionId) return runOnVersion({ root, outDir, toolRoot, expect, log, versionId, questionId });
  if (!byMap) {
    let { saved, working } = mapWorkingState({ dir: outDir, root, information: true });
    if (!saved.questions.length) throw new Error('Add a test first.');
    if (questionId && !saved.questions.some(q => q.id === questionId)) throw new Error('This test is not saved any more. Reload the page.');
    if (!working || working.filesChanged) {
      if (!questionId && expect !== undefined && expect !== saved.questions.filter(q => isDue(q,null)).length) throw new Error('The tests changed since the page showed them. Reload the page and run again.');
      createVersion({ dir: outDir, root, name: uniqueName(saved.versions), matchWorking: true });
      ({ saved, working } = mapWorkingState({ dir: outDir, root, information: true }));
    }
    return runOnVersion({ root, outDir, toolRoot, expect, log, versionId: working.versionId, questionId });
  }
  // The run answers what the screen showed and the person confirmed, never more.
  if (expect !== undefined) {
    const shown = questionsAndMap({ root, outDir, report: null, applied }).questions.toRun;
    if (shown.now + shown.before !== expect) throw new Error('The questions changed since the page showed them. Reload the page and run again.');
  }
  let { saved, working } = mapWorkingState({ dir: outDir, root, information: true });
  if (!saved.questions.length) throw new Error('Add a question first.');
  if (!working || working.filesChanged) {
    createVersion({ dir: outDir, root, name: uniqueName(saved.versions), matchWorking: true });
    ({ saved, working } = mapWorkingState({ dir: outDir, root, information: true }));
  }
  const baseline = baselineOf(saved.versions, applied);
  const targets = [...new Set([working.versionId, baseline?.id].filter(Boolean))];
  let failed = 0;
  const started = new Date().toISOString();
  for (const versionId of targets) {
    log(`Running the questions on ${saved.versions.find(v => v.id === versionId)?.name ?? versionId}`);
    const code = await new Promise(resolve => {
      const child = spawn(process.execPath, [path.join(toolRoot, 'bin', 'context-health.mjs'), 'bench', root, '--run', `--version=${versionId}`, '--yes', '--information'],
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
  const { saved } = mapWorkingState({ dir: outDir, root, information: true });
  const version = saved.versions.find(item => item.id === versionId);
  if (!version) throw new Error('This version is not saved any more. Reload the page.');
  if (!saved.questions.length) throw new Error('Add a test first.');
  // One test: the page showed it, so it must still be saved. All tests: the count must be the count the page showed.
  const question = questionId ? saved.questions.find(q => q.id === questionId) : null;
  if (questionId && !question) throw new Error('This test is not saved any more. Reload the page.');
  if (!questionId) {
    const result = resultsOf(saved);
    const missing = saved.questions.filter(q => isDue(q, result(versionId, q.id))).length;
    if (expect !== undefined && missing !== expect) throw new Error('The tests changed since the page showed them. Reload the page and run again.');
  }
  const started = new Date().toISOString();
  log(question ? `Running the test "${question.question}" on ${version.name}` : `Running the tests on ${version.name}`);
  // The bench prints one JSON line for each test, with `error` when the test could not run, and `done` at the end.
  let out = '';
  const code = await new Promise(resolve => {
    const child = spawn(process.execPath, [path.join(toolRoot, 'bin', 'context-health.mjs'), 'bench', root, '--run', `--version=${versionId}`, ...(questionId ? [`--question-id=${questionId}`] : []), '--yes', '--information'],
      { stdio: ['ignore', 'pipe', 'inherit'] });
    child.stdout.on('data', part => { out += part; });
    child.on('exit', resolve);
    child.on('error', () => resolve(1));
  });
  addTokens(outDir, 'questions', runTokens(outDir, started));
  if (code !== 0) throw new Error('A run of the tests failed. Run them again; the tests that have a result do not run twice.');
  // A test that could not run is saved as not run, and the bench still ends well. Say it, so the page shows why.
  const lines = out.split('\n').flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
  const done = lines.find(line => line.done)?.done;
  const error = lines.find(line => line.error)?.error;
  if (done?.failed) throw new Error(question ? error ?? 'No answer came back.'
    : `${done.failed} of ${done.ran} tests could not run: ${error ?? 'no answer came back.'} Run them again; the tests that have a result do not run twice.`);
  return { ran: 1 };
}
