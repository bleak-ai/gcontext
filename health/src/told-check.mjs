// The told check: what the user had to tell the agent, and where the notes of the project stood on it at that minute.
// For each session (the same newest sessions as the rule check):
//   (a) One call per 40 later messages of the user (prompt told-tells-v1): each message gets "tells" yes or no. A yes
//       comes with one sentence of the fact and 3 to 6 search words.
//   (b) Code merges the facts that say the same (word overlap of 0.75 or more). For each fact it searches the notes at
//       the minute of its first message (notes-at.mjs) and the start load lines, and labels each candidate line with
//       the id of the fact.
//   (c) One call, only when a fact exists (prompt told-notes-v1): for each fact "same", "different" or "nothing", with
//       the path, the line and a quote.
//   (d) Code rejects a cite that is not in the own list of that fact, or whose quote is not on that line at that minute.
//   (e) Code gives the kind: nothing is "you-explained", different is "out-of-date", same and seen before the message
//       (start load, or read before) is "ignored", same and not seen is "not-found".
// The answer of a session is saved in <data>/<key>/told-check/<session>.json. A call is made again only when its input
// changed (tellsKey, notesKey): a second run on the same sessions makes no call. A failed call saves ok: false, and
// the next run with calls tries again. Ported from the need finder prototype (explore-needs/src/run-mvp-v2.mjs).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { jsonOf, mapLimit, runClaude } from './intents.mjs';
import { notesReplay, quoteIn } from './notes-at.mjs';
import { seenBefore, sessionFacts } from './problem-facts.mjs';
import { addTokens, projectSessions, readSession } from './rule-check.mjs';

export const TELLS_VERSION = 'told-tells-v1';
export const NOTES_VERSION = 'told-notes-v1';
const MAX_BATCH = 40;
export const SAME_FACT = 0.75;
const NOTES_TOP = 8;
const START_TOP = 10;
const PARALLEL = 3;
export const KINDS = ['ignored', 'out-of-date', 'you-explained', 'not-found'];

const sha = text => createHash('sha256').update(text).digest('hex');
const cut = (text, n) => { const value = String(text ?? ''); return value.length > n ? `${value.slice(0, n)}...` : value; };
const quoted = text => `> ${String(text).replace(/\n/g, '\n> ')}`;
const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (all, name) => (name in values ? String(values[name]) : all));

// A prompt file with parts: each part starts with a line "=== <name> ===".
function parts(name) {
  const text = readFileSync(new URL(`./prompts/${name}`, import.meta.url), 'utf8');
  const out = {};
  let at = null;
  for (const line of text.split('\n')) {
    const head = line.match(/^=== (.+) ===$/);
    if (head) { at = head[1]; out[at] = []; continue; }
    if (at) out[at].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([key, lines]) => [key, lines.join('\n').replace(/\n+$/, '')]));
}
const TELLS_SYSTEM = readFileSync(new URL(`./prompts/${TELLS_VERSION}.md`, import.meta.url), 'utf8').trimEnd();
const NOTES_SYSTEM = readFileSync(new URL(`./prompts/${NOTES_VERSION}.md`, import.meta.url), 'utf8').trimEnd();
const TELLS = parts(`told-tells-input-v1.md`);
const NOTES = parts(`told-notes-input-v1.md`);

// ---------- (a) the tells call ----------

function tellsInputs(sessionId, facts) {
  const [opening, ...later] = facts.messages;
  const blocks = later.map(message => fill(TELLS.message, {
    id: `u${message.n}`, kind: TELLS[`kind ${message.kind}`] ?? message.kind, n: message.n, time: String(message.at ?? '').slice(0, 16).replace('T', ' '),
    reply: quoted(message.agentBefore ? cut(message.agentBefore.text, 1500) : TELLS['no reply']), text: quoted(message.text) }));
  const inputs = [];
  for (let i = 0; i < blocks.length; i += MAX_BATCH) {
    const batch = blocks.slice(i, i + MAX_BATCH);
    inputs.push(fill(TELLS.input, { version: TELLS_VERSION, session: sessionId, count: batch.length, opening: quoted(opening?.text ?? ''), messages: batch.join('\n\n') }));
  }
  return inputs;
}

const parseTells = text => {
  const value = jsonOf(text);
  if (!Array.isArray(value.messages)) throw new Error('no messages list');
  return value.messages;
};
const parseNotes = text => {
  const value = jsonOf(text);
  if (!Array.isArray(value.facts)) throw new Error('no facts list');
  return value.facts;
};

// ---------- (b) the facts and their candidate lines ----------

const STOP = new Set('the a an and or of to in on for is are be it this that with as at by from not no do does use uses used we they he she user wants want should must only'.split(' '));
const wordsOf = text => new Set(String(text).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(word => word.length > 2 && !STOP.has(word)));
export function overlap(x, y) {
  const a = wordsOf(x), b = wordsOf(y);
  if (!a.size || !b.size) return 0;
  let n = 0;
  for (const word of a) if (b.has(word)) n += 1;
  return n / Math.min(a.size, b.size);
}

