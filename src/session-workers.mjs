// The parse of the sessions in worker threads. A first run (or a run after a change of the tool) must parse every
// session file, and on a real project that is about 1 GB of JSON lines. One thread takes seconds for it, so the
// session files that have no current saved parse are shared out to worker threads, the biggest files first. Each
// worker parses its files one by one, saves each in the parse cache (src/session-cache.mjs) and keeps nothing. Then the
// normal read of the sessions finds each parse in the cache.
// - At most 4 workers, each with a heap of at most 512 MB, and each one holds the records of one session file at a
//   time. On bjjgym (1 GB of session files) a first run took 8 s and 0.9 GB with no worker, and 5 s and 1.4 GB with 4
//   workers (8 workers that kept all their parses took 1.9 to 2.3 GB). A worker that runs out of its heap fails, and
//   the normal read parses its sessions.
// - With a cache folder that cannot be written, no worker starts: their work would be lost and each session parsed twice.
// - A worker that cannot start or that fails changes nothing but the time: it says so on stderr, and the normal read
//   parses what is missing.
import os from 'node:os';
import { Worker, isMainThread, workerData } from 'node:worker_threads';
import { canSave } from './session-cache.mjs';
import { readSessions } from './sessions.mjs';

export const MAX_WORKERS = 4;
const WORKER_HEAP_MB = 512;
const say = text => process.stderr.write(`context-health: ${text}\n`);

// The test (test/e2e-session-cache.test.mjs) sets CONTEXT_HEALTH_TEST_WORKER to `throw` (a worker that cannot start)
// or `crash` (a worker that fails at once).
function makeWorker(options) {
  const test = process.env.CONTEXT_HEALTH_TEST_WORKER;
  if (test === 'throw') throw new Error('test: no worker');
  if (test === 'crash') return new Worker('throw new Error("test: the worker failed")', { eval: true });
  return new Worker(new URL(import.meta.url), { ...options, resourceLimits: { maxOldGenerationSizeMb: WORKER_HEAP_MB } });
}

// args: the arguments of readSessions, with cacheDir. Waits until the workers are done.
export async function parseInParallel(args) {
  if (!args.cacheDir) return;
  const stale = readSessions({ ...args, stale: true });
  if (stale.length < 2 || !canSave(args.cacheDir)) return;
  const count = Math.min(stale.length, MAX_WORKERS, Math.max(1, os.availableParallelism() - 1));
  if (count < 2) return;
  const parts = Array.from({ length: count }, () => ({ bytes: 0, only: [] }));
  for (const job of stale.sort((a, b) => b.size - a.size)) {
    const part = parts.reduce((least, item) => (item.bytes < least.bytes ? item : least));
    part.bytes += job.size;
    part.only.push(job.path);
  }
  await Promise.all(parts.map(part => new Promise(resolve => {
    let worker;
    try {
      worker = makeWorker({ workerData: { ...args, only: part.only } });
    } catch (error) {
      say(`a parse worker could not start (${error?.message ?? error}). The sessions are parsed in this thread.`);
      resolve();
      return;
    }
    worker.on('error', error => say(`a parse worker failed (${error?.stack ?? error?.message ?? error}). Its sessions are parsed in this thread.`));
    worker.on('exit', resolve);
  })));
}

if (!isMainThread && workerData?.only) readSessions(workerData);
