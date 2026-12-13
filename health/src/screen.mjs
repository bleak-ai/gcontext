// The project screen: one object with everything the view of one project shows, top to bottom.
//   header:   the score (always, with how many sessions it comes from), the tokens the checks used, the last check
//   failing:  problems, worst first. Each has one sentence, the evidence, and a fix.
//   working:  rules that agents obey, to keep as is
//   watching: fixes that were applied, with "held" or "came back", and their effect on the questions
//   questions, map: the measure of the context, now and before the fixes (screen-questions.mjs)
// It reads the saved report (report.json, summary.json), the saved rule checks (rule-check.mjs), the stale pointer check
// (stale-pointers.mjs), and the state of the screen (screen-state.json: applied fixes and items marked "not a problem").
// It makes no model call. Only `rules --yes` and `check --yes` call the model, and they record the tokens.
import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, unlinkSync, rmSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseArgs } from 'node:util';
import { dataRootOf, projectKey, readJson, writeRunFile } from './data-folder.mjs';
import { JOINED_RUN_ENV, listTraceRuns, traceRun } from './request-inspection.mjs';
import { projectSessions, readSession, ruleCheck, ruleFiles, savedRuleChecks, sessionFolder, usedTokens } from './rule-check.mjs';
import { stalePointers } from './stale-pointers.mjs';
import { addScreenQuestion, questionsAndMap, removeScreenQuestion, runQuestions, testsOf, uniqueName } from './screen-questions.mjs';
import { goalMethod } from './project-score.mjs';
import { analysisTraces, problemTraces } from './screen-score.mjs';
import { newScreen, shortTitle } from './screen-data.mjs';
import { hasHandbook } from './gcontext.mjs';
import { createDraftVersion, preparedPatches, useVersion, versionDiff, versionMap, versionViews } from './screen-versions.mjs';
import { TEST_COMMANDS, testsCommand } from './screen-tests.mjs';
import { seenBefore, sessionFacts } from './problem-facts.mjs';
import { notesReplay } from './notes-at.mjs';
import { savedToldChecks, toldCheck } from './told-check.mjs';
import { PROBLEMS_METHOD, problemsOf } from './problems.mjs';
import { applyProblem, proposeProblem, rewriteProblem, savedRewrites, undoProblem } from './problem-fix.mjs';
import { beginCheck, closeInterrupted, endCheck, finishNotes, readCheckQueue, waitingNotes, withQueueLock } from './check-queue.mjs';

const print = value => process.stdout.write(JSON.stringify(value) + '\n');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const day = at => at ? String(at).slice(0, 10) : null;
const DEFAULT_CHECK_SESSIONS = 10;
const manualCandidates = (root, home, limit) => projectSessions(root, home, limit * 3);
const eligibleForCheck = session => !session.headless && session.users >= 2;

// ---------- the state of the screen ----------

const statePath = outDir => path.join(outDir, 'screen-state.json');
export const readState = outDir => ({ dismissed: {}, applied: [], ...readJson(statePath(outDir), {}) });
function writeState(outDir, state) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(statePath(outDir), JSON.stringify(state, null, 2) + '\n');
}

// ---------- rules ----------

// When each line of a project file was written, by git blame. A line that is not committed yet counts as written now.
// A session that started before a rule was written cannot break or obey it.
function lineDates(root, label) {
  if (label.startsWith('~')) return null;
  const out = spawnSync('git', ['blame', '--line-porcelain', '--', label], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (out.status !== 0) return null;
  const dates = [];
  let time = null;
  for (const line of out.stdout.split('\n')) {
    if (line.startsWith('author-time ')) time = Number(line.slice(12)) * 1000;
    else if (line.startsWith('\t')) dates.push(time);
  }
  return dates;
}

// The verdicts of all checked sessions, by rule (its file and line).
function ruleItems(answers, root, files) {
  // A verdict names a line of the file as it was when the session was checked. When the file changed since, the verdict
  // goes to the line that holds the same text now, or is dropped: it never lands on another rule.
  const lineNow = (label, line, text) => {
    const lines = files.find(item => item.label === label)?.lines;
    if (!lines) return null;
    if (!text) return lines[line - 1] !== undefined ? line : null;
    if (lines[line - 1]?.trim() === text) return line;
    const at = lines.findIndex(item => item.trim() === text);
    return at < 0 ? null : at + 1;
  };
  const blame = new Map();
  const writtenAt = (file, line) => {
    if (!blame.has(file)) blame.set(file, lineDates(root, file));
    const time = blame.get(file)?.[line - 1];
    return time ? new Date(time).toISOString() : null;
  };
  const byKey = new Map();
  for (const answer of answers) {
    if (!answer.ok) continue;
    for (const found of answer.rules) {
      const line = lineNow(found.file, found.line, found.text);
      if (!line) continue;
      const rule = { ...found, line };
      const key = `${rule.file}:${rule.line}`;
      const item = byKey.get(key) ?? { key, file: rule.file, line: rule.line, rule: rule.rule, broken: [], obeyed: [], sharper: null };
      const seen = { sessionId: answer.sessionId, startedAt: answer.startedAt, times: rule.times ?? 1, evidence: rule.evidence ?? [], why: rule.why ?? '',
        title: typeof rule.title === 'string' ? rule.title.trim() : '' };
      (rule.verdict === 'broken' ? item.broken : item.obeyed).push(seen);
      if (rule.verdict === 'broken' && rule.sharper && !item.sharper) item.sharper = rule.sharper;
      byKey.set(key, item);
    }
  }
  for (const item of byKey.values()) {
    for (const list of [item.broken, item.obeyed]) list.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    item.writtenAt = writtenAt(item.file, item.line);
  }
  // Two lines that say the same thing are broken by the same steps: they become one item, with both lines.
  const items = [], same = new Map();
  for (const item of byKey.values()) {
    const quote = item.broken[0]?.evidence?.[0]?.quote;
    const mark = item.broken.length ? `${item.file}|${item.broken.map(seen => seen.sessionId).join(',')}|${(quote ?? '').slice(0, 40)}` : null;
    const first = mark && quote ? same.get(mark) : null;
    if (first) { first.also.push(item.line); continue; }
    item.also = [];
    if (mark && quote) same.set(mark, item);
    items.push(item);
  }
  return items.filter(item => item.broken.length || item.obeyed.length);
}

// The line of the rule as it is in the file now (the model gives a short form).
function ruleLine(files, label, line) {
  const file = files.find(item => item.label === label);
  const text = file?.lines[line - 1]?.trim();
  return text ? text.replace(/^[-*]\s+/, '') : null;
}

// The instructions file of the project that an agent loads first: CLAUDE.md, else AGENTS.md.
const projectFile = root => existsSync(path.join(root, 'CLAUDE.md')) ? 'CLAUDE.md' : existsSync(path.join(root, 'AGENTS.md')) ? 'AGENTS.md' : 'CLAUDE.md';
const HEADING = '## Rules agents must follow';

// The fix of a broken rule: say it closer and more exactly. A rule of a project file is rewritten in place. A rule of
// the global file is added to the instructions file of the project, which the agent reads closer to the work.
function ruleFix(root, item, files) {
  const sentence = (item.sharper ?? item.text).replace(/\s+/g, ' ').trim();
  const inProject = !item.file.startsWith('~');
  if (inProject) {
    const file = path.join(root, item.file);
    const lines = existsSync(file) ? readFileSync(file, 'utf8').split('\n') : [];
    const old = lines[item.line - 1] ?? '';
    const bullet = old.match(/^\s*[-*]\s+/)?.[0] ?? '';
    const next = `${bullet}${sentence}`;
    return { file: item.file, edits: [{ kind: 'replace', line: item.line, old, new: next }],
      diff: `--- ${item.file}\n+++ ${item.file}\n@@ line ${item.line} @@\n-${old}\n+${next}\n`, watch: [`${item.file}:${item.line}`] };
  }
  const target = projectFile(root);
  const text = existsSync(path.join(root, target)) ? readFileSync(path.join(root, target), 'utf8') : '';
  const lines = text.split('\n');
  if (lines.at(-1) === '') lines.pop();
  const add = lines.includes(HEADING) ? [`- ${sentence}`] : ['', HEADING, '', `- ${sentence}`];
  const at = lines.length + add.length;
  return { file: target, edits: [{ kind: 'append', lines: add }],
    diff: `--- ${target}\n+++ ${target}\n@@ end of file @@\n${add.map(line => `+${line}`).join('\n')}\n`, watch: [item.key, `${target}:${at}`] };
}

function rulePrompt(root, item, fix) {
  const sessions = item.broken.map(seen => `- session ${seen.sessionId.slice(0, 8)} (${day(seen.startedAt)}): ${seen.evidence.map(e => `"${e.quote}"`).join('; ')}`).join('\n');
  return `In the project ${root}, agents broke this rule: "${item.text}" (${item.file}, line ${item.line}). The rule was loaded in these sessions:\n${sessions}\n\n` +
    `Make the rule harder to miss. Proposed change in ${fix.file}:\n${fix.diff}\n` +
    `If the rule can be checked by a command, also consider a Claude Code hook (PreToolUse on Bash) that blocks the forbidden command and says what to run instead.`;
}

// ---------- the report ----------

const fixTitle = fix => {
  const files = fix.files ?? [], first = files[0], others = files.length > 1 ? ` and ${plural(files.length - 1, 'other file')}` : '';
  const rule = /"([^"]+)"/.exec(fix.text)?.[1];
  return fix.kind === 'root' ? `No file of the project loads at the start of a session`
    : fix.kind === 'told' ? (rule ? `You had to type this rule: ${rule}` : 'You had to type a rule that no file holds')
    : fix.kind === 'searched' ? `Agents searched for ${first ?? 'files'}${others} instead of following a link`
    : fix.kind === 'one-source' ? `Two files give different values for the same fact (${fix.target})`
    : fix.kind === 'no-route' ? `No link leads to ${first ?? 'a file'}${others}, and agents needed it`
    : fix.text.split('. ')[0];
};

