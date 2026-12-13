// The problems of the Problems view, and the score on top of it. Pure code: the saved answers of the rule check
// (rule-check.mjs) and of the told check (told-check.mjs), the files with rules, and the state of the screen come in;
// the list and the score go out. No model call, no file read, no write.
//
// A need is one moment where the agent had a rule or needed a fact (decision 1 of the plan, option a):
//   - a rule line judged in a session, obeyed or broken: one need per session and line,
//   - a told problem: one need for each time the user had to tell a fact.
// A problem takes away what it cost: "you stepped in" (a told problem) costs a full need, "it did the wrong thing"
// (a broken rule, decision 4 option c) costs 3/4 of a need. "Not a problem" takes the problem out of the loss and out
// of the count. value = round(100 - the points lost), each need worth 100 / needs points.
// The score covers the newest `limit` sessions with a saved answer of either check: the window of Check again.
//
// The status of a row: open; waiting (its fix is applied, and no later checked session met it yet); held (a later
// checked session met the fixed line, and the problem did not happen again: decision 3, option a); dismissed ("Not a
// problem"). A waiting row still costs its points: they come back only when it holds. A row whose problem happened again
// after its fix is open again, with the new time in its occurrences (cameBack).
//   - A rule fix is met when the rule check of a later session judged the fixed line: obeyed holds, broken comes back.
//   - A told fix is met when a later checked session had the fixed file in its start load or read it (met, from
//     screen.mjs). It comes back when a later told problem cites the fixed line or tells the same fact.
import { shortTitle } from './screen-data.mjs';
import { SAME_FACT, overlap } from './told-check.mjs';

export const PROBLEMS_METHOD = 'problems-v1';
export const WEIGHTS = { steppedIn: 1, wrong: 0.75, long: 0.25 };
export const KIND_ORDER = ['ignored', 'out-of-date', 'you-explained', 'not-found'];
const COST_WEIGHT = { 'stepped-in': WEIGHTS.steppedIn, wrong: WEIGHTS.wrong, long: WEIGHTS.long };
const COST_KEY = { 'stepped-in': 'steppedIn', wrong: 'wrong', long: 'long' };

const round1 = n => Math.round(n * 10) / 10;
const number = n => (Number.isInteger(n) ? String(n) : String(round1(n)));
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const bulletOf = text => String(text ?? '').match(/^\s*([-*]|\d+\.)\s+/)?.[0] ?? '';
const noDash = text => (text == null ? text : String(text).replace(/[\u2013\u2014]/g, '-'));
const trim = text => String(text ?? '').trim();
const later = (at, than) => !!at && !!than && String(at) > String(than);

// The line that a fix wrote, from a record of state.applied: a fix of this view keeps before and after; an older rule
// fix of the old Problems view (kind rule) has them only in its diff ("-old" and "+new" after "@@ line N @@").
export function changeOf(record) {
  if (record?.file && typeof record.after === 'string') return { file: record.file, line: record.line ?? null, before: record.before ?? null, after: record.after };
  const diff = typeof record?.diff === 'string' ? record.diff : '';
  const head = diff.match(/^\+\+\+ (.+)$/m)?.[1];
  const line = Number(diff.match(/^@@ line (\d+) @@$/m)?.[1]);
  const removed = diff.split('\n').find(text => text.startsWith('-') && !text.startsWith('---'));
  const added = diff.split('\n').find(text => text.startsWith('+') && !text.startsWith('+++'));
  if (!head || !Number.isInteger(line) || removed === undefined || added === undefined) return null;
  return { file: head, line, before: removed.slice(1), after: added.slice(1) };
}

// The line of a rule now: the same line when it still holds the text, else the line that holds it, else the line that
// a fix wrote in its place (renamed), else null.
function lineNow(files, label, line, text, renamed) {
  const lines = files.find(item => item.label === label)?.lines;
  if (!lines) return null;
  if (!text) return lines[line - 1] !== undefined ? line : null;
  const find = wanted => {
    if (trim(lines[line - 1]) === wanted) return line;
    const at = lines.findIndex(item => trim(item) === wanted);
    return at < 0 ? null : at + 1;
  };
  const same = find(trim(text));
  if (same) return same;
  const after = renamed.get(`${label}\n${trim(text)}`);
  return after ? find(after) : null;
}

