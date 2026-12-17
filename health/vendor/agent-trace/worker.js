// `agent-trace worker`: runs agent calls for a host written in another language, for example Python.
// The host writes one JSON command per line on stdin. The worker answers with one JSON event per line on stdout.
// One worker holds at most one run, so the calls and notes of one host action land in one trace.
// Lines end with \n only. Any command may carry a "seq"; the worker then answers it with ok or problem.
//
// Commands:
//   {"op":"configure","store":"dir"|false,"redact":["regex source"],"maxField":n,"raw":"trim"|"full"}
//   {"op":"open","label":"...","id"?:"...","meta"?:{...}}   starts the run. A call without a run gets a run of its own.
//   {"op":"note","title":"...","why"?:"...","data"?:...}
//   {"op":"meta","meta":{...}}
//   {"op":"call","id":"host id","request":{AgentRequest fields that are not functions}}
//   {"op":"cancel","id":"host id"}
//   {"op":"close"}                                          or the end of stdin
// Events:
//   {"type":"ready","version":2}
//   {"type":"ok","seq":...}                                  a command with a seq worked
//   {"type":"problem","message":"...","op"?:"...","seq"?:...}  a command failed; with its seq when it had one
//   {"type":"opened","runId":"..."}
//   {"type":"text","id":"host id","append":"..."}          the answer grew
//   {"type":"text","id":"host id","text":"..."}            the answer started again
//   {"type":"result","id":"host id","result":{AgentResult}}
//   {"type":"error","id":"host id","error":{"kind":"...","message":"...",...}}
//   {"type":"closed"}                                       the run is written and the worker exits
import { AsyncLocalStorage } from 'node:async_hooks';
import { AgentError } from './errors.js';
import { runAgent } from './run.js';
import { fileStore } from './store/file.js';
import { configure, currentRun, note, runMeta, withRun } from './trace/context.js';
const REQUEST_FIELDS = new Set([
    'cli', 'bin', 'model', 'effort', 'system', 'input', 'label', 'why', 'cwd', 'timeoutMs', 'maxOutputBytes',
    'extraArgs', 'env', 'isolate', 'tools', 'safe', 'sandbox', 'permissionMode', 'jsonSchema',
]);
// JSON.stringify leaves U+2028 and U+2029 unescaped. Some line readers split on them, so they are escaped here.
function frame(value) {
    return JSON.stringify(value).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}