// The sessions of the report that needed one of the files.
function sessionsNeeding(report, files) {
  const set = new Set(files), out = new Map();
  for (const session of report.needs?.sessions ?? []) {
    for (const intent of session.intents ?? []) for (const need of intent.needs ?? []) {
      if (need.path && set.has(need.path)) {
        const seen = out.get(session.sessionId) ?? { sessionId: session.sessionId, paths: new Set(), how: new Set() };
        seen.paths.add(need.path);
        if (need.how) seen.how.add(need.how);
        out.set(session.sessionId, seen);
      }
    }
  }
  const started = new Map((report.sessions?.list ?? []).map(s => [s.sessionId, s.startedAt]));
  return [...out.values()].map(seen => ({ sessionId: seen.sessionId, startedAt: started.get(seen.sessionId) ?? null, paths: [...seen.paths],
    quote: `needed ${[...seen.paths].slice(0, 3).join(', ')}${seen.how.size ? ` (${[...seen.how].join(', ')})` : ''}` }));
}

// ---------- the screen ----------

const sampleOf = summary => {
  const analysed = summary?.analysed ?? 0;
  if (summary?.shown === 'score') return { early: false, text: plural(analysed, 'session'), why: null };
  const need = /\((\d+) sessions and (\d+) needs are necessary\)/.exec(summary?.headline ?? '');
  return { early: true, text: `early, ${plural(analysed, 'session')}`,
    why: need ? `The score comes from ${plural(analysed, 'session')}. It gets steady from ${need[1]} sessions, so it can still move a lot.`
      : `The score comes from ${plural(analysed, 'session')}, so it can still move a lot.` };
};

// ---------- the problems of the Problems view ----------

// The files in front of the agent in each later session: its start load and its reads (problem-facts.mjs). Only for
// the sessions with a told answer that started after a told fix was applied: they confirm the fix or not.
function metFiles({ root, home, state, toldAnswers }) {
  const since = (state.applied ?? []).filter(item => String(item.id).startsWith('told:')).map(item => item.at).filter(Boolean).sort()[0];
  const met = new Map();
  if (!since) return met;
  const folder = sessionFolder(home, root);
  for (const answer of toldAnswers) {
    if (!answer?.ok || !answer.startedAt || answer.startedAt <= since) continue;
    const file = path.join(folder, `${answer.sessionId}.jsonl`);
    if (!existsSync(file)) continue;
    try {
      const facts = sessionFacts(file, { root, home });
      met.set(answer.sessionId, new Set([...facts.start.map(line => line.source), ...facts.reads.map(read => read.path)]));
    } catch { /* a session file that cannot be read meets nothing */ }
  }
  return met;
}

// The problems and the score as the page shows them now (problems.mjs). No model call. sessions: the newest sessions
// of the folder with readSession, to count the ones that no check has read yet (unchecked: what Check again calls for).
export function problemsNow({ root, home, outDir, state = readState(outDir), files = ruleFiles(root, home), ruleAnswers = savedRuleChecks(outDir), sessions = null }) {
  const toldAnswers = savedToldChecks(outDir);
  const found = problemsOf({ ruleAnswers, toldAnswers, files, state, startFile: projectFile(root),
    exists: rel => existsSync(path.join(root, rel)), rewrites: savedRewrites(outDir), met: metFiles({ root, home, state, toldAnswers }) });
  if (sessions) {
    const ok = (list) => new Set(list.filter(answer => answer?.ok).map(answer => answer.sessionId));
    const told = ok(toldAnswers), rules = ok(ruleAnswers);
    const picked = sessions.filter(eligibleForCheck).slice(0, DEFAULT_CHECK_SESSIONS);
    found.unchecked = picked.filter(item => !told.has(item.id) || !rules.has(item.id)).length;
  } else found.unchecked = null;
  return found;
}