// The suggested change of a broken rule (ruleFix of screen.mjs, as data): say it sharper in place, or, for a rule of a
// file outside the project, add it to the start file of the project.
function ruleFix(item, files, startFile) {
  const sentence = noDash(String(item.sharper ?? item.text).replace(/\s+/g, ' ').trim());
  if (!item.file.startsWith('~')) {
    const now = files.find(file => file.label === item.file)?.lines[item.line - 1] ?? '';
    return { file: item.file, line: item.line, now, new: `${bulletOf(now)}${sentence}`, how: 'replace' };
  }
  return { file: startFile, line: null, now: null, new: `- ${sentence}`, how: 'append' };
}

// The suggested change of a told problem, by code: Out of date replaces the cited line; Ignored and Not found add the
// fact after it; You explained adds it at the end of the file whose candidate lines matched best, else of the start
// file (decision 5, option b). A line outside the project goes to the start file.
function toldFix(problem, startFile, exists) {
  const fact = noDash(String(problem.fact).replace(/\s+/g, ' ').trim());
  const line = problem.line;
  if (line && !line.path.startsWith('~') && !line.path.startsWith('/')) {
    return { file: line.path, line: line.line, now: line.text, new: `${bulletOf(line.text)}${fact}`, how: problem.kind === 'out-of-date' ? 'replace' : 'after' };
  }
  const best = problem.best && exists(problem.best) ? problem.best : startFile;
  return { file: best, line: null, now: null, new: `- ${fact}`, how: 'append' };
}

const day = at => (at ? String(at).slice(0, 10) : null);