// The yes answers as facts: the same fact said in two messages is one fact with both messages.
function mergeFacts(facts, tells) {
  const byId = new Map(tells.map(answer => [String(answer.id), answer]));
  const out = [];
  for (const message of facts.messages.slice(1)) {
    const answer = byId.get(`u${message.n}`);
    if (String(answer?.tells).toLowerCase() !== 'yes' || !answer.fact) continue;
    const terms = (Array.isArray(answer.terms) ? answer.terms : []).map(String);
    const same = out.find(fact => overlap(fact.fact, answer.fact) >= SAME_FACT);
    if (same) { same.messages.push(message); same.terms = [...new Set([...same.terms, ...terms])].slice(0, 8); continue; }
    out.push({ id: `f${out.length + 1}`, fact: String(answer.fact), terms: terms.slice(0, 6), messages: [message] });
  }
  return out;
}

function candidates(fact, facts, replay) {
  const first = fact.messages[0];
  const terms = fact.terms.map(term => term.trim()).filter(term => term.length >= 3);
  const low = terms.map(term => term.toLowerCase());
  const start = facts.start.map(line => ({ line, n: low.filter(term => line.text.toLowerCase().includes(term)).length }))
    .filter(item => item.n).sort((a, b) => b.n - a.n).slice(0, START_TOP).map(item => item.line);
  const hits = terms.length ? replay().grep(first.at, terms, { top: NOTES_TOP, context: 1 }) : [];
  const lines = [], listed = [];
  if (start.length) {
    lines.push(NOTES.start);
    for (const line of start) { listed.push({ path: line.source, line: line.line, text: line.text, start: true }); lines.push(`[${fact.id} | ${line.source}:${line.line}] ${cut(line.text, 400)}`); }
  }
  if (hits.length) {
    lines.push(NOTES.notes);
    for (const hit of hits) {
      lines.push('');
      for (const near of hit.around) {
        if (!near.text.trim()) continue;
        listed.push({ path: hit.path, line: near.line, text: near.text });
        lines.push(`[${fact.id} | ${hit.path}:${near.line}] ${cut(near.text, 300)}`);
      }
    }
  }
  if (!lines.length) lines.push(NOTES.none);
  const block = fill(NOTES.fact, { id: fact.id, fact: fact.fact, terms: fact.terms.join(', '),
    words: fact.messages.map(message => fill(NOTES.words, { n: message.n, text: cut(message.text.replace(/\s*\n\s*/g, ' / '), 700) })).join('\n'),
    lines: lines.join('\n') });
  // The file whose lines matched best: where a fix of "you explained" goes (decision 5 of the plan).
  return { block, listed, best: hits[0]?.path ?? null };
}

// ---------- (d) and (e) the kind, by code ----------

function kindOf(fact, answer, facts, replay) {
  const first = fact.messages[0];
  const flags = [];
  let value = ['same', 'different', 'nothing'].includes(answer?.notes) ? answer.notes : null;
  if (!value) { flags.push(`bad answer: ${answer?.notes ?? 'none'}`); value = 'nothing'; }
  let line = null;
  if (value !== 'nothing') {
    let file = String(answer.path ?? '').replace(/^\[?f\d+\s*\|\s*/, '').replace(/\]$/, '').trim();
    let number = answer.line;
    const both = file.match(/^(.*):(\d+)$/);
    if (both) { file = both[1]; number = number ?? Number(both[2]); }
    const own = fact.cand.listed.filter(item => item.path === file);
    const hit = own.find(item => item.line === Number(number) && quoteIn(answer.quote, item.text)) ?? own.find(item => quoteIn(answer.quote, item.text));
    if (!hit) flags.push(own.length ? 'the quote is not on the cited line' : `the cite is not in the list of ${fact.id}`);
    else {
      const checked = hit.start ? { ok: true, path: hit.path, line: hit.line, text: hit.text } : replay().line(first.at, file, hit.line, answer.quote);
      if (!checked.ok) flags.push(checked.why);
      else {
        if (checked.line !== Number(number)) flags.push(`line ${number} corrected to ${checked.line}`);
        line = { path: checked.path, line: checked.line, quote: String(answer.quote), text: checked.text, start: !!hit.start,
          seen: seenBefore(facts, first.at).get(checked.path) ?? null };
      }
    }
  }
  const kind = !line ? 'you-explained' : value === 'different' ? 'out-of-date' : line.seen ? 'ignored' : 'not-found';
  return { factId: fact.id, kind, fact: fact.fact, terms: fact.terms,
    messages: fact.messages.map(message => ({ n: message.n, kind: message.kind, at: message.at, text: cut(message.text, 600),
      agentBefore: message.agentBefore ? { text: cut(message.agentBefore.text, 600), at: message.agentBefore.at } : null })),
    notes: { value: answer?.notes ?? null, why: answer?.why ?? null }, line, best: fact.cand.best, flags };
}

// ---------- the run ----------