function sessionCheckTitle(saved) {
  try {
    const text = readSession(saved.file).steps.find(step => step.kind === 'user')?.text;
    return text ? shortTitle(text, 80) : `Session ${String(saved.sessionId ?? '').slice(0, 8)}`;
  } catch { return `Session ${String(saved.sessionId ?? '').slice(0, 8)}`; }
}

function holdSessions(root, home, notes, quietMs = Number(process.env.GCONTEXT_QUIET_MS ?? 30 * 60 * 1000)) {
  const folder = sessionFolder(home, root), finished = new Map(notes.map(note => [note.sessionId, note.size]));
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter(name => name.endsWith('.jsonl')).map(name => name.slice(0, -6)).filter(id => {
    try {
      const stat = statSync(path.join(folder, `${id}.jsonl`));
      if (finished.get(id) === stat.size) return false;
      return Date.now() - stat.mtimeMs < quietMs;
    } catch { return false; }
  });
}

function checkView({ root, home, outDir, model, canCheck }) {
  const queue = readCheckQueue(outDir), notes = finishNotes(outDir);
  const title = id => sessionCheckTitle({ sessionId: id, file: queue.sessions[id]?.file ?? notes.find(note => note.sessionId === id)?.file });
  const successful = queue.runs.findLast(run => run.ok && (run.checked ?? run.sessions).length);
  const checked = successful?.checked ?? successful?.sessions ?? [];
  const failedRun = queue.runs.findLast(run => !run.ok && run.sessions.some(id => queue.sessions[id]?.state === 'failed')) ?? null;
  const failedIds = Object.keys(queue.sessions).filter(id => queue.sessions[id].state === 'failed');
  const failedId = failedRun?.sessions.find(id => queue.sessions[id]?.state === 'failed') ?? failedIds[0];
  const failedSaved = failedId ? queue.sessions[failedId] : null;
  const older = Object.entries(queue.older ?? {});
  const olderCheck = older.filter(([, item]) => item.check).sort((a, b) => b[1].mtime - a[1].mtime).slice(0, 10).length;
  const olderCapture = older.filter(([, item]) => item.capture).length;
  let folderAvailable;
  try { folderAvailable = statSync(root).isDirectory(); }
  catch { folderAvailable = false; }
  return {
    on: true, canCheck, folderAvailable,
    last: successful ? { at: successful.endedAt, session: checked.at(-1), sessions: checked,
      title: checked.length === 1 ? title(checked[0]) : plural(checked.length, 'session'),
      calls: { check: successful.calls?.total ?? 0, capture: 0, total: successful.calls?.total ?? 0 }, model: successful.calls?.model ?? model } : null,
    running: queue.active ? { sessions: queue.active.sessions.map(title), done: queue.active.sessions.length ? 1 : 0,
      total: queue.active.sessions.length, traceRunId: null } : null,
    waiting: holdSessions(root, home, notes).length,
    pending: waitingNotes(outDir, queue, notes).filter(note => !(queue.active?.sessions.includes(note.sessionId) && queue.sessions[note.sessionId]?.size === note.size)).length,
    failed: failedSaved ? { session: failedId, title: title(failedId), count: failedIds.length, at: failedSaved.failedAt ?? failedRun?.endedAt ?? null,
      sentence: failedSaved.error ?? 'The check stopped.', tries: failedSaved.tries ?? 0 } : null,
    older: { count: older.length, calls: olderCapture * 2 + olderCheck * 3, model },
  };
}

