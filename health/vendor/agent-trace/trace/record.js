import { randomUUID } from 'node:crypto';
import { AgentError } from '../errors.js';
import { emitCall } from './bus.js';
import { appendTrace } from './context.js';
export function startCall(request, adapter, command, cwd, context) {
    const call = {
        kind: 'call',
        id: randomUUID(),
        label: request.label,
        ...(request.why === undefined ? {} : { why: request.why }),
        cli: adapter.cli,
        sent: {
            ...(request.system === undefined ? {} : { system: request.system }),
            systemMode: adapter.supports.system,
            input: request.input,
            args: [...command.args],
            cwd,
        },
        model: request.model === undefined ? {} : { asked: request.model },
        status: 'starting',
        text: '',
        tools: [],
        timing: { startedAt: new Date().toISOString() },
        raw: [],
    };
    const state = { call, raw: context.raw, resultSeen: false, resultSucceeded: false, expectsStructured: request.jsonSchema !== undefined };
    appendTrace(context, { type: 'call.start', ...call });
    emitCall(context.id, call, context);
    return state;
}
export function finishCall(state, context) {
    const { call } = state;
    call.status = 'done';
    call.timing.totalMs = Date.now() - Date.parse(call.timing.startedAt);
    appendTrace(context, { type: 'call.end', ...call });
    emitCall(context.id, call, context);
    return {
        text: call.text,
        ...(call.structured === undefined ? {} : { structured: call.structured }),
        tools: structuredClone(call.tools),
        ...(call.final === undefined ? {} : { final: structuredClone(call.final) }),
        ...(call.turns === undefined ? {} : { turns: call.turns }),
        ...(call.usage === undefined ? {} : { usage: call.usage }),
        ...(call.costUsd === undefined ? {} : { costUsd: call.costUsd }),
        ...(call.exitCode === undefined ? {} : { exitCode: call.exitCode }),
        ...(call.timing.cliMs === undefined ? {} : { cliMs: call.timing.cliMs }),
        ...(call.model.used === undefined ? {} : { model: call.model.used }),
        callId: call.id,
        runId: context.id,
    };
}
export function failCall(state, error, context) {
    const { call } = state;
    call.status = error.kind === 'cancelled' ? 'cancelled' : 'failed';
    call.timing.totalMs = Date.now() - Date.parse(call.timing.startedAt);
    call.error = {
        kind: error.kind,
        message: error.message,
        ...(error.stderrTail === undefined ? {} : { stderrTail: error.stderrTail }),
    };
    const traced = new AgentError(error.kind, error.message, {
        stderrTail: error.stderrTail,
        callId: call.id,
        runId: context.id,
        final: call.final ?? error.final,
        costUsd: call.costUsd ?? error.costUsd,
        usage: call.usage ?? error.usage,
        exitCode: call.exitCode ?? error.exitCode,
        cause: error.cause,
    });
    appendTrace(context, { type: 'call.end', ...call });
    emitCall(context.id, call, context);
    return traced;
}
