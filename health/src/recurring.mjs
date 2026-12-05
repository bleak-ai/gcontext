// The recurring intents of a project: the pieces of project understanding that an agent had to learn again and again.
// One cached model call per run, after the goal grouping (groups.mjs), only with --intents. Code makes the moments:
//   explained: a correction of step 4 with cause missing-context (the user told the agent what it did not know)
//   asked:     a goal of step 4 that starts with "Know" (the user asked to know something)
//   read:      a project file that 3 or more sessions read, also the sessions that an agent started (sessions.agents)
// The model groups the moments into intents. Code checks the answer, gives the ids (r1, r2, ...), and keeps them from
// run to run in <cacheDir>/recurring/state.json. A run with the same moments as the saved state makes no call, also when
// files changed.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { INPUT_LIMIT, jsonOf, runClaude } from './intents.mjs';
import { explorationEvents } from './sessions.mjs';

export const PROMPT_VERSION = 'recurring-intents-v1';
const PROMPT_FILE = new URL(`./prompts/${PROMPT_VERSION}.md`, import.meta.url);
const MIN_READ_SESSIONS = 3;
const MAX_READ_FILES = 30;
const QUOTE_CUT = 240;
const MAX_NAME_WORDS = 8;
const MAX_MEANING_WORDS = 20;
const GROUPS = new Set(['knowledge', 'know-how']);

const sha256 = text => createHash('sha256').update(text).digest('hex');
const squash = text => String(text ?? '').replace(/\s+/g, ' ').trim();
const cutText = text => { const value = squash(text); return value.length > QUOTE_CUT ? `${value.slice(0, QUOTE_CUT)}...` : value; };
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const day = at => (at ? String(at).slice(0, 10) : 'no date');

// ---------- the moments ----------

// The moments of the model, in a fixed order: explained and asked by time, then the read moments by sessions.
// A read moment keeps the ids of the sessions that read the file (sessionIds) and the newest start (at).
export function momentsOf(model) {
  const list = model.sessions?.list ?? [];
  const started = new Map(list.map(session => [session.sessionId, session.startedAt ?? null]));
  const messages = new Map(list.map(session => [session.sessionId, session.messages ?? []]));
  const told = [];
  for (const entry of model.intents?.sessions ?? []) {
    if (entry.status !== 'ok') continue;
    const at = started.get(entry.sessionId) ?? null;
    for (const intent of entry.intents ?? []) {
      if (/^know\b/i.test(squash(intent.goal))) {
        const text = messages.get(entry.sessionId)?.find(message => message.n === intent.from)?.text ?? '';
        told.push({ kind: 'asked', sessionId: entry.sessionId, at, message: intent.from, quote: cutText(text), text: cutText(intent.goal) });
      }
      for (const correction of intent.corrections ?? []) {
        if (correction.cause !== 'missing-context') continue;
        told.push({ kind: 'explained', sessionId: entry.sessionId, at, message: correction.message, quote: cutText(correction.quote), text: cutText(correction.text) });
      }
    }
  }
  told.sort((a, b) => cmp(a.at ?? '', b.at ?? '') || cmp(a.sessionId, b.sessionId) || a.message - b.message || cmp(a.kind, b.kind));

  // The files that load at the start are read in each session anyway: they are no moment.
  const start = new Set((model.startLoad ?? []).filter(item => item.scope === 'project').map(item => item.path));
  for (const session of list) for (const item of session.startLoad ?? []) start.add(item.path);
  const onMap = new Set((model.map?.files ?? []).map(file => file.path));
  const readers = new Map();
  const note = (file, sessionId, at) => {
    if (!onMap.has(file) || start.has(file)) return;
    const item = readers.get(file) ?? { ids: new Set(), at: null };
    item.ids.add(sessionId);
    if (at && (!item.at || at > item.at)) item.at = at;
    readers.set(file, item);
  };
  for (const session of list) for (const event of explorationEvents(session)) if (event.kind === 'read') note(event.path, session.sessionId, session.startedAt ?? null);
  for (const agent of model.sessions?.agents ?? []) for (const file of agent.reads ?? []) note(file, agent.sessionId, agent.startedAt ?? null);
  const reads = [...readers].filter(([, item]) => item.ids.size >= MIN_READ_SESSIONS)
    .sort(([a, x], [b, y]) => y.ids.size - x.ids.size || cmp(a, b)).slice(0, MAX_READ_FILES)
    .map(([file, item]) => ({ kind: 'read', sessionId: null, at: item.at, path: file, sessionIds: [...item.ids].sort() }));
  return [...told, ...reads];
}