export async function buildScreen({ root, home, outDir }) {
  const summary = readJson(path.join(outDir, 'summary.json'), null);
  const report = readJson(path.join(outDir, 'report.json'), null);
  const state = readState(outDir);
  const files = ruleFiles(root, home);
  const answers = savedRuleChecks(outDir);
  const candidates = manualCandidates(root, home, DEFAULT_CHECK_SESSIONS);
  // Keep the screen's usual sample. Check now can look farther back for an eligible session.
  const recent = candidates.slice(0, DEFAULT_CHECK_SESSIONS * 3).map(item => ({ id: item.id, ...readSession(item.file) }));
  const canCheck = recent.some(eligibleForCheck) || candidates.slice(recent.length).some(item => eligibleForCheck(readSession(item.file)));
  const stale = await stalePointers({ root, outDir, sessions: recent });

  // rewritten: broken rules whose line changed after the newest break. They wait for the next session.
  const failing = [], working = [], rewritten = [];
  for (const item of ruleItems(answers, root, files)) {
    item.text = ruleLine(files, item.file, item.line) ?? item.rule;
    const evidence = (list) => list.slice(0, 4).map(seen => ({ sessionId: seen.sessionId, startedAt: seen.startedAt, times: seen.times,
      quotes: seen.evidence.map(e => e.quote).filter(Boolean).slice(0, 3), why: seen.why, ...(seen.title && { title: seen.title }) }));
    // What counts is how the rule does now: when the two newest sessions that show it obeyed it, it works, also with
    // an older break.
    const judged = [...item.broken.map(seen => ({ ...seen, verdict: 'broken' })), ...item.obeyed.map(seen => ({ ...seen, verdict: 'obeyed' }))]
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));
    const worksNow = judged.length >= 2 && judged[0].verdict === 'obeyed' && judged[1].verdict === 'obeyed';
    if (item.broken.length && !worksNow) {
      const fix = ruleFix(root, item, files);
      const same = fix.edits.length === 1 && fix.edits[0].kind === 'replace' && fix.edits[0].old === fix.edits[0].new;
      if (same && item.writtenAt && item.writtenAt > item.broken[0].startedAt) {
        rewritten.push({ id: `rule:${item.key}`, kind: 'rule', ruleText: item.text, files: [item.file], line: item.line, evidence: evidence(item.broken), changedAt: item.writtenAt });
        continue;
      }
      const times = item.broken.reduce((sum, seen) => sum + (seen.times || 1), 0);
      failing.push({ id: `rule:${item.key}`, kind: 'rule', line: item.line, ruleText: item.text, weight: 100 + item.broken.length * 10 + times, files: [item.file],
        title: `Agents broke the rule "${item.text}"`,
        sentence: `The rule is in ${item.file} (line ${item.line}${item.also.length ? `, also line ${item.also.join(', ')}` : ''}) and was loaded, but agents broke it in ${plural(item.broken.length, 'session')}${times > item.broken.length ? ` (${times} times)` : ''}.`,
        evidence: evidence(item.broken), fix: { how: 'diff', ...fix, prompt: rulePrompt(root, item, fix) } });
    } else if (worksNow) {
      const older = item.broken[0];
      working.push({ id: `rule:${item.key}`, kind: 'rule', title: item.text, ruleText: item.text,
        obeyed: older ? item.obeyed.filter(seen => seen.startedAt > older.startedAt).length : item.obeyed.length,
        sentence: older ? `Obeyed in the ${plural(item.obeyed.filter(seen => seen.startedAt > older.startedAt).length, 'session')} since it was last broken (${day(older.startedAt)}, session ${older.sessionId.slice(0, 8)}). Keep as is.`
          : `Obeyed in ${plural(item.obeyed.length, 'session')}, never broken. Keep as is.`,
        where: `${item.file}, line ${item.line}`, evidence: evidence(item.obeyed) });
    }
  }
  for (const item of stale) {
    const question = item.questions[0];
    const removed = item.removed.find(r => r.file?.endsWith('index.md')) ?? item.removed[0];
    const evidence = [
      { kind: 'git', text: `Moved from ${item.from} to ${item.to} on ${item.moved.at} (commit ${item.moved.commit}).` },
      ...(item.mark ? [{ kind: 'quote', text: `${item.mark.file}, line ${item.mark.line}: "${item.mark.text.replace(/^[-*]\s+/, '')}"` }] : []),
      ...(removed ? [{ kind: 'git', text: `The link "${removed.text.replace(/^[-*]\s+/, '')}" was taken out of ${removed.file} in commit ${removed.commit}.` }] : []),
      ...item.questions.map(q => ({ kind: 'question', text: `The question "${q.question}" was last answered on ${q.answeredAt}, on the saved map "${q.version}", which still had the link "${q.link?.text ?? item.from}" in ${q.link?.file ?? 'a file'}.` })),
      ...item.files.map(file => ({ kind: 'file', text: `${file} still names the old path ${item.from}.` })),
      ...item.sessions.map(s => ({ kind: 'session', sessionId: s.id, startedAt: s.startedAt, text: 'This session opened the old file.' })),
    ];
    failing.push({ id: item.id, kind: 'stale', from: item.from, to: item.to, nameFiles: item.files, weight: 90, files: [...new Set([item.from, item.to, ...item.files])],
      title: question ? `The question "${question.question}" was answered through an old link` : `Pointers still lead to ${item.from}, which moved`,
      sentence: `${item.to} ${item.mark ? 'is marked as old' : 'moved'}${item.mark ? '' : ` from ${item.from}`}, so ${question ? 'the last answer of this question does not test the context you have now' : 'what points to it leads agents to an old place'}.`,
      evidence,
      fix: question
        ? { how: 'rerun', questionId: question.questionId,
            text: 'Save the current files as a new map, so the question runs again on what is true now. Then run it from Questions, or change its expected answer if the source moved.',
            prompt: `In ${root}, the benchmark question "${question.question}" (expected "${question.expected}") was last answered on a map that still linked ${item.from}. That file moved to ${item.to} and is marked old. Find the file that now holds the answer, and update the question's expected answer if needed.` }
        : { how: 'prompt', text: `Change these files so they point to the file that is the source now: ${item.files.join(', ')}.`,
            prompt: `In ${root}, ${item.files.join(', ')} still point to ${item.from}, which moved to ${item.to}${item.mark ? ' and is marked old' : ''}. Point them to the file that is the source now.` } });
  }
  for (const fix of report?.fixes?.list ?? []) {
    failing.push({ id: `report:${fix.kind}:${(fix.files ?? []).join(',') || fix.target}`, kind: 'report', reportId: fix.id, fixKind: fix.kind, target: fix.target ?? null, line: fix.line ?? null, weight: Math.min(80, 20 + (fix.needs ?? 0) * 5), files: fix.files?.length ? fix.files : [fix.target].filter(Boolean),
      title: fixTitle(fix), sentence: fix.text.length > 260 ? `${fix.text.slice(0, 257)}…` : fix.text,
      needed: sessionsNeeding(report, fix.files ?? []).length,
      evidence: sessionsNeeding(report, fix.files ?? []).slice(0, 4).map(s => ({ sessionId: s.sessionId, startedAt: s.startedAt, quotes: [s.quote], paths: s.paths })),
      fix: { how: 'agent', files: fix.files ?? [], target: fix.target ?? null, text: 'An agent prepares the change in a copy of the project. You see the diff, then write the files.', prompt: fix.text } });
  }

  // Applied fixes leave Failing and are watched. Items marked "not a problem" leave too.
  const applied = new Map(state.applied.map(item => [item.id, item]));
  const shownFailing = failing.filter(item => !state.dismissed[item.id] && !applied.has(item.id)).sort((a, b) => b.weight - a.weight);
  const ids = new Set(failing.map(item => item.id));
  const measured = questionsAndMap({ root, outDir, report, applied: state.applied });
  const watching = state.applied.map(item => ({ ...watchStatus(item, { answers, failingIds: ids, stale, outDir, summary, report }), effect: measured.effectOf(item.at) }));
  const workingNow = working.sort((a, b) => b.evidence.length - a.evidence.length);

  const checkedAt = [summary?.at, ...answers.map(a => a.at)].filter(Boolean).sort().at(-1) ?? null;
  const screen = {
    name: path.basename(root), root, key: path.basename(outDir),
    header: {
      score: report?.score?.project?.score ?? null, label: report?.score?.project?.label ?? null,
      sample: sampleOf(summary), tokens: usedTokens(outDir), checkedAt,
      sessions: { checked: answers.filter(a => a.ok).length, waiting: answers.filter(a => a.waiting).length, total: sessionsChecked(report, answers) },
      trend: trendOf(outDir, summary),
      counts: { failing: shownFailing.length, working: workingNow.length, watching: watching.length },
      next: nextAction({ failing: shownFailing, watching, questions: measured.questions }),
    },
    failing: shownFailing, working: workingNow, watching, questions: measured.questions, map: measured.map,
    dismissed: failing.filter(item => state.dismissed[item.id]).map(item => ({ id: item.id, title: item.title, at: state.dismissed[item.id] })),
  };
  // The data of the new screen (viewer/src/screen/types.ts), beside the old fields that the old views still read.
  const place = hasHandbook(root, home) ? 'handbook' : 'project';
  // The problems of the new Problems view and their score (problems.mjs), from the saved rule and told checks.
  const found = problemsNow({ root, home, outDir, state, files, ruleAnswers: answers, sessions: recent });
  await problemTraces(outDir, root, found);
  const settings = readJson(path.join(outDir, 'settings.json'), {}), model = settings.intentsModel || 'sonnet';
  Object.assign(screen, newScreen({ root, place, found, report, summary, state, failing, shownFailing, rewritten, working: workingNow, watching, measured, checkedAt,
    traces: await analysisTraces(outDir, root, report?.score?.sessions ?? []), scoreAt: summary?.at ?? null,
    tests: testsOf({ outDir, root, place, started: new Map((report?.sessions?.list ?? []).map(s => [s.sessionId, s.startedAt ?? null])) }),
    versions: versionViews({ dir: outDir, root }), unread: unreadSessions(root, home, report), check: checkView({ root, home, outDir, model, canCheck }) }));
  screen.score.recheck.model = model;
  const previous = summary?.goalMethod === goalMethod && summary.goalScore === screen.score.value && screen.score.value != null
    ? readJson(path.join(outDir, 'history.json'), []).findLast(row => row.goalMethod === goalMethod && row.at < summary.at)
    : null;
  screen.score.change = Number.isFinite(previous?.goalScore) ? {
    at: previous.at, points: summary.goalScore - previous.goalScore,
    sameSessions: !!summary.comparisonKey && previous.comparisonKey === summary.comparisonKey && previous.sessionSample === summary.sessionSample
  } : null;
  mkdirSync(outDir, { recursive: true });
  // The list of projects shows the same score as the screen (the score of report.score.project).
  writeFileSync(path.join(outDir, 'screen-summary.json'), JSON.stringify({ at: new Date().toISOString(), score: screen.score.value,
    label: screen.header.label, toFix: shownFailing.length, sample: screen.header.sample.text, early: screen.header.sample.early,
    // The score of the Problems view, with its own method name: the project list does not compare it with the old score.
    problemMethod: PROBLEMS_METHOD, problemScore: found.score.value, problemNeeds: found.score.needs, problemSessions: found.score.sessions,
    problemsOpen: found.list.filter(item => item.status === 'open').length }) + '\n');
  return screen;
}

