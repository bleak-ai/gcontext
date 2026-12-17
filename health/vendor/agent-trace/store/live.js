import { randomUUID } from 'node:crypto';
import { open, readFile, rename, unlink } from 'node:fs/promises';
export function isActive(call) {
    return call.status === 'starting' || call.status === 'running';
}
export async function readSnapshot(path) {
    try {
        return JSON.parse(await readFile(path, 'utf8')).calls;
    }
    catch (error) {
        if (error.code !== 'ENOENT')
            throw error;
    }
}
async function replaceSnapshot(path, contents) {
    const temp = path + '.' + randomUUID() + '.tmp';
    const handle = await open(temp, 'wx', 0o600);
    try {
        try {
            await handle.writeFile(contents);
        }
        finally {
            await handle.close();
        }
        await rename(temp, path);
    }
    catch (error) {
        await unlink(temp);
        throw error;
    }
}
// Atomic replacement lets other processes read a complete snapshot during a write.
export class LiveSnapshots {
    path;
    runId;
    calls = new Map();
    lastWrite = 0;
    timer;
    pending = Promise.resolve();
    constructor(path, runId) {
        this.path = path;
        this.runId = runId;
    }
    update(call) {
        const previous = this.calls.get(call.id);
        if (isActive(call))
            this.calls.set(call.id, call);
        else
            this.calls.delete(call.id);
        const remaining = this.lastWrite + 250 - Date.now();
        if (call.status !== previous?.status || remaining <= 0)
            return this.flush();
        this.timer ??= setTimeout(() => { void this.flush().catch(() => { }); }, remaining);
    }
    flush() {
        clearTimeout(this.timer);
        this.timer = undefined;
        this.lastWrite = Date.now();
        const contents = this.calls.size ? JSON.stringify({
            runId: this.runId, updatedAt: new Date(this.lastWrite).toISOString(), calls: [...this.calls.values()],
        }) : undefined;
        // A trailing write can still be in flight when an end arrives.
        const write = this.pending.then(async () => {
            if (contents !== undefined)
                return replaceSnapshot(this.path, contents);
            try {
                await unlink(this.path);
            }
            catch (error) {
                if (error.code !== 'ENOENT')
                    throw error;
            }
        });
        this.pending = write.catch(() => { });
        return write;
    }
}
