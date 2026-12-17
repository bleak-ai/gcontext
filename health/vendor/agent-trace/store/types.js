export function foldTraceLines(lines) {
    const header = lines.find((line) => line.type === 'run');
    if (!header)
        throw new Error('Trace has no run header');
    const run = {
        v: 1,
        id: header.id,
        label: header.label,
        startedAt: header.startedAt,
        ...(header.meta === undefined ? {} : { meta: { ...header.meta } }),
        ...(header.ends === true ? { ends: true } : {}),
        items: [],
    };
    const callIndexes = new Map();
    for (const line of lines) {
        if (line.type === 'run.meta') {
            run.meta = { ...run.meta, ...line.meta };
        }
        else if (line.type === 'run.end') {
            run.endedAt = line.endedAt;
        }
        else if (line.type === 'note') {
            const { type: _type, ...note } = line;
            run.items.push(note);
        }
        else if (line.type === 'call.start') {
            const { type: _type, ...started } = line;
            const call = { ...started, status: 'running' };
            callIndexes.set(call.id, run.items.length);
            run.items.push(call);
        }
        else if (line.type === 'call.end') {
            const { type: _type, ...ended } = line;
            const index = callIndexes.get(ended.id);
            if (index === undefined) {
                callIndexes.set(ended.id, run.items.length);
                run.items.push(ended);
            }
            else {
                run.items[index] = ended;
            }
        }
    }
    return run;
}
export function summarizeRun(run) {
    const calls = run.items.filter((item) => item.kind === 'call');
    const status = calls.some((call) => call.status === 'running' || call.status === 'starting')
        ? 'running'
        : calls.some((call) => call.status === 'failed')
            ? 'failed'
            : calls.some((call) => call.status === 'cancelled')
                ? 'cancelled'
                : calls.length > 0
                    ? 'done'
                    : 'empty';
    return {
        id: run.id,
        label: run.label,
        startedAt: run.startedAt,
        ...(run.meta === undefined ? {} : { meta: { ...run.meta } }),
        ...(run.endedAt === undefined ? {} : { endedAt: run.endedAt }),
        callCount: calls.length,
        noteCount: run.items.length - calls.length,
        status,
    };
}