// The session files of the project that the report does not hold yet (not read, not skipped): what Check again reads
// with the model. null when the report is missing, so the page says no number.
function unreadSessions(root, home, report) {
  if (!report?.sessions) return null;
  const folder = sessionFolder(home, root);
  if (!existsSync(folder)) return 0;
  const known = new Set([...(report.sessions.list ?? []).map(s => s.sessionId), ...(report.sessions.agents ?? []).map(s => s.sessionId),
    ...(report.sessions.skipped ?? []).map(s => String(s.file ?? '').replace(/\.jsonl$/, ''))]);
  return readdirSync(folder).filter(name => name.endsWith('.jsonl') && !known.has(name.slice(0, -6))).length;
}

// The sessions that a check has read: by the report (what each session needed) or by the rule check.
function sessionsChecked(report, answers) {
  const ids = new Set(answers.filter(a => a.ok).map(a => a.sessionId));
  for (const session of report?.intents?.sessions ?? []) if (session.status === 'ok') ids.add(session.sessionId);
  return ids.size;
}

// The score of the check before this one, when it was different.
function trendOf(outDir, summary) {
  if (!Number.isFinite(summary?.score)) return null;
  const history = readJson(path.join(outDir, 'history.json'), []);
  const older = (Array.isArray(history) ? history : []).filter(entry => Number.isFinite(entry.score) && entry.at < summary.at).sort((a, b) => (a.at < b.at ? 1 : -1));
  const previous = older[0];
  return previous ? { previous: previous.score, at: previous.at, delta: summary.score - previous.score } : null;
}

// The one thing to do now. Questions come first, so that a fix can be measured.
function nextAction({ failing, watching, questions }) {
  if (questions.problem) return { kind: 'problem', text: `The questions and the map could not be read: ${questions.problem}` };
  if (!questions.list.length) return { kind: 'add-questions', text: questions.suggestions.length
    ? `Add questions from your sessions: ${plural(questions.suggestions.length, 'file')} agents had to search for. They measure if a fix helps.`
    : 'Add a few questions an agent must be able to answer. They measure if a fix helps.' };
  if (questions.toRun.now + questions.toRun.before) return { kind: 'run-questions', text: `Run the questions: ${plural(questions.toRun.now + questions.toRun.before, 'answer')} missing.` };
  if (failing.length) return { kind: 'fix', id: failing[0].id, text: `Fix the worst problem: ${failing[0].title}` };
  if (watching.some(item => item.status === 'waiting')) return { kind: 'wait', text: 'Work as usual. The next sessions show if your fixes held.' };
  return { kind: 'check', text: 'Nothing to fix. Check new sessions after your next work.' };
}

// Held or came back, from the checks that ran after the fix.
// The answer of a question on one saved map, or null.
function questionRun(outDir, versionId, questionId) {
  const file = path.join(outDir, 'map-versions', 'versions.sqlite');
  if (!versionId || !questionId || !existsSync(file)) return null;
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const row = db.prepare('SELECT data FROM results WHERE versionId = ? AND questionId = ?').get(versionId, questionId);
    return row ? JSON.parse(row.data) : null;
  } catch { return null; } finally { db.close(); }
}

function watchStatus(item, { answers, failingIds, stale, outDir, summary, report }) {
  const base = { id: item.id, kind: item.kind, title: item.title, appliedAt: item.at, files: item.files ?? [] };
  if (item.kind === 'rule') {
    // Only a session that had the rule in its context tests the fix.
    const tested = a => (a.loaded ?? []).some(key => item.watch.includes(key)) || a.rules.some(rule => item.watch.includes(`${rule.file}:${rule.line}`));
    const after = answers.filter(a => a.ok && a.startedAt && a.startedAt > item.at && tested(a))
      .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
    const back = after.find(a => a.rules.some(rule => rule.verdict === 'broken' && item.watch.includes(`${rule.file}:${rule.line}`)));
    if (back) return { ...base, status: 'came-back', text: `Came back in session ${back.sessionId.slice(0, 8)} (${day(back.startedAt)}).`, short: 'It came back in a later session.', sessionId: back.sessionId };
    return after.length ? { ...base, status: 'held', text: `Held in ${plural(after.length, 'session')} since ${day(item.at)}.`, short: `Held in ${plural(after.length, 'session')} since then.` }
      : { ...base, status: 'waiting', text: `Applied on ${day(item.at)}. No session since then had this rule in its context yet.`, short: 'No session has used it yet.' };
  }
  if (item.kind === 'stale') {
    if (stale.some(found => found.id === item.id && found.questions.length)) return { ...base, status: 'came-back', text: 'The question was answered again through the old link.', short: 'The test was answered again through the old link.' };
    const ran = questionRun(outDir, item.versionId, item.questionId);
    if (!ran) return { ...base, status: 'waiting', text: `Applied on ${day(item.at)}. Run the question from Questions to check it.`, short: 'Run the test again to check it.' };
    return { ...base, status: 'held', text: `Held: the question ran on the current files${ran.status ? ` (${ran.status})` : ''}, with no old link.`, short: 'Held: the test ran on the files now, with no old link.' };
  }
  // A fix from the report: does a newer report find the same problem again?
  if (!summary?.at || summary.at < item.at) return { ...base, status: 'waiting', text: `Applied on ${day(item.at)}. The next check will say if it held.`, short: 'The next check will say if it held.' };
  if (failingIds.has(item.id)) return { ...base, status: 'came-back', text: `Came back in the check of ${day(summary.at)}.`, short: 'It came back in the next check.' };
  const later = (report?.sessions?.list ?? []).filter(s => s.startedAt && s.startedAt > item.at).length;
  return { ...base, status: 'held', text: later ? `Held in ${plural(later, 'session')} since ${day(item.at)}.` : `Held in the check of ${day(summary.at)}.`,
    short: later ? `Held in ${plural(later, 'session')} since then.` : 'Held in the next check.' };
}

// ---------- the actions ----------

