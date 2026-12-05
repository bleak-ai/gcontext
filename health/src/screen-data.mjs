// The data of the new project screen (viewer/src/screen/types.ts, ScreenData), from what buildScreen in screen.mjs
// already read: the saved report, the problems, the tests and the versions. It makes no model call and writes nothing.
// Code writes every sentence here: the titles of the problems, the verdict of an intent, the names of the fixes.
import path from 'node:path';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cut = (text, max) => { const value = String(text ?? '').replace(/\s+/g, ' ').trim(); return value.length > max ? `${value.slice(0, max - 3).trimEnd()}...` : value; };
const newest = list => list.map(item => item?.startedAt).filter(Boolean).sort().at(-1) ?? null;
const firstSentence = text => String(text ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0];
const STATUSES = new Set(['ok', 'not-analysed', 'failed', 'not-needed']);

// ---------- problems ----------

const typeOf = item => item.kind === 'rule' ? 'not-followed' : item.kind === 'stale' ? 'out-of-date'
  : item.fixKind === 'one-source' ? 'contradicts' : item.fixKind === 'told' ? 'missing' : 'hard-to-find';

// The common folder of some files, as "architecture/", or null.
function folderOf(files) {
  const parts = files.map(file => path.posix.dirname(file).split('/'));
  const common = [];
  for (let k = 0; parts.every(list => list[k] !== undefined && list[k] === parts[0][k]) && parts[0][k] !== '.'; k++) common.push(parts[0][k]);
  return common.length ? `${common.at(-1)}/` : null;
}
const names = files => files.length === 2 ? `${files[0]} and ${files[1]}` : files[0];

function titleOf(item) {
  const files = item.files ?? [];
  if (item.kind === 'rule') {
    const why = firstSentence(item.evidence?.[0]?.why);
    return why ? cut(why, 90) : cut(`Agents broke the rule "${item.ruleText}"`, 90);
  }
  if (item.kind === 'stale') return `Links still point to ${item.from}`;
  if (item.fixKind === 'searched') {
    if (files.length <= 2) return `Agents searched for ${names(files)}`;
    const folder = folderOf(files);
    return folder ? `Agents searched for ${files.length} files of ${folder}` : `Agents searched for ${files.length} files`;
  }
  if (item.fixKind === 'no-route') return `No link leads to ${files[0] ?? 'a file'}${files.length > 1 ? ` and ${plural(files.length - 1, 'other file')}` : ''}`;
  return item.title;
}

function whereOf(item) {
  if (item.kind === 'rule') return `${item.files[0]}, line ${item.line}`;
  if (item.kind === 'stale') return (item.nameFiles?.length ? item.nameFiles : [item.from]).join(', ');
  if (item.target) return item.line ? `${item.target}, line ${item.line}` : item.target;
  return (item.files ?? []).join(', ');
}

function markedOf(item) {
  if (item.kind === 'rule') return [item.fix.file ?? item.files[0]];
  if (item.kind === 'stale') return item.nameFiles?.length ? item.nameFiles : [item.from];
  return item.target ? [item.target] : item.files ?? [];
}

function fixNameOf(item) {
  if (item.kind === 'rule') return `Clearer rule in ${item.fix.file}`;
  if (item.kind === 'stale') return `Links to ${item.to}`;
  if (item.fixKind === 'searched') return `Better links in ${item.target ?? 'the index'}`;
  if (item.fixKind === 'no-route') return `A link to ${item.files?.[0] ?? 'the file'}`;
  if (item.fixKind === 'one-source') return `One value in ${item.target ?? 'one file'}`;
  if (item.fixKind === 'told') return `The rule in ${item.target ?? 'a file'}`;
  if (item.fixKind === 'root') return 'A start file';
  return 'The fix';
}

function fixOf(item) {
  const fix = item.fix;
  if (fix.how === 'diff') {
    const same = fix.edits?.length === 1 && fix.edits[0].kind === 'replace' && fix.edits[0].old === fix.edits[0].new;
    return { how: 'diff', file: fix.file, diff: fix.diff, same, prompt: fix.prompt };
  }
  if (fix.how === 'agent') return { how: 'agent', target: fix.target ?? null, files: fix.files ?? [], reportId: item.reportId, prompt: fix.prompt };
  if (fix.how === 'rerun') return { how: 'rerun', questionId: fix.questionId, text: fix.text, prompt: fix.prompt };
  return { how: 'prompt', text: fix.text, prompt: fix.prompt };
}

const evidenceOf = item => (item.evidence ?? []).map(entry => ({ ...(entry.sessionId && { sessionId: entry.sessionId }),
  ...(entry.startedAt !== undefined && { startedAt: entry.startedAt ?? null }), ...(entry.quotes && { quotes: entry.quotes }),
  ...(entry.why && { why: entry.why }), ...(entry.text && { text: entry.text }) }));

