// The fix of one problem of the Problems view (problems.mjs): Apply, Undo, Send as a proposal, and "Ask the AI to
// rewrite it". Every action gets the row as the page shows it now (problemsNow of screen.mjs), and the line that the
// user typed: what the user typed is what is written.
//   apply    writes the line in the project, saves the files from before as a version when no version holds them,
//            then saves a new version with the fix (Versions), and records the fix in screen-state.json (applied).
//            It refuses when the line of Now is no longer in the file.
//   undo     writes the line back, only when the file still holds the line that the fix wrote.
//   propose  saves the change as a draft version (screen-versions.mjs createDraftVersion). No file of the project
//            changes. The draft waits in Versions (decision 2 of the plan, option a).
//   rewrite  one model call (problem-rewrite-v1.md): the AI writes the new line from the user's words. Code checks the
//            answer (same file, one line, the same place), and saves it in problem-fixes/<key>.json, so a reload keeps
//            it. A bad answer is saved with its error, and the change before stays.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { jsonOf, runClaude } from './intents.mjs';
import { addTokens } from './rule-check.mjs';

export const REWRITE_VERSION = 'problem-rewrite-v1';
const MAX_LINE = 2000;
const sha = text => createHash('sha256').update(String(text)).digest('hex');
// The key of a problem in file names and in the task head of the model call: its id holds ":" and "/".
export const fixKey = id => sha(id).slice(0, 16);
const fixesDir = outDir => path.join(outDir, 'problem-fixes');
const cut = (text, n) => { const value = String(text ?? '').replace(/\s+/g, ' ').trim(); return value.length > n ? `${value.slice(0, n - 3)}...` : value; };
const fill = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (all, name) => (name in values ? String(values[name]) : all));

// ---------- the line ----------

// The new line as the user typed it: one line, not empty.
export function checkedLine(text) {
  if (typeof text !== 'string' || !text.trim()) throw new Error('Write the new line first.');
  if (/[\r\n]/.test(text)) throw new Error('Write the new line as one line.');
  if (text.length > MAX_LINE) throw new Error(`The new line is too long: at most ${MAX_LINE} characters.`);
  return text;
}

// A file of the project, never outside it.
function projectPath(root, rel) {
  if (!rel || rel.startsWith('~') || path.isAbsolute(rel)) throw new Error(`${rel} is not a file of the project.`);
  const abs = path.resolve(root, rel);
  if (!abs.startsWith(path.resolve(root) + path.sep)) throw new Error(`${rel} is not a file of the project.`);
  return abs;
}

// The line of Now in the text: the line of the fix when it still holds Now, else the one line that holds it.
function lineOfNow(lines, fix, newLine) {
  if (fix.how === 'replace' && lines[fix.line - 1] === newLine) {
    throw new Error(`This fix is already applied in ${fix.file} at line ${fix.line}.`);
  }
  if (lines[fix.line - 1] === fix.now) return fix.line;
  const at = lines.map((line, k) => (line === fix.now ? k + 1 : 0)).filter(Boolean);
  if (at.length === 1) return at[0];
  throw new Error(`${fix.file} changed: line ${fix.line} no longer says what the page shows. Check again first.`);
}

// Apply and Send as a proposal check the same place in the current file.
function fixPosition(lines, fix, newLine) {
  const at = fix.how === 'append' ? null : lineOfNow(lines, fix, newLine);
  const existing = at === null ? lines.indexOf(newLine)
    : fix.how === 'after' && lines[at] === newLine ? at : -1;
  if (existing >= 0) throw new Error(`This instruction is already in ${fix.file} at line ${existing + 1}.`);
  return at;
}

// The text after the fix, the line where the new text is, and the line it replaced.
export function editedText(text, fix, neu) {
  const lines = text.split('\n');
  const at = fixPosition(lines, fix, neu);
  if (at === null) {
    if (lines.at(-1) === '') lines.pop();
    lines.push(neu, '');
    return { text: lines.join('\n'), line: lines.length - 1, before: null };
  }
  if (fix.how === 'replace') { lines[at - 1] = neu; return { text: lines.join('\n'), line: at, before: fix.now }; }
  lines.splice(at, 0, neu);
  return { text: lines.join('\n'), line: at + 1, before: null };
}

const readText = abs => (existsSync(abs) ? readFileSync(abs, 'utf8') : '');
const openRow = row => {
  if (!row) throw new Error('This problem is not in the list any more. Reload the page.');
  if (row.status !== 'open') throw new Error('This problem is not open any more. Reload the page.');
  if (!row.fix) throw new Error('This problem has no change to apply.');
  return row;
};