function applyEdits(root, fix) {
  const file = path.join(root, fix.file);
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const lines = text.split('\n');
  for (const edit of fix.edits) {
    if (edit.kind === 'replace') {
      if (lines[edit.line - 1] !== edit.old) throw new Error(`${fix.file} changed: line ${edit.line} is no longer the rule. Check again first.`);
      lines[edit.line - 1] = edit.new;
    } else {
      if (lines.at(-1) === '') lines.pop();
      lines.push(...edit.lines, '');
    }
  }
  writeFileSync(file, lines.join('\n'));
}

async function apply({ root, home, outDir, toolRoot, id, files, shown }) {
  const screen = await buildScreen({ root, home, outDir });
  const item = screen.failing.find(entry => entry.id === id);
  if (!item) throw new Error('This problem is not in the list any more. Reload the page.');
  if (item.kind === 'rule' && shown !== undefined && shown !== item.fix.diff) throw new Error('The fix changed since the page showed it. Reload the page and look at it again.');
  const record = { id, kind: item.kind, title: item.title, at: new Date().toISOString() };
  // The saved version that the files are before the fix: the parent of the version the fix makes.
  if (item.kind === 'report' && !preparedPatches(outDir, item.reportId)) throw new Error('The prepared change is not for this problem. Ask an agent for a fix again.');
  // When the files now differ from every saved version, they are saved first, so the version from before the fix exists
  // and the version of the fix holds only the fix.
  const { createVersion: saveVersion, mapState, mapWorkingState } = await import('./ui/map-versions.mjs');
  let parentId = null;
  if (item.kind !== 'stale') {
    mkdirSync(outDir, { recursive: true });
    const { saved, working } = mapWorkingState({ dir: outDir, root });
    parentId = working && !working.filesChanged ? working.versionId
      : saveVersion({ dir: outDir, root, name: uniqueName(saved.versions), ...(working?.versionId && { parentId: working.versionId }) }).createdVersionId;
  }
  if (item.kind === 'rule') {
    applyEdits(root, item.fix);
    Object.assign(record, { files: [item.fix.file], watch: item.fix.watch, diff: item.fix.diff });
  } else if (item.kind === 'stale') {
    const result = saveVersion({ dir: outDir, root, name: uniqueName(mapState({ dir: outDir }).versions) });
    Object.assign(record, { versionId: result.createdVersionId, questionId: item.fix.questionId });
  } else {
    const { applyFix, readyFix } = await import('./fix-worktree.mjs');
    if (!readyFix(outDir)) throw new Error('Prepare the change first.');
    const result = applyFix({ root, outDir, files });
    if (result.conflicts.length) throw new Error(`These files changed after the change was prepared: ${result.conflicts.join(', ')}`);
    Object.assign(record, { files });
  }
  // A written rule fix or report fix is saved as a new version, with the fix that made it. When the files are now the
  // same as a saved version (a draft with this fix, for example), that version is the one in the handbook.
  if (item.kind !== 'stale') {
    const { patchVersionMetadata } = await import('./ui/map-versions.mjs');
    const fix = { id, name: screen.oldProblems.open.find(entry => entry.id === id)?.fixName ?? item.title };
    const { saved, working } = mapWorkingState({ dir: outDir, root });
    if (working && !working.filesChanged) {
      const version = saved.versions.find(entry => entry.id === working.versionId);
      const fixes = [...(Array.isArray(version?.fixes) ? version.fixes : []).filter(entry => entry?.id !== id), fix];
      patchVersionMetadata({ dir: outDir, versionId: working.versionId, patch: { draft: false, fixes } });
      record.versionId = working.versionId;
    } else {
      record.versionId = saveVersion({ dir: outDir, root, name: uniqueName(saved.versions), parentId, metadata: { fixes: [fix] } }).createdVersionId;
    }
  }
  const state = readState(outDir);
  state.applied = [...state.applied.filter(entry => entry.id !== id), record];
  writeState(outDir, state);
  return { applied: record };
}

// Use this version, and watch the fixes it holds as Write the fix does: an open problem whose fix is in the version
// moves to "Fixed, waiting to see". Why: the written line no longer matches the broken rule, so without a record the
// problem left every list of the page.
// The record of an applied fix for a proposal whose draft is now in the project: the line that holds the new text,
// the nearest to the line of the proposal.
function appliedFromProposal(root, sent, fix, at) {
  const lines = existsSync(path.join(root, sent.file)) ? readFileSync(path.join(root, sent.file), 'utf8').split('\n') : [];
  const hits = lines.map((line, k) => (line === sent.after ? k + 1 : 0)).filter(Boolean);
  if (!hits.length) return null;
  const line = hits.sort((x, y) => Math.abs(x - (sent.line ?? x)) - Math.abs(y - (sent.line ?? y)))[0];
  return { id: sent.id, kind: 'problem', check: sent.id.startsWith('told:') ? 'told' : 'rule', title: fix.name, at, versionId: sent.versionId, parentId: null,
    file: sent.file, files: [sent.file], line, how: sent.how, before: sent.how === 'replace' ? sent.now : null, after: sent.after };
}

async function useVersionWithFixes({ root, home, outDir, versionId, shown }) {
  const screen = await buildScreen({ root, home, outDir });
  const fixes = versionViews({ dir: outDir, root }).list.find(version => version.id === versionId)?.fixes ?? [];
  const result = useVersion({ dir: outDir, root, versionId, shown });
  const state = readState(outDir);
  const at = new Date().toISOString();
  for (const fix of fixes) {
    // A fix sent as a proposal from the Problems view (problem-fix.mjs): its draft is in the project now, so the fix waits.
    const sent = (state.proposed ?? []).find(entry => entry.id === fix.id && entry.versionId === versionId);
    if (sent) {
      const record = appliedFromProposal(root, sent, fix, at);
      if (record) { state.applied = [...state.applied.filter(entry => entry.id !== fix.id), record]; state.proposed = state.proposed.filter(entry => entry !== sent); }
      continue;
    }
    const item = screen.failing.find(entry => entry.id === fix.id);
    if (!item || item.kind === 'stale' || state.applied.some(entry => entry.id === fix.id)) continue;
    const record = { id: fix.id, kind: item.kind, title: item.title, at, versionId };
    if (item.kind === 'rule') Object.assign(record, { files: [item.fix.file], watch: item.fix.watch, diff: item.fix.diff });
    else Object.assign(record, { files: item.files ?? [] });
    state.applied.push(record);
  }
  writeState(outDir, state);
  return result;
}

// A draft: the files now plus the picked fixes, saved only as a version. Only a fix with a known change can go in:
// a rule fix that changes its line, or the prepared change of a report problem.
async function draftVersion({ root, home, outDir, name, ids }) {
  if (!ids.length) throw new Error('Pick at least one fix.');
  const screen = await buildScreen({ root, home, outDir });
  const fixes = ids.map(id => {
    const item = screen.failing.find(entry => entry.id === id);
    const problem = screen.oldProblems.open.find(entry => entry.id === id);
    if (!item || !problem) throw new Error('A picked problem is not in the list any more. Reload the page.');
    if (item.kind === 'rule' && !problem.fix.same) return { id, name: problem.fixName, fix: { how: 'diff', file: item.fix.file, edits: item.fix.edits } };
    const patches = item.kind === 'report' ? preparedPatches(outDir, item.reportId) : null;
    if (patches?.length) return { id, name: problem.fixName, fix: { how: 'agent', patches } };
    throw new Error(`The fix of "${problem.title}" has no known change yet.`);
  });
  return createDraftVersion({ dir: outDir, root, name, fixes });
}

