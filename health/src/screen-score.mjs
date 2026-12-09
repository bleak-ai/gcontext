// The counts in the saved file check are exact. Its displayed goal and part marks are rounded.
import { listTraceRuns, traceStore } from './request-inspection.mjs';

// The newest done call for each wanted key, across the recorded runs of the project that can hold it: the runs of
// context-health alone (analysis) and the runs of the check job (check), newest first. keyOf(label): the key of a call, or null.
async function latestCalls(dir, root, wanted, keyOf) {
  const traces = new Map();
  if (!wanted.size) return traces;
  const runs = [...await listTraceRuns({ dir, root, operation: 'analysis' }), ...await listTraceRuns({ dir, root, operation: 'check' })]
    .sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''));
  for (const { id } of runs) {
    const run = await traceStore(dir).readRun(id).catch(() => null);
    for (const call of (run?.items ?? []).toReversed()) {
      if (call.kind !== 'call' || call.status !== 'done') continue;
      const key = keyOf(call.label ?? '');
      if (key && wanted.delete(key)) traces.set(key, { runId: id, callId: call.id });
    }
    if (!wanted.size) break;
  }
  return traces;
}

export function analysisTraces(dir, root, sessions) {
  return latestCalls(dir, root, new Set(sessions.map(s => s.sessionId)),
    label => /^Session analysis: (.+?)(?: \(retry\))?$/.exec(label)?.[1] ?? null);
}

// The call that found each problem, for "See the trace" in "Where it happened": the rule check of the session for a
// rule problem, the told check of the session (else its notes call) for a told problem. It adds trace to each item of
// happened: { runId, callId }, or null when no recorded call is left.
const CHECK_CALL = /^(Rule check|Told check|Told check notes) (\S{8})(?: \(\d+\))?(?: \(retry\))?$/;
export async function problemTraces(dir, root, found) {
  const rows = [...(found?.list ?? []), ...(found?.dismissed ?? [])];
  const wanted = new Set();
  for (const row of rows) for (const item of row.happened ?? []) {
    const id = String(item.session ?? '').slice(0, 8);
    if (row.check === 'rule') wanted.add(`Rule check ${id}`);
    else wanted.add(`Told check ${id}`), wanted.add(`Told check notes ${id}`);
  }
  const traces = await latestCalls(dir, root, wanted, label => { const m = CHECK_CALL.exec(label); return m ? `${m[1]} ${m[2]}` : null; });
  for (const row of rows) for (const item of row.happened ?? []) {
    const id = String(item.session ?? '').slice(0, 8);
    item.trace = (row.check === 'rule' ? traces.get(`Rule check ${id}`) : traces.get(`Told check ${id}`) ?? traces.get(`Told check notes ${id}`)) ?? null;
  }
  return found;
}

const keys = ['found', 'cheap', 'missing'];
const rounded = (values, target) => {
  const result = values.map(Math.floor);
  const left = target - result.reduce((a, b) => a + b, 0);
  const order = values.map((value, i) => ({ i, remainder: value - result[i] })).sort((a, b) => b.remainder - a.remainder);
  for (const { i } of order.slice(0, left)) result[i]++;
  return result;
};

export function exactMarks(goal) {
  return [goal.found?.counted ? goal.found.found / goal.found.counted : null,
    goal.cheap?.readTokens ? goal.cheap.neededTokens / goal.cheap.readTokens : null,
    goal.missing?.score != null ? 1 / (1 + goal.missing.count) : null];
}

function contributions(goals, value) {
  if (!goals.length || value == null) return {};
  const got = [0, 0, 0], possible = [0, 0, 0];
  for (const goal of goals) {
    const marks = exactMarks(goal);
    const count = marks.filter(mark => mark != null).length;
    if (!count) return {};
    const weight = 100 / goals.length / count;
    marks.forEach((mark, i) => {
      if (mark != null) { possible[i] += weight; got[i] += mark * weight; }
    });
  }
  if (Math.abs(got.reduce((a, b) => a + b, 0) - value) > 0.500000001) return {};
  const earned = rounded(got, value), available = rounded(possible, 100);
  return Object.fromEntries(keys.map((key, i) => [key, { got: earned[i], possible: available[i] }]));
}