// ---------- apply and undo ----------

// store: { read(), write(state) } of screen-state.json (screen.mjs).
export async function applyProblem({ root, outDir, row, neu, store }) {
  openRow(row);
  const line = checkedLine(neu);
  const abs = projectPath(root, row.fix.file);
  const original = readText(abs);
  const edited = editedText(original, row.fix, line);
  const { createVersion, mapWorkingState, patchVersionMetadata } = await import('./ui/map-versions.mjs');
  const { uniqueName } = await import('./screen-questions.mjs');
  // The files from before the fix are a saved version (the parent), so the version of the fix holds only the fix.
  mkdirSync(outDir, { recursive: true });
  const before = mapWorkingState({ dir: outDir, root });
  const parentId = before.working && !before.working.filesChanged ? before.working.versionId
    : createVersion({ dir: outDir, root, name: uniqueName(before.saved.versions), ...(before.working?.versionId && { parentId: before.working.versionId }) }).createdVersionId;
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, edited.text);
  const fix = { id: row.id, name: row.title };
  const after = mapWorkingState({ dir: outDir, root });
  let versionId;
  if (after.working && !after.working.filesChanged) {
    // The files are now the same as a saved version (a draft with this fix): that version is the one in the project.
    const version = after.saved.versions.find(entry => entry.id === after.working.versionId);
    const fixes = [...(Array.isArray(version?.fixes) ? version.fixes : []).filter(entry => entry?.id !== row.id), fix];
    patchVersionMetadata({ dir: outDir, versionId: after.working.versionId, patch: { draft: false, fixes } });
    versionId = after.working.versionId;
  } else versionId = createVersion({ dir: outDir, root, name: uniqueName(after.saved.versions), parentId, metadata: { fixes: [fix] } }).createdVersionId;
  const record = { id: row.id, kind: 'problem', check: row.check, title: row.title, at: new Date().toISOString(), versionId, parentId,
    file: row.fix.file, files: [row.fix.file], line: edited.line, how: row.fix.how, before: edited.before, after: line };
  if (row.fix.how === 'append' && original.length && !original.endsWith('\n')) record.addedSeparator = true;
  const state = store.read();
  state.applied = [...(state.applied ?? []).filter(entry => entry.id !== row.id), record];
  state.proposed = (state.proposed ?? []).filter(entry => entry.id !== row.id);
  store.write(state);
  return { applied: record };
}

export function undoProblem({ root, id, store }) {
  const state = store.read();
  const record = (state.applied ?? []).find(entry => entry.id === id && entry.kind === 'problem');
  if (!record) throw new Error('This fix is not applied. Reload the page.');
  const abs = projectPath(root, record.file);
  const lines = readText(abs).split('\n');
  if (lines[record.line - 1] !== record.after) throw new Error('Changed again later. Undo the newer change first.');
  if (record.how === 'replace') lines[record.line - 1] = record.before;
  else {
    lines.splice(record.line - 1, 1);
    // Keep the separator if later text still needs its own line.
    if (record.addedSeparator === true && lines.length === record.line && lines.at(-1) === '') lines.pop();
  }
  writeFileSync(abs, lines.join('\n'));
  state.applied = state.applied.filter(entry => entry !== record);
  store.write(state);
  return { undone: id, file: record.file, line: record.line };
}

// ---------- send as a proposal ----------

export async function proposeProblem({ root, outDir, row, neu, store }) {
  openRow(row);
  const line = checkedLine(neu);
  const abs = projectPath(root, row.fix.file);
  const lines = readText(abs).split('\n');
  const at = fixPosition(lines, row.fix, line);
  const edits = at === null ? [{ kind: 'append', lines: [line] }]
    : [{ kind: 'replace', line: at, old: row.fix.now, new: row.fix.how === 'replace' ? line : `${row.fix.now}\n${line}` }];
  const { createDraftVersion } = await import('./screen-versions.mjs');
  const name = cut(`Fix: ${row.title}`, 80);
  const { versionId } = createDraftVersion({ dir: outDir, root, name, fixes: [{ id: row.id, name: row.title, fix: { how: 'diff', file: row.fix.file, edits } }] });
  const record = { id: row.id, at: new Date().toISOString(), versionId, file: row.fix.file, how: row.fix.how,
    line: at === null ? null : row.fix.how === 'replace' ? at : at + 1, now: row.fix.now, after: line };
  const state = store.read();
  state.proposed = [...(state.proposed ?? []).filter(entry => entry.id !== row.id), record];
  store.write(state);
  return { proposed: record, name };
}