const momentLine = (moment, n) => moment.kind === 'read'
  ? `${n}. read: ${moment.path} (${moment.sessionIds.length} sessions)`
  : `${n}. [${day(moment.at)}] ${moment.kind}: "${moment.quote}" (${moment.kind === 'asked' ? 'goal' : 'meaning'}: ${moment.text})`;

// The files that can hold an understanding: the context files and the other Markdown files of the map, with how many
// links lead to them from the start.
function filesOf(model) {
  return (model.map?.files ?? []).filter(file => !file.ignored && !file.path.startsWith('~') && (file.context || /\.mdx?$/i.test(file.path)))
    .map(file => ({ path: file.path, steps: file.steps ?? null })).sort((a, b) => cmp(a.path, b.path));
}
const fileLine = file => `${file.path} (${file.steps == null ? 'no link' : file.steps === 1 ? '1 link' : `${file.steps} links`})`;

function modelInput(previous, fileLines, momentLines) {
  const body = [
    `Intents of the last run: ${previous.length}`,
    ...previous.map(item => `${item.id}. ${item.name}: ${item.meaning}`),
    `Files: ${fileLines.length}`, ...fileLines,
    `Moments: ${momentLines.length}`, ...momentLines
  ];
  // A run level call has no session. The id is a short hash of the lines, so the fake binary can find its answer.
  const runId = `run-${sha256(body.join('\n')).slice(0, 12)}`;
  return `${[`context-health recurring-intents ${PROMPT_VERSION} session ${runId}`, ...body].join('\n')}\n`;
}

// ---------- the check of the answer ----------

// No dash between words, and at most `max` words. Returns the clean text and whether it changed.
function tidy(text, max) {
  let value = squash(text).replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/\s+-\s+/g, ', ');
  const dashed = value !== squash(text);
  const words = value.split(' ');
  const long = words.length > max;
  if (long) value = words.slice(0, max).join(' ').replace(/[,:;]$/, '');
  return { value, changed: dashed || long };
}

// Throws on a bad answer (then the call is tried again). Returns { project, intents, notes }.
function checkAnswer(answer, n, fileSet) {
  if (!answer || !Array.isArray(answer.intents)) throw new Error('no intents list');
  const seen = new Set();
  const notes = [];
  const intents = answer.intents.map((item, k) => {
    if (!item || typeof item !== 'object') throw new Error(`intent ${k + 1} is not an object`);
    const name = tidy(item.name, MAX_NAME_WORDS);
    if (!name.value) throw new Error(`intent ${k + 1} has no name`);
    if (name.changed) notes.push(`Cut the name of intent ${k + 1} to "${name.value}"`);
    const meaning = tidy(item.meaning, MAX_MEANING_WORDS);
    if (meaning.changed) notes.push(`Cut the meaning of "${name.value}"`);
    if (!Array.isArray(item.moments) || !item.moments.length) throw new Error(`intent ${k + 1} has no moments`);
    for (const moment of item.moments) {
      if (!Number.isInteger(moment) || moment < 1 || moment > n) throw new Error(`unknown moment ${JSON.stringify(moment)}`);
      if (seen.has(moment)) throw new Error(`moment ${moment} is in two intents`);
      seen.add(moment);
    }
    let group = item.group;
    if (!GROUPS.has(group)) { notes.push(`Changed the group of "${name.value}" to knowledge`); group = 'knowledge'; }
    const homes = [];
    for (const home of Array.isArray(item.home) ? item.home : []) {
      if (typeof home !== 'string' || !fileSet.has(home)) { notes.push(`Dropped the home ${JSON.stringify(home)} of "${name.value}": not a file of the list`); continue; }
      if (!homes.includes(home) && homes.length < 2) homes.push(home);
    }
    const own = new Set(item.moments);
    const change = (Array.isArray(item.change) ? item.change : []).filter(moment => own.has(moment));
    const id = typeof item.id === 'string' && /^r\d+$/.test(item.id) ? item.id : 'new';
    return { id, name: name.value, meaning: meaning.value, group, moments: item.moments.map(m => m - 1), change: change.map(m => m - 1), homes };
  });
  let project = typeof answer.project === 'string' ? tidy(answer.project, MAX_MEANING_WORDS).value : null;
  if (!project) project = null;
  return { project, intents, notes };
}

