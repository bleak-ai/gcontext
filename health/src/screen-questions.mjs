// The questions and the map of the project screen (screen.mjs).
//   questions: the questions a good context must let an agent answer, with their result on the current files and on
//              the map from before the first applied fix ("before your fixes"), and new questions suggested from the
//              sessions (what agents needed and had to search for). It makes no model call.
//   map:       the context files, their links and their distance from the start files, now and before the fixes.
// The questions run with `context-health questions-run <folder> --yes` (one bench run for each map, paid).
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { resultsOf, verdictOf } from './bench.mjs';
import { addTokens } from './rule-check.mjs';
import { addQuestion, createVersion, mapWorkingState, projectContents, readSnapshot } from './ui/map-versions.mjs';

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

function mapOf(contents) {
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
      intentId: intent.intentId, goal: goals.get(`${session.sessionId}:${intent.intentId}`) ?? null, how: need.state });
    byFile.set(need.path, item);
  }
  const name = path.basename(root);
  return [...byFile.values()].sort((a, b) => b.seen.length - a.seen.length || a.file.localeCompare(b.file)).slice(0, 8).map(item => {
    const first = item.seen[0];
    return { key: item.file, question: `Which file explains ${topicOf(root, item.file, name)}?`, expectedFile: item.file,
      sessions: item.seen.length, sessionId: first.sessionId, intentId: first.intentId, startedAt: first.startedAt, goal: first.goal,
      why: first.how === 'search' ? 'The agent had to search for this file: no link led to it.' : 'No file links to it, and the agent needed it.' };
  });
}

// The questions and the map for the project screen.
export function questionsAndMap({ root, outDir, report, applied }) {
  let working = null, saved = { versions: [], questions: [], results: [] }, contents = null, problem = null;
  try {
    ({ saved, working } = mapWorkingState({ dir: outDir, root }));
    contents = projectContents({ dir: outDir, root });
  } catch (error) { problem = error.message; }
  const versions = [...saved.versions].sort(byTime);
  const result = resultsOf(saved);
  const baseline = baselineOf(versions, applied);
  const nowId = working?.versionId ?? null;
  const filesChanged = !working || working.filesChanged;
  const questions = saved.questions;
  const verdict = (versionId, id) => versionId ? verdictOf(result(versionId, id)) : 'not-run';
  const list = questions.map(q => {
    const now = nowId ? result(nowId, q.id) : null;
    const origin = originOf(q);
    const [sessionId, intentId] = origin === 'session' ? q.intentId.slice(SESSION.length).split(':') : [];
    return { id: q.id, question: q.question, expected: q.grading === 'source' ? null : q.expected, expectedFile: q.grading === 'source' ? q.expectedFile : q.source ?? null,
      origin, from: origin === 'session' ? { sessionId, intentId, goal: q.intentLabel } : null,
      now: verdict(nowId, q.id), before: baseline && baseline.id !== nowId ? verdict(baseline.id, q.id) : null,
      answer: now ? (now.finding?.quote ?? now.answer ?? null) || null : null, citedFile: now?.source || null, route: now?.evidence?.route ?? null };
  });
  const nowMap = contents ? mapOf(contents) : null;
  let beforeMap = null;
  if (baseline && nowMap) { try { beforeMap = mapOf(readSnapshot({ dir: outDir, versionId: baseline.id })); } catch { beforeMap = null; } }
  return {
    questions: {
      problem, filesChanged,
      now: { ...tally(questions, result, nowId), name: working?.name ?? null },
      before: baseline && baseline.id !== nowId ? { ...tally(questions, result, baseline.id), name: baseline.name, at: baseline.createdAt } : null,
      list,
      suggestions: contents ? suggestionsOf({ root, report, questions, files: contents.files.map(file => file.path) }) : [],
      // The questions that a run would answer: on the current files (all of them when the files changed) and before.
      toRun: { now: filesChanged ? questions.length : list.filter(q => q.now === 'not-run').length,
        before: baseline && baseline.id !== nowId ? list.filter(q => q.before === 'not-run').length : 0 },
    },
    map: nowMap && { now: nowMap, before: beforeMap, beforeName: baseline?.name ?? null, beforeAt: baseline?.createdAt ?? null, changes: compare(beforeMap, nowMap) },
    // The result of the questions on the map just before a fix and on the newest map after it.
    effectOf(at) {
      const answered = version => tally(questions, result, version.id);
      const before = versions.filter(v => v.createdAt <= at).reverse().map(answered).find(t => t.total - t.notRun > 0);
      const after = versions.filter(v => v.createdAt > at).reverse().map(answered).find(t => t.total - t.notRun > 0);
      return before && after ? { before: { found: before.found, answered: before.total - before.notRun }, after: { found: after.found, answered: after.total - after.notRun } } : null;
    },
  };
}

// ---------- the actions ----------

// A question by hand (words or a file as the answer) or from a suggestion of the sessions (--session <id>:<intent>).
export function addScreenQuestion({ root, outDir, question, expected, expectedFile, session, goal }) {
  if (expectedFile && !existsSync(path.join(root, expectedFile))) throw new Error(`${expectedFile} is not a file of the project.`);
  const from = session ? { intentId: `${SESSION}${session}`, intentLabel: goal || 'A past session' } : {};
  addQuestion({ dir: outDir, root, question, ...(expectedFile ? { expectedFile } : { expected }), ...from });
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

// Run the questions that have no result: on the current files (saved as a new map when they changed) and on the map
// from before the fixes. One bench run for each map. Paid: Sonnet.
export async function runQuestions({ root, outDir, toolRoot, applied, log }) {
  let { saved, working } = mapWorkingState({ dir: outDir, root });
  if (!saved.questions.length) throw new Error('Add a question first.');
  if (!working || working.filesChanged) {
    const name = `Current files ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
    createVersion({ dir: outDir, root, name, matchWorking: true });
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