// ---------- ask the AI to rewrite it ----------

function promptParts() {
  const text = readFileSync(new URL(`./prompts/${REWRITE_VERSION}.md`, import.meta.url), 'utf8');
  const out = {};
  let at = null;
  for (const line of text.split('\n')) {
    const head = line.match(/^=== (.+) ===$/);
    if (head) { at = head[1]; out[at] = []; continue; }
    if (at) out[at].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([key, lines]) => [key, lines.join('\n').trim()]));
}

// The saved rewrites, by problem id.
export function savedRewrites(outDir) {
  const folder = fixesDir(outDir);
  const out = new Map();
  if (!existsSync(folder)) return out;
  for (const name of readdirSync(folder).filter(item => item.endsWith('.json'))) {
    try { const value = JSON.parse(readFileSync(path.join(folder, name), 'utf8')); if (value?.id) out.set(value.id, value); } catch { /* a broken file is no rewrite */ }
  }
  return out;
}

// The checked change of an answer, or an error that the page shows.
function checkedAnswer(answer, fix) {
  if (!answer || typeof answer !== 'object') return { error: 'The AI gave no change. The change above stays.' };
  if (answer.file !== fix.file) return { error: `The AI picked another file (${cut(answer.file, 80) || 'none'}). The change above stays.` };
  if (typeof answer.new !== 'string' || !answer.new.trim()) return { error: 'The AI gave an empty line. The change above stays.' };
  if (/[\r\n]/.test(answer.new.trim())) return { error: 'The AI gave more than one line. The change above stays.' };
  const how = answer.how ?? fix.how;
  if (fix.how === 'append' ? how !== 'append' : !['replace', 'after'].includes(how)) return { error: 'The AI changed another place of the file. The change above stays.' };
  if (how !== 'append' && Number(answer.line) !== fix.line) return { error: 'The AI changed another line. The change above stays.' };
  return { change: { file: fix.file, line: how === 'append' ? null : fix.line, how, new: answer.new.trim().replace(/[\u2013\u2014]/g, '-') } };
}

export async function rewriteProblem({ outDir, row, ask, current, model = 'sonnet' }) {
  openRow(row);
  if (typeof ask !== 'string' || !ask.trim()) throw new Error('Say what you want first, in your own words.');
  const parts = promptParts();
  const proof = (row.need?.proof ?? []).slice(0, 6).map(item => `- ${item.who === 'you' ? 'The user' : 'The agent'}: "${cut(item.quote, 400)}"`).join('\n') || '- none';
  const where = row.where?.state === 'nowhere' || !row.where?.file ? 'Not written anywhere.'
    : `${row.where.file}, line ${row.where.line}: "${cut(row.where.text, 400)}"${row.where.state === 'stale' ? ' (the user said this is no longer true)' : ''}`;
  const key = fixKey(row.id);
  const input = fill(parts.input, { version: REWRITE_VERSION, key, title: row.title, need: cut(row.need?.text, 600), proof, where,
    file: row.fix.file, line: row.fix.line ?? 'the end of the file', how: row.fix.how, now: row.fix.now ?? '(nothing, a new line)',
    new: cut(typeof current === 'string' && current.trim() ? current : row.fix.new, 800), ask: cut(ask, 1500) });
  const result = await runClaude({ model, systemPrompt: parts.system, input, parse: jsonOf, label: `Problem rewrite ${key.slice(0, 8)}` });
  addTokens(outDir, 'problem rewrite', result.tokens || 0);
  const checked = result.ok ? checkedAnswer(result.value, row.fix) : { error: `The AI call failed: ${result.reason}. The change above stays.` };
  // A bad answer keeps the change before it: an earlier rewrite that was good stays, with the error of this one.
  const file = path.join(fixesDir(outDir), `${key}.json`);
  const earlier = savedRewrites(outDir).get(row.id);
  const kept = earlier?.ok ? { ok: true, file: earlier.file, line: earlier.line, how: earlier.how, new: earlier.new } : { ok: false };
  const saved = { id: row.id, at: new Date().toISOString(), ask: ask.trim(), model, tokens: result.tokens || 0,
    ...(checked.change ? { ok: true, ...checked.change, error: null } : { ...kept, error: checked.error }) };
  mkdirSync(fixesDir(outDir), { recursive: true });
  writeFileSync(file, JSON.stringify(saved, null, 2) + '\n');
  if (saved.error) throw new Error(saved.error);
  return { rewrite: saved };
}