function problemOf(item, intents) {
  const all = new Set([...(item.files ?? []), ...markedOf(item), item.target].filter(Boolean));
  return {
    id: item.id, type: typeOf(item), title: titleOf(item), what: item.sentence, where: whereOf(item), files: markedOf(item),
    rule: item.kind === 'rule' ? item.ruleText : null, newestAt: newest(item.evidence ?? []), evidence: evidenceOf(item),
    intents: intents.filter(intent => intent.homes.some(home => all.has(home.path))).map(intent => intent.id),
    fix: fixOf(item), fixName: fixNameOf(item)
  };
}

// An intent that the user had to explain and that has no home is a missing piece of the handbook.
function missingOf(intent, root) {
  const told = intent.moments.filter(moment => moment.kind === 'explained');
  if (!told.length || intent.homes.length) return null;
  return {
    id: `intent:${intent.id}`, type: 'missing', title: cut(`"${intent.name}" is not written in the handbook`, 90),
    what: `You explained it in ${plural(new Set(told.map(moment => moment.sessionId)).size, 'session')}, and no file holds it.`,
    where: 'No file', files: [], rule: null, newestAt: told.map(moment => moment.at).filter(Boolean).sort().at(-1) ?? null,
    evidence: told.map(moment => ({ sessionId: moment.sessionId, startedAt: moment.at, quotes: moment.quote ? [moment.quote] : [] })),
    intents: [intent.id],
    fix: { how: 'prompt', text: 'Write it in the file of the handbook where an agent looks for it.',
      prompt: `In ${root}, write down this understanding in the file of the handbook where an agent looks for it: ${intent.name}: ${intent.meaning}` },
    fixName: `Write "${cut(intent.name, 40)}"`
  };
}

// ---------- intents ----------

function intentsOf(recurring) {
  return (recurring?.list ?? []).map(item => ({
    id: item.id, name: item.name, meaning: item.meaning, group: item.group === 'know-how' ? 'know-how' : 'knowledge',
    status: ['new', 'same', 'changed'].includes(item.status) ? item.status : 'same',
    sessions: (item.sessions ?? []).length,
    moments: (item.moments ?? []).map(moment => moment.kind === 'read'
      ? { kind: 'read', sessionId: null, at: moment.at ?? null, path: moment.path, sessions: moment.sessions }
      : { kind: moment.kind, sessionId: moment.sessionId, at: moment.at ?? null, message: moment.message, quote: moment.quote }),
    homes: (item.homes ?? []).map(home => ({ path: home.path, steps: home.steps ?? null, tokens: home.tokens ?? null, ...(home.missing && { missing: true }) })),
    sessionIds: item.sessions ?? [],
    verdict: '', problems: [], tests: []
  }));
}

function verdictOf(intent, open) {
  const homes = intent.homes.filter(home => !home.missing);
  if (!homes.length) return 'Not written in the handbook.';
  const problem = open.find(item => item.intents.includes(intent.id) && homes.some(home => item.files.includes(home.path)))
    ?? open.find(item => item.intents.includes(intent.id));
  if (problem) return `${problem.files.find(file => homes.some(home => home.path === file)) ?? homes[0].path}: ${problem.title}${/[.!?]$/.test(problem.title) ? '' : '.'}`;
  const home = homes[0];
  return home.steps == null ? `${home.path} has it, but no link leads to it from the start.`
    : `${home.path} has it, ${plural(home.steps, 'link')} from the start.`;
}

// ---------- score ----------

function scoreOf({ report, summary, checkedAt }) {
  const project = report?.score?.project ?? null;
  const sessions = report?.score?.sessions ?? [];
  const intents = sessions.flatMap(session => session.intentScores ?? []);
  const sum = pick => intents.reduce((total, item) => total + (Number(pick(item)) || 0), 0);
  const needs = (report?.needs?.sessions ?? []).flatMap(session => (session.intents ?? []).flatMap(intent => intent.needs ?? []));
  const started = new Map((report?.sessions?.list ?? []).map(s => [s.sessionId, s.startedAt ?? null]));
  const value = item => (Number.isFinite(item) ? item : null);
  const pending = summary?.pending?.sessions;
  return {
    value: value(project?.score), checkedAt, goals: project?.scoredIntents ?? 0,
    parts: {
      found: { value: value(project?.found), facts: { found: sum(item => item.found?.found), counted: sum(item => item.found?.counted),
        searched: needs.filter(need => need.state === 'search').length, noLink: needs.filter(need => need.state === 'no_path').length } },
      cheap: { value: value(project?.cheap), facts: { readTokens: sum(item => item.cheap?.readTokens), neededTokens: sum(item => item.cheap?.neededTokens) } },
      missing: { value: value(project?.missing), facts: { count: sum(item => item.missing?.count) } }
    },
    sessions: sessions.filter(session => Number.isFinite(session.score)).map(session => ({ sessionId: session.sessionId,
      startedAt: started.get(session.sessionId) ?? null, score: session.score,
      goals: (session.intentScores ?? []).map(item => item.score).filter(Number.isFinite) })),
    // A check also reads the sessions that came after the last report, which no file counts yet.
    recheck: { sessions: Number.isInteger(pending) && pending > 0 ? pending : null }
  };
}