let hostGone = false;
function send(event) {
    if (hostGone)
        return;
    process.stdout.write(`${frame(event)}\n`);
}
// Commands are split on \n only. Node readline also splits on U+2028 and U+2029, which may appear inside a prompt.
async function* commandLines(input) {
    let partial = '';
    const decoder = new TextDecoder();
    for await (const chunk of input) {
        partial += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
        let end = partial.indexOf('\n');
        while (end >= 0) {
            yield partial.slice(0, end).replace(/\r$/, '');
            partial = partial.slice(end + 1);
            end = partial.indexOf('\n');
        }
    }
    partial += decoder.decode();
    if (partial.trim())
        yield partial;
}
export function errorPayload(error) {
    if (!(error instanceof AgentError)) {
        return { kind: 'no-result', message: error instanceof Error ? error.message : String(error), callId: '' };
    }
    const optional = { stderrTail: error.stderrTail, final: error.final, costUsd: error.costUsd, usage: error.usage, exitCode: error.exitCode };
    return {
        kind: error.kind,
        message: error.message,
        callId: error.callId,
        runId: error.runId,
        ...Object.fromEntries(Object.entries(optional).filter(([, value]) => value !== undefined)),
    };
}
function strings(value, field) {
    if (value === undefined)
        return undefined;
    if (value === null || typeof value !== 'object' || Array.isArray(value)
        || !Object.values(value).every((item) => typeof item === 'string')) {
        throw new Error(`${field} must be an object of strings`);
    }
    return value;
}
function hostRequest(value) {
    if (value === null || typeof value !== 'object' || Array.isArray(value))
        throw new Error('request must be an object');
    const request = value;
    const unknown = Object.keys(request).filter((key) => !REQUEST_FIELDS.has(key));
    if (unknown.length)
        throw new Error(`Unknown request field: ${unknown.join(', ')}`);
    if (request.cli !== 'claude' && request.cli !== 'codex')
        throw new Error('request.cli must be claude or codex');
    if (typeof request.input !== 'string')
        throw new Error('request.input must be a string');
    if (typeof request.label !== 'string')
        throw new Error('request.label must be a string');
    return request;
}
export async function worker() {
    const running = new Map();
    let run;
    // Runs a callback in the async context of the open run, so currentRun() finds it. Without a run, it runs plainly.
    let inRun = (fn) => fn();
    function open(command) {
        if (run)
            throw new Error('This worker already has a run');
        if (running.size)
            throw new Error('open must come before the first call');
        if (typeof command.label !== 'string')
            throw new Error('label must be a string');
        const meta = strings(command.meta, 'meta');
        let finish;
        const ended = new Promise((resolve) => { finish = resolve; });
        const written = withRun(command.label, async () => {
            // withRun calls this function at once, so the snapshot is ready before the next command.
            const snapshot = AsyncLocalStorage.snapshot();
            inRun = (fn) => snapshot(fn);
            send({ type: 'opened', runId: currentRun().id });
            await ended;
        }, {
            ...(typeof command.id === 'string' ? { id: command.id } : {}),
            ...(meta === undefined ? {} : { meta }),
        });
        run = { finish, written };
    }
    function call(id, request) {
        const controller = new AbortController();
        let sent = '';
        const done = inRun(() => runAgent({
            ...request,
            signal: controller.signal,
            onText(soFar) {
                send(soFar.startsWith(sent) ? { type: 'text', id, append: soFar.slice(sent.length) } : { type: 'text', id, text: soFar });
                sent = soFar;
            },
        })).then((result) => send({ type: 'result', id, result }), (error) => send({ type: 'error', id, error: errorPayload(error) })).finally(() => { running.delete(id); });
        running.set(id, { controller, done });
    }
    function handle(command) {
        switch (command.op) {
            case 'configure': {
                if (run || running.size)
                    throw new Error('configure must come before open and before the first call');
                const { store, redact } = command;
                if (store !== undefined && store !== false && typeof store !== 'string')
                    throw new Error('store must be a folder or false');
                if (redact !== undefined && (!Array.isArray(redact) || !redact.every((item) => typeof item === 'string'))) {
                    throw new Error('redact must be a list of regular expression sources');
                }
                // Every pattern is checked before anything changes, so a bad one leaves no half-applied configuration.
                const patterns = redact?.map((source) => {
                    try {
                        return new RegExp(source, 'g');
                    }
                    catch (error) {
                        throw new Error(`redact pattern ${source} is not a JavaScript regular expression: ${error.message}`);
                    }
                });
                configure({
                    ...(store === undefined ? {} : { store: store === false ? false : fileStore(store) }),
                    ...(patterns === undefined ? {} : { redact: patterns }),
                    ...(typeof command.maxField === 'number' ? { maxField: command.maxField } : {}),
                    ...(command.raw === 'trim' || command.raw === 'full' ? { raw: command.raw } : {}),
                });
                return;
            }
            case 'open':
                open(command);
                return;
            case 'note': {
                if (!run)
                    throw new Error('note needs an open run');
                if (typeof command.title !== 'string')
                    throw new Error('title must be a string');
                const options = {
                    ...(typeof command.why === 'string' ? { why: command.why } : {}),
                    ...(command.data === undefined ? {} : { data: command.data }),
                };
                const title = command.title;
                void inRun(async () => note(title, options));
                return;
            }
            case 'meta': {
                if (!run)
                    throw new Error('meta needs an open run');
                const meta = strings(command.meta, 'meta') ?? {};
                void inRun(async () => runMeta(meta));
                return;
            }
            case 'call': {
                if (typeof command.id !== 'string' || !command.id)
                    throw new Error('call needs an id');
                if (running.has(command.id))
                    throw new Error(`A call with id ${command.id} is already running`);
                call(command.id, hostRequest(command.request));
                return;
            }
            case 'cancel':
                if (typeof command.id !== 'string')
                    throw new Error('cancel needs an id');
                running.get(command.id)?.controller.abort();
                return;
            default:
                throw new Error(`Unknown op: ${String(command.op)}`);
        }
    }
    // The host is gone when stdout breaks. The calls are cancelled and the run is still written.
    process.stdout.on('error', () => { hostGone = true; process.stdin.destroy(); });
    // Ctrl-C or a stop signal: cancel the calls, end the run so its trace is complete, then exit.
    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'])
        process.once(signal, () => process.stdin.destroy());
    send({ type: 'ready', version: 2 });
    let closed = false;
    for await (const line of commandLines(process.stdin)) {
        if (!line.trim())
            continue;
        let command;
        try {
            const parsed = JSON.parse(line);
            if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
                throw new Error('not an object');
            command = parsed;
        }
        catch {
            send({ type: 'problem', message: 'A command must be one JSON object on one line' });
            continue;
        }
        if (command.op === 'close') {
            closed = true;
            break;
        }
        // A command with a seq gets an answer: ok, or a problem with the same seq. A host waits for it when it must
        // know that the command worked, for example configure.
        const seq = command.seq;
        try {
            handle(command);
            if (seq !== undefined)
                send({ type: 'ok', seq });
        }
        catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            if (command.op === 'call' && typeof command.id === 'string' && command.id && !running.has(command.id)) {
                send({ type: 'error', id: command.id, error: { kind: 'unsupported', message, callId: '' } });
            }
            else {
                send({ type: 'problem', message, ...(typeof command.op === 'string' ? { op: command.op } : {}), ...(seq === undefined ? {} : { seq }) });
            }
        }
    }
    // The host closed the run: wait for its calls. stdin ended without close: the host is gone, so cancel them.
    // Either way the run ends after its calls, so its trace is written.
    if (!closed)
        for (const item of running.values())
            item.controller.abort();
    await Promise.all([...running.values()].map((item) => item.done));
    if (run) {
        run.finish();
        await run.written;
    }
    send({ type: 'closed' });
    // After close the host may keep its end of stdin open. Release it so the process can exit.
    process.stdin.destroy();
}