// The debug command `problem-facts`, no model call. With --session: the facts of that session that the told check
// reads, and for each message the files that were in front of the agent. With --at and --file: that file of the notes
// at that minute (notes-at.mjs).
function problemFacts({ root, home, session, at, file }) {
  if (at) {
    if (!file) throw new Error('Give --file with --at.');
    const notes = notesReplay({ root, home }).at(at);
    return { at: notes.at, base: notes.base, file, text: notes.files[file] ?? null };
  }
  if (!session) throw new Error('Give --session=<id>, or --at=<time> with --file=<path>.');
  const item = projectSessions(root, home, 1000).find(entry => entry.id === session || entry.id.startsWith(session));
  if (!item) throw new Error(`No session ${session} in the folder of this project.`);
  const facts = sessionFacts(item.file, { root, home });
  return { ...facts, messages: facts.messages.map(message => ({ ...message,
    seen: [...seenBefore(facts, message.at)].map(([seenPath, how]) => ({ path: seenPath, how })) })) };
}

// Run the report, the rule check and the told check on the new sessions. calls: false uses only what is saved.
// With calls, every model call of the check is one recorded run (operation check): the session analysis in the child
// process joins it by its id (JOINED_RUN_ENV), then the rule check and the told check run inside it. traceRunId: the id
// of that run, in map-versions/check-run.json from the start to the end, so the page can link to it while the job runs
// (viewer/server/screen.ts).
async function checkOnce({ root, home, outDir, toolRoot, calls, sessions, only, hold = [] }) {
  let traceRunId = null;
  const work = async (runId) => {
    traceRunId = runId;
    const args = [path.join(toolRoot, 'bin', 'context-health.mjs'), root, '--no-open', calls ? '--yes' : '--no-calls',
      ...(only ?? []).flatMap(id => ['--only', id]), ...hold.flatMap(id => ['--hold', id])];
    const code = await new Promise(resolve => {
      const child = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ...(runId && { [JOINED_RUN_ENV]: runId }) } });
      child.on('exit', resolve);
      child.on('error', () => resolve(1));
    });
    const rules = await ruleCheck({ root, home, outDir, limit: sessions, calls, only, hold, log: line => console.error(line) });
    // The told check reads the same sessions as the rule check, so both checks and the score cover one window.
    const told = await toldCheck({ root, home, outDir, limit: sessions, calls, only, hold, model: readJson(path.join(outDir, 'settings.json'), {}).intentsModel || 'sonnet', log: line => console.error(line) });
    return { code, rules, told };
  };
  let result;
  if (!calls) result = await work(null);
  else {
    const runFile = path.join(outDir, 'map-versions', 'check-run.json');
    const info = { pid: process.pid, startedAt: new Date().toISOString(), traceRunId: randomUUID() };
    writeRunFile(runFile, info);
    try { result = await traceRun({ dir: outDir, root, operation: 'check', id: info.traceRunId }, () => work(info.traceRunId)); }
    finally { rmSync(runFile, { force: true }); }
  }
  const { code, rules, told } = result;
  const model = readJson(path.join(outDir, 'settings.json'), {}).intentsModel || 'sonnet';
  const trace = traceRunId && (await listTraceRuns({ dir: outDir, root, operation: 'check' })).find(run => run.id === traceRunId);
  const callInfo = { total: trace?.callCount ?? 0, model };
  const failures = readJson(path.join(outDir, 'summary.json'), {})?.analysis?.failures ?? [];
  const failedSessions = new Set(failures.map(item => item.sessionId).filter(Boolean));
  const ruleAnswers = new Map(rules.answers.map(answer => [answer.sessionId, answer]));
  const toldAnswers = new Map(told.answers.map(answer => [answer.sessionId, answer]));
  const states = Object.fromEntries(only.map(id => {
    const rule = ruleAnswers.get(id), tell = toldAnswers.get(id);
    if (failedSessions.has(id)) return [id, 'failed'];
    if (!rule && !tell) return [id, 'skipped'];
    return [id, rule?.ok && tell?.ok ? 'checked' : 'failed'];
  }));
  if (code !== 0) {
    const error = new Error('The session report failed. Run context-health in the project folder for details.');
    error.callInfo = callInfo;
    if (code === 2 && failures.length && failures.every(item => only.includes(item.sessionId))) error.states = states;
    throw error;
  }
  return { states, report: 'ok', rules: { sessions: rules.answers.length, checked: rules.answers.filter(a => a.ok).length },
    told: { sessions: told.answers.length, checked: told.answers.filter(a => a.ok).length }, tokens: usedTokens(outDir), callInfo };
}

async function check(args) {
  if (!args.auto) {
    const failed = args.retry ? Object.entries(readCheckQueue(args.outDir).sessions)
      .filter(([, saved]) => saved.state === 'failed')
      .map(([sessionId, saved]) => ({ sessionId, size: saved.size, file: saved.file, reason: 'retry' })) : null;
    if (args.retry && (!args.calls || failed.length !== args.expect || !failed.length)) throw new Error('The failed session count changed. Reload the page and try again.');
    const notes = failed ?? manualCandidates(args.root, args.home, args.sessions).flatMap(item => {
      const session = readSession(item.file);
      if (!eligibleForCheck(session)) return [];
      const stat = statSync(item.file);
      return [{ sessionId: item.id, file: item.file, reason: 'manual', finishedAt: new Date().toISOString(), size: stat.size, mtime: stat.mtimeMs }];
    }).slice(0, args.sessions);
    if (!notes.length) { await buildScreen(args); return { report: 'ok', rules: { sessions: 0, checked: 0 }, told: { sessions: 0, checked: 0 }, tokens: usedTokens(args.outDir) }; }
    const run = beginCheck(args.outDir, notes, args.retry ? 'retry' : 'manual');
    let result;
    try {
      result = await checkOnce({ ...args, only: notes.map(note => note.sessionId) });
    } catch (error) {
      endCheck(args.outDir, run, notes, { error, states: error.states }, error.callInfo);
      await buildScreen(args);
      throw error;
    }
    endCheck(args.outDir, run, notes, result, result.callInfo);
    await buildScreen(args);
    return result;
  }
  closeInterrupted(args.outDir);
  const runs = [];
  const data = path.dirname(args.outDir), key = path.basename(args.outDir);
  const mark = path.join(data, '.runs', key + '.json');
  const next = () => readJson(path.join(data, '.auto.json'), {})[key]?.on === false ? [] : waitingNotes(args.outDir).slice(0, args.sessions);
  for (;;) {
    let notes = next();
    if (!notes.length) {
      await buildScreen(args);
      // A finish published after this last read can start its own worker.
      notes = withQueueLock(args.outDir, () => {
        const batch = next();
        const owner = readJson(mark, null);
        if (!batch.length && owner?.auto && owner.pid === process.pid) unlinkSync(mark);
        return batch;
      });
      if (!notes.length) break;
    }
    const run = beginCheck(args.outDir, notes);
    const hold = holdSessions(args.root, args.home, finishNotes(args.outDir));
    let result;
    try { result = await checkOnce({ ...args, only: notes.map(note => note.sessionId), hold }); }
    catch (error) { result = { error, states: error.states, callInfo: error.callInfo }; }
    runs.push(endCheck(args.outDir, run, notes, result, result.callInfo));
  }
  return { automatic: true, runs, waiting: waitingNotes(args.outDir).length };
}

