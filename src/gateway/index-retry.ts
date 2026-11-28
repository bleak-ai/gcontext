// Explicit recovery of an index preparation failure. Every retry reads the same saved session source.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { captureDir, addToHandbook, type CaptureControl, type CaptureReply } from './capture-flow.js';
import { capture } from './extraction/capture.js';
import { refusal } from './extraction/evidence.js';
import { selectProvider } from '../models/provider.js';
import { savedInput } from './review/lifecycle.js';
import { queueGuard } from './review/requests.js';
import { recoverReviewLock } from './review/recovery.js';
import { takeLock } from './state/lock.js';
import { existingInstance } from './state/paths.js';
import { handbookIndex, readSetup } from './state/handbook.js';
import { writeJson } from './state/files.js';
import { writeStatus } from './proposal/addition.js';
import { firstIndexBlock } from './facts/preparation.js';
import { timedCapture } from './timings.js';
const read = (file: string) => JSON.parse(readFileSync(file, 'utf8'));
// The retry writes timings.json in its new capture folder, as a capture does (timings.ts).
export function retryIndex(instance: string, raw: string, control?: CaptureControl, queued = false): Promise<CaptureReply> {
  return timedCapture('index retry', { handbook: instance }, () => retryIndexSteps(instance, raw, control, queued));
}
async function retryIndexSteps(instance: string, raw: string, control?: CaptureControl, queued = false): Promise<CaptureReply> {
  let dir = captureDir(instance, raw);
  const origin = resolve(dir, 'index-origin.json');
  if (existsSync(origin)) dir = captureDir(instance, read(origin).previous);
  if (existsSync(resolve(dir, 'review/change.json')) || existsSync(resolve(dir, 'review/lineage.json'))) throw new Error('Use the saved rule change to retry this capture.');
  const status = read(resolve(dir, 'addition/status.json'));
  if (status.status !== 'failed' || status.phase !== 'index') throw new Error('Only a failed index preparation can retry here.');
  // A retry never makes the first fact index either: it stops before any model call.
  const first = firstIndexBlock(instance);
  if (first) throw new Error(first);
  const file = resolve(dir, 'index-retry.json'), paths = existingInstance(instance);
  await recoverReviewLock(paths.lock);
  const lock = await takeLock(paths.lock, 0);
  let record: { next?: string; pid?: number; error?: string };
  try {
    record = existsSync(file) ? read(file) : {};
    if (record.next) {
      const child = resolve(captureDir(instance, record.next), 'addition/status.json');
      if (existsSync(child) && ['proposed','accepted','rejected','no-change'].includes(read(child).status)) return { dir: record.next };
    }
    if (queued) {
      const queue = read(resolve(paths.root, 'guided-queue.json'));
      const current = queue.queue?.[queue.guided?.cursor]?.dir;
      if (queue.guided?.phase !== 'running' || ![dir, record.next].includes(current)) throw new Error('The queue changed before retry.');
    } else queueGuard(instance, dir);
    if (record.pid) { let alive = false; try { process.kill(record.pid, 0); alive = true; } catch {} if (alive) throw new Error('This retry is already running.'); }
    await savedInput(dir);
    record.pid = process.pid; record.error = undefined; await writeJson(file, record);
  } finally { await lock.release(); }
  try {
    const input = await savedInput(dir), setup = readSetup(instance);
    const result = await capture(input.adapter, input.input, instance, {
      llm: selectProvider('extract', setup.model), index: handbookIndex(setup), refuse: refusal(setup), split: 150000,
      title: input.trace.title, signal: control?.signal,
      onTrace: async next => { record.next = next; await writeJson(file, record); await writeJson(resolve(next, 'index-origin.json'), { previous: dir }); if (existsSync(resolve(dir, 'preanalyse.json'))) await writeJson(resolve(next, 'preanalyse.json'), read(resolve(dir, 'preanalyse.json'))); writeStatus(resolve(next,'addition'), { status:'waiting' }); },
    });
    if (control?.signal.aborted) throw new Error('The capture was stopped. Retry when ready.');
    await control?.onStorage(); await addToHandbook(instance, result.dir);
    record.pid = undefined; await writeJson(file, record); return { dir: result.dir };
  } catch (error) {
    record.pid = undefined; record.error = error instanceof Error ? error.message : String(error);
    await writeJson(file, record); return { dir: record.next, error: record.error };
  }
}
