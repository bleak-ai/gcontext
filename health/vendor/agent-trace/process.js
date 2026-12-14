import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Transform } from 'node:stream';
export function startProcess(command, request, parentEnv) {
    const temporary = request.cwd === undefined;
    const cwd = request.cwd ?? mkdtempSync(join(tmpdir(), 'agent-trace-'));
    const env = request.inheritEnv === false ? { ...request.env } : { ...process.env, ...request.env };
    for (const key of parentEnv)
        delete env[key];
    const child = spawn(command.bin, command.args, { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
    let stderr = '';
    let stopReason;
    let settled = false;
    let didSpawn = false;
    let outputBytes = 0;
    const maxOutputBytes = request.maxOutputBytes ?? 20 * 1024 * 1024;
    const stdout = new Transform({
        transform(chunk, _encoding, callback) {
            outputBytes += chunk.length;
            if (outputBytes > maxOutputBytes && stopReason === undefined) {
                stopReason = 'too-large';
                child.kill('SIGKILL');
                callback();
            }
            else if (outputBytes > maxOutputBytes)
                callback();
            else
                callback(null, chunk);
        },
    });
    child.stdout.pipe(stdout);
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
        stderr = `${stderr}${chunk}`.slice(-1200);
    });
    child.stdin.on('error', () => { });
    child.stdin.end(command.stdin);
    let resolveSpawned;
    let rejectSpawned;
    const spawned = new Promise((resolve, reject) => {
        resolveSpawned = resolve;
        rejectSpawned = reject;
    });
    child.once('spawn', () => {
        didSpawn = true;
        resolveSpawned();
        try {
            request.onProcess?.('start');
        }
        catch { /* Lifecycle observers cannot interrupt the call. */ }
    });
    const timeoutMs = request.timeoutMs ?? 300_000;
    const timer = setTimeout(() => {
        if (stopReason !== undefined)
            return;
        stopReason = 'timeout';
        child.kill('SIGKILL');
    }, timeoutMs);
    const onAbort = () => {
        if (stopReason !== undefined)
            return;
        stopReason = 'cancelled';
        child.kill('SIGKILL');
    };
    if (request.signal?.aborted)
        onAbort();
    else
        request.signal?.addEventListener('abort', onAbort, { once: true });
    const exit = new Promise((resolve) => {
        const finish = (outcome) => {
            if (settled)
                return;
            settled = true;
            clearTimeout(timer);
            request.signal?.removeEventListener('abort', onAbort);
            resolve(outcome);
        };
        child.once('error', (error) => {
            rejectSpawned(error);
            finish({ code: null, signal: null, spawnError: error });
        });
        child.once('close', (code, signal) => {
            if (didSpawn) {
                try {
                    request.onProcess?.('end');
                }
                catch { /* Lifecycle observers cannot interrupt the call. */ }
            }
            finish({ code, signal, ...(stopReason ? { reason: stopReason } : {}) });
        });
    });
    return {
        child,
        cwd,
        stdout,
        spawned,
        exit,
        stderrTail: () => stderr.trim() || undefined,
        async cleanup() {
            for (const file of command.cleanupFiles ?? []) {
                try {
                    await unlink(file);
                }
                catch { /* The process may already have removed the file. */ }
            }
            if (!temporary)
                return;
            try {
                await rmdir(cwd);
            }
            catch {
                // Leave non-empty temporary folders for inspection.
            }
        },
    };
}
export async function* readLines(stream) {
    const lines = createInterface({ input: stream, crlfDelay: Infinity });
    for await (const line of lines)
        yield line;
}