export function scoreOf({ report, checkedAt, unread, traces }) {
  const project = report?.score?.project;
  const bySession = rows => new Map((rows ?? []).map(row => [row.sessionId, row]));
  const records = bySession(report?.sessions?.list), names = bySession(report?.intents?.sessions), needs = bySession(report?.needs?.sessions);
  const sessions = (report?.score?.sessions ?? []).map(session => {
    const id = session.sessionId, record = records.get(id);
    const details = (session.intentScores ?? []).map(goal => {
      const intent = names.get(id)?.intents?.find(item => item.id === goal.intentId);
      const request = record?.messages?.find(m => m.n === goal.from);
      return { id: goal.intentId, name: intent?.goal?.trim() || request?.text || `Goal at message ${goal.from}`,
        from: goal.from, to: goal.to, score: goal.score, reason: goal.reason,
        found: goal.found, cheap: goal.cheap, missing: goal.missing,
        needs: needs.get(id)?.intents?.find(i => i.intentId === goal.intentId)?.needs ?? [] };
    });
    return { sessionId: id, startedAt: record?.startedAt ?? null, title: record?.title || record?.messages?.[0]?.text || id.slice(0, 8),
      score: session.score, goals: details.map(g => g.score).filter(Number.isFinite), details, trace: traces.get(id) ?? null };
  }).filter(s => s.details.length || s.score != null);
  const measured = sessions.flatMap(s => s.details).filter(g => g.score != null);
  const value = project?.score ?? null;
  const points = project?.scoredIntents === measured.length ? contributions(measured, value) : {};
  const sum = pick => measured.reduce((n, goal) => n + (pick(goal) ?? 0), 0);
  const files = measured.flatMap(g => g.needs).filter(n => n.kind === 'file');
  const unlinked = files.filter(n => n.state === 'no_path');
  return { value, label: project?.label ?? null, checkedAt, goals: project?.scoredIntents ?? 0,
    parts: {
      found: { value: project?.found ?? null, ...points.found, facts: { found: sum(g => g.found?.found), counted: sum(g => g.found?.counted),
        searched: files.filter(n => n.state === 'search').length, noLink: unlinked.length, namedAtStart: unlinked.filter(n => n.knownFrom?.kind === 'start').length } },
      cheap: { value: project?.cheap ?? null, ...points.cheap, facts: { readTokens: sum(g => g.cheap?.readTokens), neededTokens: sum(g => g.cheap?.neededTokens) } },
      missing: { value: project?.missing ?? null, ...points.missing, facts: { count: sum(g => g.missing?.count) } }
    }, sessions, recheck: { sessions: Number.isInteger(unread) ? unread : null } };
}

// Replay the measured parts from their counts. Linking a file can change only its no_path uses.
function replay(goals, linked) {
  let total = 0;
  for (const goal of goals) {
    const marks = exactMarks(goal);
    if (marks[0] != null) {
      const gained = goal.needs.filter(n => n.kind === 'file' && n.state === 'no_path' && linked.has(n.path)).length;
      marks[0] = (goal.found.found + gained) / goal.found.counted;
    }
    const measured = marks.filter(mark => mark != null);
    total += 100 * measured.reduce((a, b) => a + b, 0) / measured.length;
  }
  return total / goals.length;
}

export function scoreActions(score, problems, fixes) {
  const goals = score.sessions.flatMap(s => s.details.filter(g => g.score != null).map(g => ({ ...g, sessionId: s.sessionId })));
  const byId = new Map((fixes ?? []).map(f => [f.id, f]));
  const unique = new Map(problems.map(p => [p.id, p]));
  const candidates = [...unique.values()].map(problem => {
    const fix = byId.get(problem.fix.reportId);
    return { problem, paths: new Set(problem.type === 'hard-to-find' ? fix?.files : []) };
  });
  const result = [];
  let linked = new Set(), shown = score.value;
  const complete = goals.length === score.goals && shown != null && Math.round(replay(goals, linked)) === shown;
  while (candidates.length && result.length < 3) {
    const options = candidates.map((candidate, i) => {
      const { problem, paths } = candidate;
      const next = new Set([...linked, ...paths]);
      const uses = goals.flatMap(g => {
        const files = g.needs.filter(n => n.kind === 'file' && n.state === 'no_path' && paths.has(n.path) && !linked.has(n.path)).map(n => n.path);
        return files.length ? [{ session: g.sessionId, goal: g.id, name: g.name, files }] : [];
      });
      const value = complete && uses.length ? replay(goals, next) : shown;
      return { i, problem, next, uses, value, points: Math.round(value) - shown };
    });
    options.sort((a, b) => b.points - a.points || b.value - a.value || b.uses.length - a.uses.length ||
      (b.problem.type === 'contradicts') - (a.problem.type === 'contradicts') ||
      String(b.problem.newestAt ?? '').localeCompare(a.problem.newestAt ?? '') || a.problem.id.localeCompare(b.problem.id));
    const { i, problem, next, uses, value, points } = options[0];
    result.push({ id: problem.id, points: points > 0 ? points : null, uses });
    linked = next;
    shown = Math.round(value);
    candidates.splice(i, 1);
  }
  return result;
}