// Apply, Undo, Send as a proposal, and Ask the AI to rewrite it, on the row of the Problems view as it is now.
async function problemAction(command, { root, home, outDir, id, neu, ask, yes }) {
  if (!id) throw new Error('Give --id.');
  const store = { read: () => readState(outDir), write: state => writeState(outDir, state) };
  if (command === 'problem-undo') return undoProblem({ root, id, store });
  const row = problemsNow({ root, home, outDir }).list.find(item => item.id === id);
  if (command === 'problem-apply') return applyProblem({ root, outDir, row, neu, store });
  if (command === 'problem-propose') return proposeProblem({ root, outDir, row, neu, store });
  if (!yes) throw new Error('Asking the AI makes one model call. Add --yes.');
  return rewriteProblem({ outDir, row, ask, current: neu, model: readJson(path.join(outDir, 'settings.json'), {}).intentsModel || 'sonnet' });
}

export async function screenCommand(command, argv, { toolRoot, home }) {
  // The tests-* and test-* commands of the Tests view have their own options and modules (screen-tests.mjs).
  if (TEST_COMMANDS.includes(command)) return testsCommand(command, argv, { toolRoot, home });
  let values, positionals;
  try {
    ({ values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: {
      yes: { type: 'boolean', default: false }, sessions: { type: 'string', default: String(DEFAULT_CHECK_SESSIONS) }, id: { type: 'string' },
      file: { type: 'string', multiple: true }, undo: { type: 'boolean', default: false }, shown: { type: 'string' },
      question: { type: 'string' }, expected: { type: 'string' }, 'expected-file': { type: 'string' }, session: { type: 'string' }, goal: { type: 'string' }, expect: { type: 'string' },
      intent: { type: 'string' }, version: { type: 'string' }, 'by-map': { type: 'boolean', default: false }, 'question-id': { type: 'string' }, name: { type: 'string' }, fix: { type: 'string', multiple: true }, new: { type: 'string' }, ask: { type: 'string' }, a: { type: 'string' }, b: { type: 'string' }, at: { type: 'string' },
      auto: { type: 'boolean', default: false }, retry: { type: 'boolean', default: false } } }));
    const root = path.resolve(positionals[0] ?? '.');
    const outDir = path.join(dataRootOf(toolRoot, home), projectKey(root));
    const sessions = Math.max(1, Number(values.sessions) || 10);
    if (command === 'screen') print(await buildScreen({ root, home, outDir }));
    else if (command === 'problem-facts') print(problemFacts({ root, home, session: values.session, at: values.at, file: values.file?.[0] }));
    else if (command === 'rules') {
      const result = await ruleCheck({ root, home, outDir, limit: sessions, calls: values.yes, log: line => console.error(line) });
      print({ sessions: result.answers.length, checked: result.answers.filter(a => a.ok).length, tokens: usedTokens(outDir) });
    } else if (command === 'told') {
      const result = await toldCheck({ root, home, outDir, limit: sessions, calls: values.yes, model: readJson(path.join(outDir, 'settings.json'), {}).intentsModel || 'sonnet', log: line => console.error(line) });
      print({ sessions: result.answers.length, checked: result.answers.filter(a => a.ok).length, waiting: result.answers.filter(a => a.waiting).length, tokens: usedTokens(outDir) });
    } else if (command === 'check') print(await check({ root, home, outDir, toolRoot, calls: values.yes, sessions, auto: values.auto, retry: values.retry, expect: Number(values.expect) }));
    else if (command === 'question-add') {
      if (!values.question) throw new Error('Write a question.');
      if (!values.expected && !values['expected-file']) throw new Error('Give the expected answer: a few words or a file.');
      if (values.intent && !/^r\d{1,6}$/.test(values.intent)) throw new Error('Choose an intent of the list.');
      print(addScreenQuestion({ root, outDir, question: values.question, expected: values.expected, expectedFile: values['expected-file'], session: values.session, goal: values.goal, intent: values.intent }));
    } else if (command === 'question-remove') {
      if (!values.id) throw new Error('Give --id.');
      print(removeScreenQuestion({ outDir, id: values.id }));
    } else if (command === 'questions-run') {
      if (!values.yes) throw new Error('Running the questions makes model calls (Sonnet). Add --yes.');
      const expect = values.expect === undefined ? undefined : Number(values.expect);
      print(await runQuestions({ root, outDir, toolRoot, applied: readState(outDir).applied, expect, versionId: values.version ?? null, byMap: values['by-map'], questionId: values['question-id'] ?? null, log: line => console.error(line) }));
    } else if (command === 'apply') {
      if (!values.id) throw new Error('Give --id.');
      print(await apply({ root, home, outDir, toolRoot, id: values.id, files: values.file ?? [], shown: values.shown }));
    } else if (command === 'version-new') {
      if (!values.name) throw new Error('Give the version a name.');
      print(await draftVersion({ root, home, outDir, name: values.name, ids: values.fix ?? [] }));
    } else if (command === 'version-diff') {
      if (!values.a || !values.b) throw new Error('Give --a and --b: a version id, or handbook for the files now.');
      print(versionDiff({ dir: outDir, root, a: values.a, b: values.b }));
    } else if (command === 'version-map') {
      if (!values.version) throw new Error('Give --version.');
      print(versionMap({ dir: outDir, versionId: values.version }));
    } else if (command === 'version-use') {
      if (!values.version) throw new Error('Give --version.');
      print(await useVersionWithFixes({ root, home, outDir, versionId: values.version, shown: values.file ?? [] }));
    } else if (command === 'problem-apply' || command === 'problem-undo' || command === 'problem-propose' || command === 'problem-rewrite') {
      print(await problemAction(command, { root, home, outDir, id: values.id, neu: values.new, ask: values.ask, yes: values.yes }));
    } else if (command === 'dismiss') {
      if (!values.id) throw new Error('Give --id.');
      const state = readState(outDir);
      if (values.undo) delete state.dismissed[values.id]; else state.dismissed[values.id] = new Date().toISOString();
      writeState(outDir, state);
      print({ ok: true });
    }
    return 0;
  } catch (error) {
    print({ error: error.message });
    console.error(error.message);
    return 1;
  }
}
