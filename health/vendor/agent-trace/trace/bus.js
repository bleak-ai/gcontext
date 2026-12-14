import { protect } from './protect.js';
const listeners = new Map();
export function subscribe(id, fn) {
    const group = listeners.get(id) ?? new Set();
    group.add(fn);
    listeners.set(id, group);
    return () => {
        group.delete(fn);
        if (group.size === 0)
            listeners.delete(id);
    };
}
const runListeners = new Map();
export function subscribeRun(runId, fn) {
    const group = runListeners.get(runId) ?? new Set();
    group.add(fn);
    runListeners.set(runId, group);
    return () => {
        group.delete(fn);
        if (group.size === 0)
            runListeners.delete(runId);
    };
}
export function emitRunEnd(runId, endedAt) {
    for (const listener of [...runListeners.get(runId) ?? []]) {
        try {
            listener({ type: 'end', runId, endedAt });
        }
        catch {
            // A live listener cannot interrupt the host application.
        }
    }
}
function emit(runId, snapshot) {
    const itemId = snapshot.id;
    for (const id of new Set([runId, itemId])) {
        for (const listener of listeners.get(id) ?? []) {
            try {
                listener(structuredClone(snapshot));
            }
            catch {
                // A live listener cannot interrupt an agent call.
            }
        }
    }
}
// Raw events never change after they are read, and a call only appends to its list.
// Protecting only the new events keeps a long stream linear.
const protectedRaw = new WeakMap();
function protectCall(call, context) {
    const { raw, ...rest } = call;
    let done = protectedRaw.get(call);
    if (!done || done.length > raw.length) {
        done = [];
        protectedRaw.set(call, done);
    }
    for (let index = done.length; index < raw.length; index += 1)
        done.push(protect(raw[index], context));
    const snapshot = protect(rest, context);
    // Snapshots share the list. Later snapshots only append to it, and listeners get a copy.
    snapshot.raw = done;
    return snapshot;
}
// A running call changes on every stream line. Listeners get its newest state at most this often,
// and every status change at once, so a long stream cannot keep the event loop busy copying.
const LIVE_INTERVAL_MS = 100;
const pending = new Map();
function flush(entry) {
    entry.timer = undefined;
    entry.at = Date.now();
    const snapshot = entry.snapshot;
    entry.snapshot = undefined;
    if (snapshot)
        emit(entry.runId, snapshot);
}
export function emitCall(runId, call, context) {
    const snapshot = protectCall(call, context);
    if (call.status === 'running' && context.store.writeLive) {
        context.queue = context.queue.then(() => context.store.writeLive(runId, snapshot)).catch(() => { });
    }
    const entry = pending.get(call.id);
    const now = Date.now();
    if (entry && call.status === 'running' && entry.status === 'running' && now - entry.at < LIVE_INTERVAL_MS) {
        entry.snapshot = snapshot;
        entry.timer ??= setTimeout(() => flush(entry), LIVE_INTERVAL_MS - (now - entry.at));
        return;
    }
    if (entry)
        clearTimeout(entry.timer);
    if (call.status === 'starting' || call.status === 'running')
        pending.set(call.id, { runId, status: call.status, at: now });
    else
        pending.delete(call.id);
    emit(runId, snapshot);
}
export function emitNote(runId, note, protection) {
    emit(runId, protect(note, protection));
}
