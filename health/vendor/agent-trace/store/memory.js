import { foldTraceLines, summarizeRun } from './types.js';
export function memoryStore() {
    const runs = new Map();
    return {
        async append(runId, line) {
            const lines = runs.get(runId) ?? [];
            lines.push(structuredClone(line));
            runs.set(runId, lines);
        },
        async listRuns(filter = {}) {
            const summaries = [...runs.values()]
                .map((lines) => summarizeRun(foldTraceLines(structuredClone(lines))))
                .filter((run) => filter.label === undefined || run.label === filter.label)
                .filter((run) => filter.meta === undefined || Object.entries(filter.meta).every(([key, value]) => run.meta?.[key] === value))
                .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
            return filter.limit === undefined ? summaries : summaries.slice(0, filter.limit);
        },
        async readRun(runId) {
            const lines = runs.get(runId);
            if (!lines)
                throw new Error(`Run not found: ${runId}`);
            return foldTraceLines(structuredClone(lines));
        },
    };
}
export function noStore() {
    return {
        async append() { },
        async listRuns() { return []; },
        async readRun(runId) { throw new Error(`Run not found: ${runId}`); },
    };
}