// ---------- sessions ----------

function sessionsOf(report, intents) {
  const of = id => intents.filter(intent => intent.sessionIds.includes(id)).map(intent => intent.id);
  const you = (report?.sessions?.list ?? []).map(session => {
    const first = session.messages?.find(message => message.kind === 'user') ?? session.messages?.[0];
    return { id: session.sessionId, at: session.startedAt ?? null, by: 'you', first: cut(first?.text, 240), messages: session.totals?.userMessages ?? 0, intents: of(session.sessionId) };
  });
  const agents = (report?.sessions?.agents ?? []).map(agent => ({ id: agent.sessionId, at: agent.startedAt ?? null, by: 'agent',
    first: cut(agent.first, 240), messages: agent.messages ?? 1, intents: of(agent.sessionId) }));
  const list = [...you, ...agents].sort((a, b) => ((b.at ?? '') < (a.at ?? '') ? -1 : (b.at ?? '') > (a.at ?? '') ? 1 : 0));
  return { list, you: you.length, agents: agents.length };
}

// ---------- all ----------

export function newScreen({ root, report, summary, state, failing, shownFailing, working, watching, measured, checkedAt, tests, versions }) {
  const recurring = report?.recurring ?? null;
  const intents = intentsOf(recurring);
  const open = shownFailing.map(item => problemOf(item, intents));
  for (const intent of intents) {
    const missing = missingOf(intent, root);
    if (missing && !state.dismissed[missing.id]) open.push(missing);
  }
  // A test tests an intent when the person picked it, or when its expected file is the home of one intent only.
  const homeOwners = new Map();
  for (const intent of intents) for (const home of intent.homes) homeOwners.set(home.path, [...(homeOwners.get(home.path) ?? []), intent.id]);
  const ownerOf = file => (homeOwners.get(file)?.length === 1 ? homeOwners.get(file)[0] : null);
  const testList = tests.list.map(test => ({ ...test, intentId: test.intentId ?? (test.expectedFile ? ownerOf(test.expectedFile) : null) }));
  for (const intent of intents) {
    intent.problems = open.filter(item => item.intents.includes(intent.id)).map(item => item.id);
    intent.tests = testList.filter(test => test.intentId === intent.id).map(test => test.id);
    intent.verdict = verdictOf(intent, open);
  }
  const openIds = new Set(open.map(item => item.id));
  const settled = item => ({ id: item.id, title: item.title, where: item.where ?? (item.files ?? []).join(', '), text: item.text ?? item.sentence ?? '' });
  const map = measured.map?.now ?? null;
  return {
    project: typeof recurring?.project === 'string' && recurring.project ? recurring.project : null,
    intents: { status: STATUSES.has(recurring?.status) ? recurring.status : 'not-analysed',
      list: intents.map(({ sessionIds, ...intent }) => intent) },
    problems: {
      open,
      fixed: watching.map(settled),
      works: working.filter(item => !openIds.has(item.id)).map(settled),
      dismissed: [
        ...failing.filter(item => state.dismissed[item.id]).map(item => ({ id: item.id, title: titleOf(item), where: whereOf(item), text: `Dismissed on ${String(state.dismissed[item.id]).slice(0, 10)}.` })),
        ...intents.map(intent => missingOf(intent, root)).filter(item => item && state.dismissed[item.id])
          .map(item => ({ id: item.id, title: item.title, where: item.where, text: `Dismissed on ${String(state.dismissed[item.id]).slice(0, 10)}.` }))
      ]
    },
    tests: {
      list: testList,
      suggestions: (measured.questions.suggestions ?? []).map(item => ({ key: item.key, question: item.question, expectedFile: item.expectedFile,
        intentId: ownerOf(item.expectedFile), sessionId: item.sessionId, intentRef: item.intentId, goal: item.goal ?? null, startedAt: item.startedAt ?? null, why: item.why })),
      problem: tests.problem ?? measured.questions.problem ?? null
    },
    versions,
    // The map of the files now, and the old fields (now, before, changes) that the old views read.
    map: measured.map ? { ...measured.map, entries: map.entries, files: map.files, links: map.links } : null,
    score: scoreOf({ report, summary, checkedAt }),
    sessions: sessionsOf(report, intents)
  };
}