// rewrites: the saved answers of "Ask the AI to rewrite it", by problem id (problem-fix.mjs). met: for a session, the
// files in front of the agent (its start load and its reads), for the told fixes that wait (screen.mjs metFiles).
export function problemsOf({ ruleAnswers = [], toldAnswers = [], files = [], state = { dismissed: {}, applied: [] }, startFile = 'CLAUDE.md',
  exists = () => true, limit = 10, rewrites = new Map(), met = new Map() }) {
  // The window: the newest sessions with an ok answer of either check.
  const started = new Map();
  for (const answer of [...ruleAnswers, ...toldAnswers]) if (answer?.ok && answer.sessionId) started.set(answer.sessionId, answer.startedAt ?? '');
  const window = new Set([...started].sort((a, b) => (a[1] < b[1] ? 1 : a[1] > b[1] ? -1 : 0)).slice(0, limit).map(([id]) => id));
  const inWindow = answer => answer?.ok && window.has(answer.sessionId);
  const dismissed = state.dismissed ?? {};
  const applied = new Map((state.applied ?? []).map(item => [item.id, item]));
  const proposed = new Map((state.proposed ?? []).map(item => [item.id, item]));
  // A rule line that a fix rewrote: the verdicts on its old text go to the new line, so the row and its count stay.
  const renamed = new Map();
  for (const record of state.applied ?? []) {
    const change = changeOf(record);
    if (change?.before && change.after) renamed.set(`${change.file}\n${trim(change.before)}`, trim(change.after));
  }
  const appliedRuleChanges = (state.applied ?? []).map(record => ({ record, change: changeOf(record) }))
    .filter(item => item.change && (item.record.check === 'rule' || item.record.kind === 'rule' || String(item.record.id).startsWith('rule:')));
  const stableRuleKey = (found, line) => {
    const saved = appliedRuleChanges.find(({ change }) => change.file === found.file
      && [change.before, change.after].some(text => text && trim(text) === trim(found.text)));
    return saved ? saved.record.id.slice('rule:'.length) : `${found.file}:${line}`;
  };

  // ---------- broken rules ----------
  const rules = new Map();
  let judged = 0;
  // Every verdict, including verdicts outside the score window, confirms or brings back an applied fix. The row and
  // score themselves still come from the window below.
  const verdicts = [];
  for (const answer of ruleAnswers.filter(answer => answer?.ok)) {
    for (const found of answer.rules ?? []) {
      const line = lineNow(files, found.file, found.line, found.text, renamed);
      if (!line) continue;
      const key = stableRuleKey(found, line);
      verdicts.push({ key, file: found.file, text: found.text, verdict: found.verdict, sessionId: answer.sessionId, startedAt: answer.startedAt ?? null });
      if (!inWindow(answer)) continue;
      judged += 1;
      if (found.verdict !== 'broken') continue;
      const item = rules.get(key) ?? { key, file: found.file, line, rule: found.rule, sharper: null, broken: [] };
      item.broken.push({ sessionId: answer.sessionId, startedAt: answer.startedAt ?? null, times: found.times || 1, evidence: found.evidence ?? [],
        why: found.why ?? '', title: typeof found.title === 'string' ? found.title.trim() : '' });
      if (found.sharper && !item.sharper) item.sharper = found.sharper;
      rules.set(key, item);
    }
  }

  const rows = [];
  for (const item of rules.values()) {
    item.broken.sort((a, b) => ((a.startedAt ?? '') < (b.startedAt ?? '') ? 1 : -1));
    const lineText = files.find(file => file.label === item.file)?.lines[item.line - 1] ?? '';
    item.text = lineText.trim().replace(/^([-*]|\d+\.)\s+/, '') || item.rule;
    const times = item.broken.reduce((sum, seen) => sum + seen.times, 0);
    const given = item.broken.find(seen => seen.title)?.title || shortTitle(`Broke the rule "${item.text}"`, 80);
    rows.push({ id: `rule:${item.key}`, kind: 'ignored', check: 'rule',
      title: `${shortTitle(given)}${times > 1 ? `, ${times} times` : ''}`, why: 'It did the wrong thing',
      need: { text: item.text, proof: item.broken.flatMap(seen => seen.evidence.filter(e => e?.quote).slice(0, 2)
        .map(e => ({ who: 'agent', quote: e.quote, session: seen.sessionId, message: e.step ?? null, at: seen.startedAt }))).slice(0, 6) },
      where: { state: 'seen', file: item.file, line: item.line, text: lineText, seen: 'start load', at: null },
      happened: item.broken.map(seen => ({ session: seen.sessionId, sessionTitle: null, at: seen.startedAt, message: null, what: seen.why || null, you: null })),
      ended: 'against', cost: 'wrong', occurrences: item.broken.length, tags: [], fix: ruleFix(item, files, startFile) });
  }

  // ---------- what the user had to tell ----------
  for (const answer of toldAnswers.filter(inWindow)) {
    for (const problem of answer.problems ?? []) {
      const first = problem.messages?.[0] ?? {};
      const line = problem.line;
      rows.push({ id: `told:${answer.sessionId.slice(0, 8)}:${problem.factId}`, kind: problem.kind, check: 'told',
        title: shortTitle(problem.fact), why: 'You had to tell it',
        need: { text: problem.fact, proof: (problem.messages ?? []).map(message => ({ who: 'you', quote: message.text, session: answer.sessionId, message: message.n, at: message.at })) },
        where: line ? { state: problem.kind === 'out-of-date' ? 'stale' : line.seen ? 'seen' : 'file', file: line.path, line: line.line, text: line.text, excerpt: line.excerpt, seen: line.seen, at: first.at ?? null }
          : { state: 'nowhere', file: null, line: null, text: null, seen: null, at: first.at ?? null },
        happened: (problem.messages?.length ? problem.messages : [first]).map(message => ({ session: answer.sessionId, sessionTitle: answer.opening || null,
          at: message.at ?? null, message: message.n ?? null, what: message.agentBefore?.text ?? null, you: message.text ?? null })),
        ended: 'you-stepped-in', cost: 'stepped-in', occurrences: 1, tags: problem.flags?.length ? ['not-sure'] : [],
        fix: toldFix(problem, startFile, exists), sessionId: answer.sessionId, startedAt: answer.startedAt ?? null });
    }
  }

  // An applied fix outlives the problem row that led to it. Keep a small row when that original verdict has left the
  // score window, so the fix can still wait, hold, or come back instead of disappearing.
  for (const record of state.applied ?? []) {
    if (rows.some(row => row.id === record.id)) continue;
    const change = changeOf(record);
    const check = record.check ?? (String(record.id).startsWith('rule:') || record.kind === 'rule' ? 'rule' : String(record.id).startsWith('told:') ? 'told' : null);
    if (!change || !check) continue;
    const line = lineNow(files, change.file, change.line, change.after, new Map()) ?? change.line;
    const lineText = files.find(file => file.label === change.file)?.lines[line - 1] ?? change.after;
    const need = trim(change.after).replace(/^([-*]|\d+\.)\s+/, '');
    rows.push({ id: record.id, kind: check === 'rule' ? 'ignored' : 'you-explained', check,
      title: shortTitle(record.title || need, 80), why: check === 'rule' ? 'It did the wrong thing' : 'You had to tell it',
      need: { text: need, proof: [] }, where: { state: 'seen', file: change.file, line, text: lineText, seen: 'start load', at: null },
      happened: [], ended: check === 'rule' ? 'against' : 'you-stepped-in', cost: check === 'rule' ? 'wrong' : 'stepped-in',
      occurrences: 1, tags: [], fix: null, outsideWindow: true });
  }

  // ---------- fixes: applied, waiting, held, came back ----------
  const absorbed = new Set();
  for (const row of rows) {
    const record = applied.get(row.id);
    if (!record) continue;
    const change = changeOf(record);
    row.applied = { at: record.at ?? null, versionId: record.versionId ?? null, file: change?.file ?? record.files?.[0] ?? null,
      line: change?.line ?? null, before: change?.before ?? null, after: change?.after ?? null };
    let back = null, held = null;
    if (row.check === 'rule') {
      const keys = new Set([row.id.slice('rule:'.length), ...(change?.file && change.line ? [`${change.file}:${change.line}`] : [])]);
      const after = verdicts.filter(item => later(item.startedAt, record.at) && (keys.has(item.key)
        || (change?.file === item.file && trim(change.after) === trim(item.text))))
        .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
      back = after.find(item => item.verdict === 'broken') ?? null;
      held = back ? null : after.find(item => item.verdict === 'obeyed') ?? null;
    } else {
      const fact = row.need.text;
      for (const other of rows) {
        if (other === row || other.check !== 'told' || !later(other.startedAt, record.at)) continue;
        const cites = change && other.where.file === change.file && trim(other.where.text) === trim(change.after);
        if (!cites && overlap(other.need.text, fact) < SAME_FACT) continue;
        // The same need again: it joins this row as one more time, and is no row of its own.
        absorbed.add(other.id);
        row.occurrences += 1;
        row.happened.push(...other.happened);
        row.need.proof.push(...other.need.proof);
        if (!back || other.startedAt < back.startedAt) back = { sessionId: other.sessionId, startedAt: other.startedAt };
      }
      if (!back && change?.file) {
        const sessions = toldAnswers.filter(answer => answer?.ok && later(answer.startedAt, record.at) && met.get(answer.sessionId)?.has(change.file))
          .sort((a, b) => (a.startedAt < b.startedAt ? -1 : 1));
        if (sessions[0]) held = { sessionId: sessions[0].sessionId, startedAt: sessions[0].startedAt };
      }
    }
    row.fixState = back ? 'came-back' : held ? 'held' : 'waiting';
    if (back) row.cameBack = { session: back.sessionId, at: back.startedAt ?? null };
    if (held) row.held = { session: held.sessionId, at: held.startedAt ?? null };
  }
  const live = rows.filter(row => !absorbed.has(row.id));

  // ---------- the rewrite of the AI, and a proposal ----------
  for (const row of live) {
    const saved = rewrites.get(row.id);
    // A good rewrite replaces the new line. A bad one keeps the change before it and shows its error.
    if (saved && row.fix) {
      const used = saved.ok && saved.file === row.fix.file && typeof saved.new === 'string' && saved.new.trim();
      if (used) row.fix = { ...row.fix, new: saved.new, how: saved.how ?? row.fix.how };
      row.rewrite = { at: saved.at ?? null, ask: saved.ask ?? '', ok: !saved.error, used: !!used, error: saved.error ?? null };
    }
    const sent = proposed.get(row.id);
    if (sent) row.proposed = { at: sent.at ?? null, versionId: sent.versionId ?? null };
  }

  // ---------- the score ----------
  const counted = live.filter(row => !dismissed[row.id]);
  const toldNeeds = counted.filter(row => row.check === 'told' && !row.outsideWindow).reduce((sum, row) => sum + row.occurrences, 0);
  const dismissedRuleMoments = live.filter(row => row.check === 'rule' && dismissed[row.id]).reduce((sum, row) => sum + row.occurrences, 0);
  const outsideNeeds = counted.filter(row => row.outsideWindow).reduce((sum, row) => sum + row.occurrences, 0);
  const needs = judged - dismissedRuleMoments + toldNeeds + outsideNeeds;
  const perNeed = needs > 0 ? 100 / needs : null;
  const unitText = perNeed > 0 && round1(perNeed) === 0 ? 'less than 0.1' : number(round1(perNeed));
  const lost = { steppedIn: 0, wrong: 0, long: 0 };
  let pending = 0, returned = 0;
  for (const row of live) {
    const exact = perNeed == null ? 0 : perNeed * COST_WEIGHT[row.cost] * row.occurrences;
    row.points = round1(exact);
    row.status = dismissed[row.id] ? 'dismissed' : row.fixState === 'waiting' ? 'waiting' : row.fixState === 'held' ? 'held' : 'open';
    row.pending = row.status === 'waiting' ? row.points : null;
    delete row.fixState; delete row.sessionId; delete row.startedAt;
    if (row.status === 'dismissed') continue;
    if (row.status === 'held') { returned += exact; continue; }
    lost[COST_KEY[row.cost]] += exact;
    if (row.status === 'waiting') pending += exact;
  }
  const lostAll = lost.steppedIn + lost.wrong + lost.long;
  const sessions = window.size;
  const checkedAt = [...ruleAnswers, ...toldAnswers].filter(inWindow).map(answer => answer.at).filter(Boolean).sort().at(-1) ?? null;
  const shown = live.filter(row => row.status !== 'dismissed');
  const score = {
    method: PROBLEMS_METHOD,
    value: perNeed == null ? null : Math.max(0, Math.round(100 - lostAll)),
    needs, perNeed: perNeed == null ? null : round1(perNeed),
    lost: { steppedIn: round1(lost.steppedIn), wrong: round1(lost.wrong), long: round1(lost.long) },
    // times: the occurrences behind each kind of loss, for the weights written out on the page.
    times: Object.fromEntries(['stepped-in', 'wrong', 'long'].map(cost => [COST_KEY[cost],
      shown.filter(row => row.status !== 'held' && row.cost === cost).reduce((sum, row) => sum + row.occurrences, 0)])),
    pending: round1(pending), waiting: shown.filter(row => row.status === 'waiting').length,
    returned: round1(returned), sessions, checkedAt, weights: { ...WEIGHTS },
    sentence: perNeed == null ? 'No checked session yet. Check again reads your sessions.'
      : outsideNeeds ? `Your score counts ${plural(needs, 'need')}: the newest ${plural(sessions, 'checked session')}, plus ${plural(outsideNeeds, 'applied fix', 'applied fixes')} from earlier sessions. Each need is worth ${unitText} points. A problem takes away what it cost you.`
        : `Your agent had a rule or needed a fact ${plural(needs, 'time')} in ${plural(sessions, 'session')}. Each time is worth ${unitText} points. A problem takes away what it cost you.`,
  };
  const order = (a, b) => b.points - a.points || (a.id < b.id ? -1 : 1);
  const list = shown.sort(order);
  const counts = Object.fromEntries(KIND_ORDER.map(kind => [kind, list.filter(row => row.status === 'open' && row.kind === kind).length]));
  return { list, dismissed: live.filter(row => row.status === 'dismissed').sort(order).map(row => ({ ...row, at: dismissed[row.id] ?? null, day: day(dismissed[row.id]) })), counts, score };
}