// ---------- ids and status ----------

const sessionsOfMoments = moments => [...new Set(moments.flatMap(moment => moment.kind === 'read' ? moment.sessionIds : [moment.sessionId]))].sort();

// The ids: an old id keeps its intent, a second use of it or an unknown id is new. An old intent that the answer
// does not name is gone: it stays only in the history of the state file.
function settle({ checked, moments, previous, next, at }) {
  const notes = [...checked.notes];
  const old = new Map(previous.map(item => [item.id, item]));
  const used = new Set();
  const history = [];
  const list = [];
  for (const item of checked.intents) {
    const own = item.moments.map(index => moments[index]);
    const sessions = sessionsOfMoments(own);
    if (sessions.length < 2) { notes.push(`Dropped "${item.name}": its moments come from one session`); continue; }
    let id = item.id;
    let status = 'new';
    if (id !== 'new' && old.has(id) && !used.has(id)) {
      status = old.get(id).meaning === item.meaning ? 'same' : 'changed';
    } else {
      if (id !== 'new') notes.push(old.has(id) ? `The id ${id} was used twice: "${item.name}" is new` : `The id ${id} is unknown: "${item.name}" is new`);
      id = `r${next}`;
      next += 1;
    }
    used.add(id);
    if (status !== 'same') history.push({ at, id, status, name: item.name, meaning: item.meaning });
    list.push({ id, name: item.name, meaning: item.meaning, group: item.group, status, moments: own,
      change: item.change.map(index => moments[index]), homes: item.homes });
  }
  for (const item of previous) if (!used.has(item.id)) history.push({ at, id: item.id, status: 'gone', name: item.name, meaning: item.meaning });
  return { list, next, history, notes };
}

// ---------- the output ----------

// The home files of an intent, with their steps and tokens from the map. A file that is not on the map is missing.
export function homeOf(intent, map) {
  return (intent.homes ?? []).map(home => {
    const file = (map?.files ?? []).find(item => item.path === home);
    return file ? { path: home, steps: file.steps ?? null, tokens: file.tokens ?? null } : { path: home, steps: null, tokens: null, missing: true };
  });
}

function outputOf(item, map) {
  const moments = [...item.moments].sort((a, b) => cmp(a.at ?? '', b.at ?? ''));
  return {
    id: item.id, name: item.name, meaning: item.meaning, group: item.group, status: item.status,
    sessions: sessionsOfMoments(item.moments),
    changedAt: [...new Set(item.change.map(moment => moment.at).filter(Boolean))].sort(),
    moments: moments.map(moment => moment.kind === 'read'
      ? { kind: 'read', sessionId: null, at: moment.at, path: moment.path, sessions: moment.sessionIds.length }
      : { kind: moment.kind, sessionId: moment.sessionId, at: moment.at, message: moment.message, quote: moment.quote, text: moment.text }),
    homes: homeOf(item, map)
  };
}

// The homes again on another map (the map with no ignored file of the command).
export function rehome(recurring, map) {
  if (!recurring) return recurring;
  return { ...recurring, list: recurring.list.map(item => ({ ...item, homes: homeOf({ homes: item.homes.map(home => home.path) }, map) })) };
}

// ---------- main ----------

