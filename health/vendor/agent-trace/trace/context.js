import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { fileStore } from '../store/file.js';
import { noStore } from '../store/memory.js';
import { emitNote, emitRunEnd } from './bus.js';
import { protect } from './protect.js';
const storage = new AsyncLocalStorage();
const configuration = { store: fileStore(), redact: [], maxField: 200_000, raw: 'trim' };
export function configure(opts) {
    if (opts.store !== undefined)
        configuration.store = opts.store;
    if (opts.redact !== undefined)
        configuration.redact = [...opts.redact];
    if (opts.maxField !== undefined)
        configuration.maxField = Math.max(0, opts.maxField);
    if (opts.raw !== undefined)
        configuration.raw = opts.raw;
}
export function appendTrace(context, line) {
    let protectedLine;
    try {
        protectedLine = protect(line, context);
    }
    catch {
        return;
    }
    context.queue = context.queue.then(async () => {
        try {
            await context.store.append(context.id, protectedLine);
        }
        catch {
            // Tracing must never break the host application.
        }
    });
}
export function currentRun() {
    return storage.getStore();
}
export async function withRun(label, fn, opts = {}) {
    const context = {
        id: opts.id ?? randomUUID(),
        label,
        startedAt: new Date().toISOString(),
        store: (opts.store ?? configuration.store) || noStore(),
        redact: [...configuration.redact],
        maxField: configuration.maxField,
        raw: configuration.raw,
        ...(opts.meta === undefined ? {} : { meta: { ...opts.meta } }),
        queue: Promise.resolve(),
    };
    appendTrace(context, {
        type: 'run', v: 1, id: context.id, label, startedAt: context.startedAt,
        ...(context.meta === undefined ? {} : { meta: { ...context.meta } }),
        ends: true,
    });
    return storage.run(context, async () => {
        try {
            return await fn();
        }
        finally {
            // run.end goes through the same queue after the run's work, so it is the last line of the trace.
            const endedAt = new Date().toISOString();
            appendTrace(context, { type: 'run.end', endedAt });
            await context.queue;
            emitRunEnd(context.id, endedAt);
        }
    });
}
export function runMeta(patch) {
    const context = currentRun();
    if (!context)
        throw new Error('runMeta() must be called inside withRun()');
    context.meta = { ...context.meta, ...patch };
    appendTrace(context, { type: 'run.meta', meta: { ...patch } });
}
export function note(title, opts = {}) {
    const context = currentRun();
    if (!context)
        throw new Error('note() must be called inside withRun()');
    const note = {
        kind: 'note',
        id: randomUUID(),
        title,
        ...(opts.why === undefined ? {} : { why: opts.why }),
        ...(opts.data === undefined ? {} : { data: opts.data }),
        at: new Date().toISOString(),
    };
    appendTrace(context, { type: 'note', ...note });
    emitNote(context.id, note, context);
}
