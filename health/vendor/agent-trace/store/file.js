import { chmod, mkdir, open, readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { foldTraceLines, summarizeRun } from './types.js';
import { isActive, LiveSnapshots, readSnapshot } from './live.js';
function slug(label) {
    return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'run';
}
function parseLines(text) {
    const lines = text.split('\n');
    const tail = lines.pop();
    const parsed = lines.filter(Boolean).map(line => JSON.parse(line));
    if (tail) {
        // A concurrent append can leave the last record incomplete for this read.
        try {
            parsed.push(JSON.parse(tail));
        }
        catch { /* Retry on the next read. */ }
    }
    return parsed;
}
export function fileStore(dir = '.agent-trace', { live = true } = {}) {
    const runsDir = join(dir, 'runs');
    const paths = new Map();
    const writers = new Map();
    // A trace file only grows. Its summary is folded again only when its size or time changes.
    const summaries = new Map();
    async function ensureDirectories() {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        await chmod(dir, 0o700);
        await mkdir(runsDir, { recursive: true, mode: 0o700 });
        await chmod(runsDir, 0o700);
    }
    async function lookupPath(runId) {
        const known = paths.get(runId);
        if (known)
            return known;
        let names;
        try {
            names = await readdir(runsDir);
        }
        catch (error) {
            if (error.code === 'ENOENT')
                return undefined;
            throw error;
        }
        for (const name of names) {
            if (!name.endsWith('.jsonl'))
                continue;
            const candidate = join(runsDir, name);
            try {
                const first = (await readFile(candidate, 'utf8')).split('\n', 1)[0];
                const header = JSON.parse(first);
                if ('id' in header && header.id === runId) {
                    paths.set(runId, candidate);
                    return candidate;
                }
            }
            catch {
                // Ignore unrelated or incomplete files.
            }
        }
    }
    async function findPath(runId) {
        const path = await lookupPath(runId);
        if (!path)
            throw new Error(`Run not found: ${runId}`);
        return path;
    }
    async function writeLive(runId, call) {
        const path = paths.get(runId) ?? await findPath(runId);
        let writer = writers.get(runId);
        if (!writer) {
            writer = new LiveSnapshots(path + '.live.json', runId);
            writers.set(runId, writer);
        }
        try {
            await writer.update(call);
        }
        finally {
            if (!writer.calls.size && writers.get(runId) === writer)
                writers.delete(runId);
        }
    }
    return {
        ...(live ? { writeLive } : {}),
        async readLive(runId) {
            if (!live)
                return undefined;
            const path = await lookupPath(runId);
            return path ? readSnapshot(path + '.live.json') : undefined;
        },
        async append(runId, line) {
            await ensureDirectories();
            let path = paths.get(runId);
            if (!path && line.type === 'run') {
                const date = line.startedAt.replaceAll(':', '-');
                path = join(runsDir, `${date}_${slug(line.label)}_${line.id.slice(0, 8)}.jsonl`);
                paths.set(runId, path);
            }
            path ??= await findPath(runId);
            const handle = await open(path, 'a', 0o600);
            try {
                await handle.chmod(0o600);
                await handle.appendFile(`${JSON.stringify(line)}\n`, 'utf8');
            }
            finally {
                await handle.close();
            }
            if (live && (line.type === 'call.start' || line.type === 'call.end')) {
                const { type, ...call } = line;
                await writeLive(runId, call);
            }
        },
        async listRuns(filter = {}) {
            const found = [];
            let names;
            try {
                names = await readdir(runsDir);
            }
            catch (error) {
                if (error.code === 'ENOENT')
                    return [];
                throw error;
            }
            for (const name of names) {
                if (!name.endsWith('.jsonl'))
                    continue;
                try {
                    const file = join(runsDir, name);
                    const info = await stat(file);
                    let cached = summaries.get(name);
                    if (!cached || cached.mtimeMs !== info.mtimeMs || cached.size !== info.size) {
                        cached = { mtimeMs: info.mtimeMs, size: info.size, summary: summarizeRun(foldTraceLines(parseLines(await readFile(file, 'utf8')))) };
                        summaries.set(name, cached);
                    }
                    const run = cached.summary;
                    const metaMatches = filter.meta === undefined || Object.entries(filter.meta).every(([key, value]) => run.meta?.[key] === value);
                    if ((filter.label === undefined || run.label === filter.label) && metaMatches)
                        found.push(structuredClone(run));
                }
                catch {
                    // A damaged trace should not hide healthy runs.
                }
            }
            found.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
            return filter.limit === undefined ? found : found.slice(0, filter.limit);
        },
        async readRun(runId) {
            const path = await findPath(runId);
            const run = foldTraceLines(parseLines(await readFile(path, 'utf8')));
            if (live && run.items.some(item => item.kind === 'call' && isActive(item))) {
                const calls = await readSnapshot(path + '.live.json');
                const byId = new Map(calls?.map(call => [call.id, call]));
                run.items = run.items.map(item => item.kind === 'call' && isActive(item) ? byId.get(item.id) ?? item : item);
            }
            return run;
        },
    };
}