const readState = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
function readCache(file) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'));
    return typeof data.result === 'string' ? data : null;
  } catch { return null; }
}

// options: { allowCalls, model, cacheDir, readOnly, inspect, intentsPending, call }
export async function findRecurring({ model, options }) {
  const { allowCalls = false, call = runClaude, model: modelName = 'sonnet', cacheDir, inspect, intentsPending, readOnly = false } = options;
  const prompt = readFileSync(PROMPT_FILE, 'utf8');
  if (inspect && intentsPending) inspect({ label: 'Recurring intents', systemPrompt: prompt, input: null,
    note: 'The input uses the corrections and goals returned by session analysis, and the files that 3 or more sessions read. It runs only when the moments changed since the last run.' });
  const moments = momentsOf(model);
  const done = (status, reason, costUsd, list = [], project = null, notes = []) => ({ promptVersion: PROMPT_VERSION, model: modelName, status, reason,
    costUsd, project, notes, moments: moments.length, list: list.map(item => outputOf(item, model.map)) });
  if (moments.length < 2) return done('not-needed', null, null);

  const folder = path.join(cacheDir, 'recurring');
  const stateFile = path.join(folder, 'state.json');
  const state = readState(stateFile) ?? {};
  const previous = Array.isArray(state.list) ? state.list : [];
  const files = filesOf(model);
  const fileLines = files.map(fileLine);
  const momentLines = moments.map((moment, k) => momentLine(moment, k + 1));
  // The key holds the moments only: a new or changed file alone makes no call. The homes are joined to the map of
  // each run by code (homeOf), so a home that is gone shows as missing.
  const momentsKey = sha256([prompt, modelName, ...momentLines].join('\n'));
  // The same moments as the last run: the saved list, no call.
  if (state.momentsKey === momentsKey) return done('ok', null, state.costUsd ?? null, previous, state.project ?? null, state.notes ?? []);

  const input = modelInput(previous, fileLines, momentLines);
  if (input.length > INPUT_LIMIT) return done('failed', `the model input is above ${INPUT_LIMIT} characters`, null);
  const key = sha256(`${prompt}\n${modelName}\n${input}`);
  const file = path.join(folder, `${key}.json`);
  const fileSet = new Set(files.map(item => item.path));
  const parse = text => checkAnswer(jsonOf(text), moments.length, fileSet);
  const request = { label: 'Recurring intents', model: modelName, systemPrompt: prompt, input, parse };

  let checked = null;
  let costUsd = null;
  const cached = readCache(file);
  if (cached) {
    try { checked = parse(cached.result); costUsd = cached.costUsd ?? null; } catch { /* a bad cache file counts as a miss */ }
  }
  if (!checked) {
    if (!allowCalls) {
      if (!intentsPending) inspect?.(request);
      console.log('recurring: not analysed. Run with --intents to find the recurring intents.');
      return done('not-analysed', 'not analysed: run with --intents', null);
    }
    console.log(`recurring: 1 model call (${modelName}) for ${moments.length} moments`);
    const result = await call(request);
    if (!result.ok) {
      console.log(`recurring: failed (${result.reason}).`);
      return done('failed', result.reason, null);
    }
    checked = result.value;
    costUsd = result.costUsd;
    if (!readOnly) {
      mkdirSync(folder, { recursive: true });
      writeFileSync(file, `${JSON.stringify({ promptVersion: PROMPT_VERSION, model: modelName, key, costUsd, result: result.text }, null, 2)}\n`);
    }
  }
  const at = new Date().toISOString();
  const settled = settle({ checked, moments, previous, next: Number.isInteger(state.next) ? state.next : 1, at });
  if (!readOnly) {
    mkdirSync(folder, { recursive: true });
    writeFileSync(stateFile, `${JSON.stringify({ momentsKey, next: settled.next, costUsd, project: checked.project, notes: settled.notes,
      list: settled.list, history: [...(Array.isArray(state.history) ? state.history : []), ...settled.history] }, null, 2)}\n`);
  }
  return done('ok', null, costUsd, settled.list, checked.project, settled.notes);
}
