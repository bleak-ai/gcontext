import { existsSync, readdirSync, readFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { readJson, writeRunFile } from './data-folder.mjs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

const fileOf = outDir => path.join(outDir, 'check-queue.json');
const empty = () => ({ version: 1, sessions: {}, runs: [], active: null });
export const readCheckQueue = outDir => (existsSync(fileOf(outDir)) ? { ...empty(), ...JSON.parse(readFileSync(fileOf(outDir), 'utf8')) } : empty());
const write = (outDir, value) => writeRunFile(fileOf(outDir), { ...value, runs: (value.runs ?? []).slice(-20) });

// SQLite releases this file lock even if a hook or worker exits during a queue update.
export function withQueueLock(outDir, work) {
  mkdirSync(outDir, { recursive: true });
  const { DatabaseSync } = require('node:sqlite');
  const lock = new DatabaseSync(path.join(outDir, 'check-queue.lock'));
  try {
    lock.exec('PRAGMA busy_timeout = 5000');
    lock.exec('BEGIN IMMEDIATE');
    return work();
  } finally { lock.close(); }
}

export function finishNotes(outDir) {
  const folder = path.join(outDir, 'finished');
  if (!existsSync(folder)) return [];
  return readdirSync(folder).filter(name => name.endsWith('.json')).map(name => readJson(path.join(folder, name), null))
    .filter(note => note && (!note.host || note.host === 'claude') && typeof note.sessionId === 'string' && Number.isFinite(note.size));
}

export function waitingNotes(outDir, queue = readCheckQueue(outDir), notes = finishNotes(outDir)) {
  return notes.filter(note => {
    const saved = queue.sessions[note.sessionId];
    if (!saved || saved.size !== note.size) return true;
    return saved.state === 'checking' || (saved.state === 'waiting' && (saved.tries ?? 0) < 3);
  });
}

// An interrupted final attempt has already used its automatic try.
export function closeInterrupted(outDir) {
  withQueueLock(outDir, () => {
    const queue = readCheckQueue(outDir);
    const exhausted = Object.values(queue.sessions).filter(saved => saved.state === 'checking' && saved.tries >= 3);
    if (!exhausted.length) return;
    for (const saved of exhausted) Object.assign(saved, { state: 'failed', failedAt: new Date().toISOString(), error: 'The check stopped before it finished.' });
    queue.active = null;
    write(outDir, queue);
  });
}

export function beginCheck(outDir, notes, trigger = null) {
  return withQueueLock(outDir, () => {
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
  });
}

const sentence = error => String(error?.message ?? error ?? 'The check stopped.').split('\n').map(line => line.trim()).find(Boolean)?.slice(0, 300) || 'The check stopped.';

export function endCheck(outDir, run, notes, result, callInfo = { total: 0, model: null }) {
  return withQueueLock(outDir, () => {
    const queue = readCheckQueue(outDir), endedAt = new Date().toISOString();
    for (const note of notes) {
      const old = queue.sessions[note.sessionId] ?? { tries: 1 };
      const state = result.states?.[note.sessionId] ?? (result.error ? 'failed' : 'skipped');
      const problem = state === 'failed' ? (result.error ?? 'The session check failed.') : null;
      const failed = problem && ((old.tries ?? 0) >= 3 || run.trigger === 'retry');
      queue.sessions[note.sessionId] = { ...old, state: problem ? (failed ? 'failed' : 'waiting') : state, size: note.size,
        checkedAt: !problem && state === 'checked' ? endedAt : old.checkedAt ?? null, failedAt: failed ? endedAt : null, error: problem ? sentence(problem) : null };
    }
    const error = result?.error ?? (Object.values(result?.states ?? {}).includes('failed') ? 'The session check failed.' : null);
    const ok = !error;
    const checked = run.sessions.filter(id => queue.sessions[id].state === 'checked');
    queue.runs.push({ ...run, checked, endedAt, ok, error: ok ? null : sentence(error), calls: {
      total: Number(callInfo.total) || 0, byKind: { check: Number(callInfo.total) || 0 }, model: callInfo.model ?? null,
    } });
    queue.active = null;
    write(outDir, queue);
    return queue.runs.at(-1);
  });
}
