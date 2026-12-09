import { existsSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readJson, writeRunFile } from './data-folder.mjs';
import { sessionFolder } from './rule-check.mjs';

const fileOf = outDir => path.join(outDir, 'check-queue.json');
const empty = () => ({ version: 1, sessions: {}, runs: [], active: null });
export const readCheckQueue = outDir => ({ ...empty(), ...readJson(fileOf(outDir), empty()) });
const write = (outDir, value) => writeRunFile(fileOf(outDir), { ...value, runs: (value.runs ?? []).slice(-20) });

export function finishNotes(outDir) {
  const folder = path.join(outDir, 'finished');
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter(name => name.endsWith('.json')).map(name => readJson(path.join(folder, name), null))
    .filter(note => note && typeof note.sessionId === 'string' && Number.isFinite(note.size));
}

export function waitingNotes(outDir) {
  const queue = readCheckQueue(outDir);
  return finishNotes(outDir).filter(note => {
    const saved = queue.sessions[note.sessionId];
    return !saved || saved.size !== note.size || (saved.state !== 'checked' && saved.state !== 'skipped' && (saved.tries ?? 0) < 3);
  });
}

export function holdSessions(root, home, notes, quietMs = Number(process.env.GCONTEXT_QUIET_MS ?? 30 * 60 * 1000)) {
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

export function beginCheck(outDir, notes, trigger = null) {
  const queue = readCheckQueue(outDir), startedAt = new Date().toISOString();
  for (const note of notes) {
    const old = queue.sessions[note.sessionId], same = old?.size === note.size;
    queue.sessions[note.sessionId] = { state: 'checking', size: note.size, checkedAt: old?.checkedAt ?? null,
      tries: same ? (old.tries ?? 0) + 1 : 1, error: null, reason: note.reason, file: note.file };
  }
  const run = { id: randomUUID(), startedAt, trigger: trigger ?? (notes.some(note => note.reason === 'quiet') ? 'quiet' : 'ended'), sessions: notes.map(note => note.sessionId) };
  queue.active = run;
  write(outDir, queue);
  return run;
}

const sentence = error => String(error?.message ?? error ?? 'The check stopped.').split('\n').map(line => line.trim()).find(Boolean)?.slice(0, 300) || 'The check stopped.';

export function endCheck(outDir, run, notes, result, callInfo = { total: 0, model: null }) {
  const queue = readCheckQueue(outDir), endedAt = new Date().toISOString(), ok = !result?.error;
  for (const note of notes) {
    const old = queue.sessions[note.sessionId] ?? { tries: 1 };
    const failed = !ok && (old.tries ?? 0) >= 3;
    queue.sessions[note.sessionId] = { ...old, state: ok ? 'checked' : failed ? 'failed' : 'waiting', size: note.size,
      checkedAt: ok ? endedAt : old.checkedAt ?? null, error: ok ? null : sentence(result.error) };
  }
  queue.runs.push({ ...run, endedAt, ok, error: ok ? null : sentence(result.error), calls: {
    total: Number(callInfo.total) || 0, byKind: { check: Number(callInfo.total) || 0 }, model: callInfo.model ?? null,
  } });
  queue.active = null;
  write(outDir, queue);
  return queue.runs.at(-1);
}

export function resetFailed(outDir) {
  const queue = readCheckQueue(outDir);
  for (const saved of Object.values(queue.sessions)) if (saved.state === 'failed') Object.assign(saved, { state: 'waiting', tries: 0, error: null });
  write(outDir, queue);
}