async function checkSession({ id, file, session, root, home, folder, calls, model, log, replay, outDir }) {
  const savedFile = path.join(folder, `${id}.json`);
  let saved = null;
  try { saved = JSON.parse(readFileSync(savedFile, 'utf8')); } catch { saved = null; }
  const facts = sessionFacts(file, { root, home });
  const base = { sessionId: id, startedAt: facts.startedAt ?? session.startedAt, opening: cut(facts.messages[0]?.text ?? '', 200), asked: Math.max(0, facts.messages.length - 1) };
  const inputs = tellsInputs(id, facts);
  const tellsKey = sha(`${TELLS_VERSION}\n${inputs.join('\n')}`);
  const waiting = () => saved ?? { ...base, ok: false, waiting: true, problems: [], facts: [] };
  let tokens = 0, called = false;
  const finish = answer => {
    const value = { ...base, ...answer, at: new Date().toISOString(), model, tokens };
    const changed = called || !saved || saved.ok !== value.ok || saved.tellsKey !== value.tellsKey || saved.notesKey !== value.notesKey;
    if (changed) { writeFileSync(savedFile, JSON.stringify(value, null, 2)); addTokens(outDir, 'told check', tokens); }
    return value;
  };
  if (!inputs.length) return saved?.ok && saved.tellsKey === tellsKey ? saved : finish({ ok: true, tellsKey, tells: [], notesKey: null, notes: null, facts: [], problems: [] });
  let tells;
  if (saved?.ok && saved.tellsKey === tellsKey) tells = saved.tells;
  else {
    if (!calls) return waiting();
    log(`told check: session ${id.slice(0, 8)}`);
    tells = [];
    for (const [k, input] of inputs.entries()) {
      called = true;
      const result = await runClaude({ model, systemPrompt: TELLS_SYSTEM, input, parse: parseTells, label: `Told check ${id.slice(0, 8)}${inputs.length > 1 ? ` (${k + 1})` : ''}` });
      tokens += result.tokens || 0;
      if (!result.ok) return finish({ ok: false, reason: result.reason, tellsKey: null, tells: null, notesKey: null, notes: null, facts: [], problems: [] });
      tells.push(...result.value);
    }
  }
  const found = mergeFacts(facts, tells);
  for (const fact of found) fact.cand = candidates(fact, facts, replay);
  const factRows = found.map(fact => ({ id: fact.id, fact: fact.fact, terms: fact.terms, messages: fact.messages.map(message => message.n), candidates: fact.cand.listed.length, best: fact.cand.best }));
  if (!found.length) return finish({ ok: true, tellsKey, tells, notesKey: null, notes: null, facts: [], problems: [] });
  const notesInput = fill(NOTES.input, { version: NOTES_VERSION, session: id, count: found.length, facts: found.map(fact => fact.cand.block).join('\n\n') });
  const notesKey = sha(`${NOTES_VERSION}\n${notesInput}`);
  let notes;
  if (saved?.ok && saved.notesKey === notesKey) notes = saved.notes;
  else {
    if (!calls) return waiting();
    called = true;
    const result = await runClaude({ model, systemPrompt: NOTES_SYSTEM, input: notesInput, parse: parseNotes, label: `Told check notes ${id.slice(0, 8)}` });
    tokens += result.tokens || 0;
    if (!result.ok) return finish({ ok: false, reason: result.reason, tellsKey, tells, notesKey: null, notes: null, facts: factRows, problems: [] });
    notes = result.value;
  }
  const byId = new Map(notes.map(answer => [String(answer.id), answer]));
  const problems = found.map(fact => kindOf(fact, byId.get(fact.id), facts, replay));
  return finish({ ok: true, tellsKey, tells, notesKey, notes, facts: factRows, problems });
}

// Check the newest `limit` sessions, as the rule check picks them. calls: false uses only saved answers.
export async function toldCheck({ root, home, outDir, limit = 10, calls = false, model = 'sonnet', only = null, hold = [], log = () => {} }) {
  const folder = path.join(outDir, 'told-check');
  mkdirSync(folder, { recursive: true });
  const picked = [], wanted = only ? new Set(only) : null, held = new Set(hold);
  for (const item of projectSessions(root, home, wanted ? 1000 : limit)) {
    if (picked.length >= limit) break;
    if (wanted && !wanted.has(item.id) || held.has(item.id)) continue;
    const session = readSession(item.file);
    if (session.headless || session.users < 2) continue;
    picked.push({ ...item, session: { startedAt: session.startedAt } });
  }
  // The replay of the notes is read once, and only when a fact needs it.
  let notes = null;
  const replay = () => (notes ??= notesReplay({ root, home }));
  const answers = await mapLimit(picked, PARALLEL, item => checkSession({ ...item, root, home, folder, calls, model, log, replay, outDir }));
  return { answers };
}

// The saved answers of every session that the told check read.
export function savedToldChecks(outDir) {
  const folder = path.join(outDir, 'told-check');
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter(name => name.endsWith('.json')).map(name => {
    try { return JSON.parse(readFileSync(path.join(folder, name), 'utf8')); } catch { return null; }
  }).filter(Boolean);
}
