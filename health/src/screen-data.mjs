// The data of the new project screen (viewer/src/screen/types.ts, ScreenData), from what buildScreen in screen.mjs
// already read: the saved report, the problems, the tests and the versions. It makes no model call and writes nothing.
// Code writes every sentence here: the titles of the problems, the verdict of an intent, the names of the fixes.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const cut = (text, max) => { const value = String(text ?? '').replace(/\s+/g, ' ').trim(); return value.length > max ? `${value.slice(0, max - 3).trimEnd()}...` : value; };
const newest = list => list.map(item => item?.startedAt).filter(Boolean).sort().at(-1) ?? null;
const firstSentence = text => String(text ?? '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0];
// Cut at a word, with no dots: "a long rule about" from "a long rule about many things".
const cutWords = (text, max) => { const value = String(text ?? '').replace(/\s+/g, ' ').trim(); if (value.length <= max) return value;
  const at = value.lastIndexOf(' ', max);
  // A cut never ends on a small word ("in the", "or") or on an open bracket.
  return tidy(value.slice(0, at > 0 ? at : max)); };
const tidy = text => text.replace(/\s*\([^)]*$/, '').replace(/(\s+(a|an|the|and|or|of|in|on|to|for|with|by|at|as|that|what|which))+$/i, '').replace(/[\s,;:]+$/, '');
// A title from a sentence: the first sentence with no backticks and no last stop. A long one is cut where a clause
// starts (", ", " until ", " because ", ...) if that leaves 15 to 80 characters, else at the last word before 70.
const CLAUSES = [', ', '; ', ' until ', ' because ', ' which ', ' without ', ' while ', ' so that ', ' instead of '];
export function shortTitle(text, max = 70) {
  const value = firstSentence(text).replace(/`/g, '').replace(/[.!?:]+$/, '').trim();
  if (value.length <= max) return value;
  let at = -1;
  for (const mark of CLAUSES) {
    for (let k = value.indexOf(mark); k >= 0 && k <= max + 10; k = value.indexOf(mark, k + 1)) if (k >= 15 && k > at) at = k;
  }
  return at > 0 ? tidy(value.slice(0, at)) : cutWords(value, max);
}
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
// The short name of a file: its name, with its folder for an index.md or when two files of the list have that name.
export function shortName(file, all = [file]) {
  const base = path.posix.basename(file);
  const twice = all.filter(other => path.posix.basename(other) === base).length > 1;
  if (base !== 'index.md' && !twice) return base;
  const folder = path.posix.basename(path.posix.dirname(file));
  return folder && folder !== '.' ? `${folder}/${base}` : base;
}
const names = files => { const short = files.map(file => shortName(file, files)); return short.length === 2 ? `${short[0]} and ${short[1]}` : short.join(', '); };

function titleOf(item) {
  const files = item.files ?? [];
  if (item.kind === 'rule') {
    // The title of the rule check answer (newer checks), else the reason of the newest session, else the rule.
    const given = item.evidence?.find(entry => entry.title)?.title;
    if (given) return shortTitle(given);
    const why = item.evidence?.[0]?.why;
    return why ? shortTitle(why) : `Agents broke the rule: ${shortTitle(item.ruleText, 50)}`;
  }
  if (item.kind === 'stale') return `Links still point to ${shortName(item.from)}`;
  if (item.fixKind === 'searched') {
    if (files.length <= 2) return `Agents searched for ${names(files)}`;
    const folder = folderOf(files);
    return folder ? `Agents searched for ${files.length} files of ${folder}` : `Agents searched for ${files.length} files`;
  }
  if (item.fixKind === 'no-route') return `No link leads to ${files[0] ? shortName(files[0], files) : 'a file'}${files.length > 1 ? ` and ${plural(files.length - 1, 'other file')}` : ''}`;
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
  if (item.kind === 'rule') return titleOf(item);
  if (item.kind === 'stale') return `Links to ${shortName(item.to)}`;
  if (item.fixKind === 'searched') return `Better links in ${item.target ? shortName(item.target) : 'the index'}`;
  if (item.fixKind === 'no-route') return `A link to ${item.files?.[0] ? shortName(item.files[0]) : 'the file'}`;
  if (item.fixKind === 'one-source') return `One value in ${item.target ? shortName(item.target) : 'one file'}`;
  if (item.fixKind === 'told') return `The rule in ${item.target ? shortName(item.target) : 'a file'}`;
  if (item.fixKind === 'root') return 'A start file';
  return 'The fix';
}

function fixOf(item) {
  const fix = item.fix;
  if (fix.how === 'diff') {
    const same = fix.edits?.length === 1 && fix.edits[0].kind === 'replace' && fix.edits[0].old === fix.edits[0].new;
    return { how: 'diff', file: fix.file, diff: fix.diff, same, prompt: fix.prompt };
  }
  if (fix.how === 'agent') return { how: 'agent', target: fix.target ?? null, files: fix.files ?? [], reportId: item.reportId, prompt: fix.prompt,
    text: String(fix.prompt ?? '').replace(/\bintents\b/g, 'goals').replace(/\bintent\b/g, 'goal') };
  if (fix.how === 'rerun') return { how: 'rerun', questionId: fix.questionId, text: fix.text, prompt: fix.prompt };
  return { how: 'prompt', text: fix.text, prompt: fix.prompt };
}

// The evidence of a problem. A report problem has no words of a person: each session says which files it needed.
const evidenceOf = item => (item.evidence ?? []).map(entry => ({ ...(entry.sessionId && { sessionId: entry.sessionId }),
  ...(entry.startedAt !== undefined && { startedAt: entry.startedAt ?? null }),
  ...(item.kind === 'report' ? { text: `Needed ${names(entry.paths ?? [])}` } : entry.quotes && { quotes: entry.quotes }),
  ...(entry.why && { why: entry.why }), ...(entry.text && { text: entry.text }) }));

function whatOf(item) {
  if (item.kind !== 'report' || !Number.isInteger(item.needed) || !item.needed) return item.sentence;
  const files = item.files ?? [];
  const sessions = plural(item.needed, 'session');
  if (item.fixKind === 'no-route') return `Agents needed ${names(files.slice(0, 2))}${files.length > 2 ? ` and ${plural(files.length - 2, 'other file')}` : ''} in ${sessions}. No file links to ${files.length === 1 ? 'it' : 'them'}.`;
  if (item.fixKind === 'searched') {
    const where = item.target ? shortName(item.target) : 'the index';
    return files.length === 1
      ? `Agents needed ${shortName(files[0])} in ${sessions} and searched for it. The link in ${where} does not say what the file holds.`
      : `Agents needed these files in ${sessions} and searched for them. The links in ${where} do not say what the files hold.`;
  }
  return item.sentence;
}

// A rule problem names a file that holds many rules, so it joins no intent by its file. A report or stale problem
// joins an intent when a home of the intent is one of the files that agents needed (not the file the fix changes).
function neededOf(item) {
  if (item.kind === 'rule') return [];
  return (item.files ?? []).filter(file => file !== item.target);
}

function problemOf(item, intents) {
  const needed = new Set(neededOf(item));
  return {
    id: item.id, type: typeOf(item), title: titleOf(item), what: whatOf(item), where: whereOf(item), files: markedOf(item),
    rule: item.kind === 'rule' ? item.ruleText : null, newestAt: newest(item.evidence ?? []), evidence: evidenceOf(item),
    intents: intents.filter(intent => intent.homes.some(home => needed.has(home.path))).map(intent => intent.id),
    fix: fixOf(item), fixName: fixNameOf(item), needed: [...needed]
  };
}

// An intent that the user had to explain and that has no home is a missing piece of the handbook (or of the project).
// place: 'handbook' when the project has a handbook of gcontext, else 'project': the word of every sentence here.
function missingOf(intent, root, place) {
  const told = intent.moments.filter(moment => moment.kind === 'explained');
  if (!told.length || intent.homes.length) return null;
  return {
    id: `intent:${intent.id}`, type: 'missing', title: cut(`"${intent.name}" is not written in the ${place}`, 90),
    what: `You explained it in ${plural(new Set(told.map(moment => moment.sessionId)).size, 'session')}, and no file holds it.`,
    where: 'No file', files: [], rule: null, newestAt: told.map(moment => moment.at).filter(Boolean).sort().at(-1) ?? null,
    evidence: told.map(moment => ({ sessionId: moment.sessionId, startedAt: moment.at, quotes: moment.quote ? [moment.quote] : [] })),
    intents: [intent.id],
    fix: { how: 'prompt', text: `Write it in the file of the ${place} where an agent looks for it.`,
      prompt: `In ${root}, write down this understanding in the file of the ${place} where an agent looks for it: ${intent.name}: ${intent.meaning}` },
    fixName: `Write "${cut(intent.name, 40)}"`
  };
}

// ---------- intents ----------

// map: the files now. The steps, tokens and missing of a home come from it, not from the time of the analysis. A file
// of the project that the map does not hold has no route from the start; a file that is gone is missing.
function intentsOf(recurring, map, root) {
  const files = map ? new Map(map.files.map(file => [file.path, file])) : null;
  const homeOf = home => {
    if (!files) return { path: home.path, steps: home.steps ?? null, tokens: home.tokens ?? null, ...(home.missing && { missing: true }) };
    const file = files.get(home.path);
    if (file) return { path: home.path, steps: file.steps ?? null, tokens: file.tokens ?? null };
    const abs = path.resolve(root, home.path);
    if (abs.startsWith(path.resolve(root) + path.sep) && existsSync(abs)) {
      try { return { path: home.path, steps: null, tokens: Math.round(readFileSync(abs, 'utf8').length / 4) }; } catch { /* not readable */ }
    }
    return { path: home.path, steps: null, tokens: null, missing: true };
  };
  return (recurring?.list ?? []).map(item => ({
    id: item.id, name: item.name, meaning: item.meaning, group: item.group === 'know-how' ? 'know-how' : 'knowledge',
    status: ['new', 'same', 'changed'].includes(item.status) ? item.status : 'same',
    sessions: (item.sessions ?? []).length,
    moments: (item.moments ?? []).map(moment => moment.kind === 'read'
      ? { kind: 'read', sessionId: null, at: moment.at ?? null, path: moment.path, sessions: moment.sessions }
      : { kind: moment.kind, sessionId: moment.sessionId, at: moment.at ?? null, message: moment.message, quote: moment.quote }),
    homes: (item.homes ?? []).map(homeOf),
    sessionIds: item.sessions ?? [],
    verdict: '', verdictFile: null, problems: [], tests: []
  }));
}

// One sentence about the handbook, with the short name of the home, and the home it names.
function verdictOf(intent, open, place) {
  const homes = intent.homes.filter(home => !home.missing);
  if (!homes.length) return { text: `Not written in the ${place}.`, file: null };
  const problem = open.find(item => item.intents.includes(intent.id));
  // The home that the problem names, else the one closest to the start.
  const nearest = homes.slice().sort((a, b) => (a.steps ?? 99) - (b.steps ?? 99))[0];
  const home = (problem && homes.find(item => problem.needed?.includes(item.path))) ?? nearest;
  const name = shortName(home.path, homes.map(item => item.path));
  if (problem?.type === 'hard-to-find') {
    const text = problem.id.startsWith('report:no-route:') ? `${name} has it, but no link leads to it.` : `${name} has it, but agents had to search for it.`;
    return { text, file: home.path };
  }
  if (problem?.type === 'out-of-date') return { text: `${name} has it, but links still point to an old place.`, file: home.path };
  if (problem?.type === 'contradicts') return { text: `${name} has it, but another file gives a different value.`, file: home.path };
  if (problem?.type === 'missing') return { text: `${name} has it, but you still had to explain it.`, file: home.path };
  return { text: home.steps == null ? `${name} has it, but no link leads to it from the start.` : `${name} has it, ${plural(home.steps, 'link')} from the start.`, file: home.path };
}

// ---------- score ----------

function scoreOf({ report, checkedAt, unread }) {
  const project = report?.score?.project ?? null;
  const sessions = report?.score?.sessions ?? [];
  const intents = sessions.flatMap(session => session.intentScores ?? []);
  const sum = pick => intents.reduce((total, item) => total + (Number(pick(item)) || 0), 0);
  const needs = (report?.needs?.sessions ?? []).flatMap(session => (session.intents ?? []).flatMap(intent => intent.needs ?? []));
  const started = new Map((report?.sessions?.list ?? []).map(s => [s.sessionId, s.startedAt ?? null]));
  const value = item => (Number.isFinite(item) ? item : null);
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
    // The session files that the report does not hold yet: a check reads them with the model. null: not known.
    recheck: { sessions: Number.isInteger(unread) ? unread : null }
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

export function newScreen({ root, place = 'handbook', report, state, failing, shownFailing, rewritten = [], working, watching, measured, checkedAt, tests, versions, unread }) {
  const recurring = report?.recurring ?? null;
  const intents = intentsOf(recurring, measured.map?.now ?? null, root);
  const open = shownFailing.map(item => problemOf(item, intents));
  for (const intent of intents) {
    const missing = missingOf(intent, root, place);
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
    ({ text: intent.verdict, file: intent.verdictFile } = verdictOf(intent, open, place));
  }
  for (const item of open) delete item.needed;
  const openIds = new Set(open.map(item => item.id));
  // The rows of the three folds: a short title, where, and what is known. at: the day of the write or the dismiss.
  const byId = new Map(failing.map(item => [item.id, item]));
  const fixed = [
    ...watching.map(item => {
      const source = byId.get(item.id);
      const rule = /^Agents broke the rule "(.*)"$/s.exec(item.title ?? '')?.[1];
      return { id: item.id, title: source ? titleOf(source) : rule ? shortTitle(rule, 60) : item.title, where: source ? whereOf(source) : (item.files ?? []).join(', '),
        text: item.short ?? item.text ?? '', at: item.appliedAt ?? null };
    }),
    ...rewritten.map(item => ({ id: item.id, title: titleOf(item), where: whereOf(item), text: 'The rule changed after this session. Waiting for the next one.', at: null }))
  ];
  const works = working.filter(item => !openIds.has(item.id)).map(item => ({ id: item.id, title: shortTitle(item.ruleText ?? item.title, 60), where: item.where ?? '',
    text: Number.isInteger(item.obeyed) ? `Obeyed in ${plural(item.obeyed, 'session')}` : item.sentence ?? '', at: null }));
  const dismissedRow = item => ({ id: item.id, title: item.title, where: item.where, text: '', at: state.dismissed[item.id] ?? null });
  const map = measured.map?.now ?? null;
  return {
    project: typeof recurring?.project === 'string' && recurring.project ? recurring.project : null,
    intents: { status: STATUSES.has(recurring?.status) ? recurring.status : 'not-analysed',
      list: intents.map(({ sessionIds, ...intent }) => intent) },
    problems: {
      open,
      fixed, works,
      dismissed: [
        ...failing.filter(item => state.dismissed[item.id]).map(item => dismissedRow({ id: item.id, title: titleOf(item), where: whereOf(item) })),
        ...intents.map(intent => missingOf(intent, root, place)).filter(item => item && state.dismissed[item.id]).map(dismissedRow)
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
    score: scoreOf({ report, checkedAt, unread }),
    sessions: sessionsOf(report, intents)
  };
}
