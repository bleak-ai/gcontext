import { existsSync } from 'node:fs';
import { adapterFor } from './adapters/index.js';
import { AgentError } from './errors.js';
import { readLines, startProcess } from './process.js';
import { emitCall } from './trace/bus.js';
import { currentRun, withRun } from './trace/context.js';
import { failCall, finishCall, startCall } from './trace/record.js';
function stderrOptions(processHandle, callId) {
    const stderrTail = processHandle.stderrTail();
    return { ...(stderrTail === undefined ? {} : { stderrTail }), callId };
}
function resultError(state, processHandle) {
    const suffix = !state.resultSeen && state.call.exitCode !== undefined && state.call.exitCode !== null && state.call.exitCode !== 0
        ? ` (exit code ${state.call.exitCode})`
        : '';
    const message = `${state.resultProblem ?? 'the stream ended without a result'}${suffix}`;
    const kind = /\/login|auth|not logged in|sign[ -]?in/i.test(message) ? 'not-signed-in' : 'no-result';
    return new AgentError(kind, message, {
        ...stderrOptions(processHandle, state.call.id),
        final: state.call.final,
        costUsd: state.call.costUsd,
        usage: state.call.usage,
        exitCode: state.call.exitCode,
    });
}
async function runInside(request, context) {
    const adapter = adapterFor(request.cli);
    adapter.check(request);
    const command = adapter.command(request);
    const processHandle = startProcess(command, request, adapter.parentEnv);
    const state = startCall(request, adapter, command, processHandle.cwd, context);
    try {
        try {
            await processHandle.spawned;
        }
        catch (error) {
            const spawnError = error;
            // Node also reports ENOENT when the working folder is missing. That is not a missing CLI.
            const missingFolder = request.cwd !== undefined && !existsSync(request.cwd);
            const kind = spawnError.code === 'ENOENT' && !missingFolder ? 'not-installed' : 'no-result';
            const message = missingFolder
                ? `Could not start ${adapter.cli}: the folder ${request.cwd} does not exist`
                : kind === 'not-installed' ? `${adapter.cli} is not installed` : `Could not start ${adapter.cli}: ${spawnError.message}`;
            throw new AgentError(kind, message, {
                ...stderrOptions(processHandle, state.call.id),
                cause: error,
            });
        }
        state.call.status = 'running';
        emitCall(context.id, state.call, context);
        for await (const line of readLines(processHandle.stdout)) {
            let event;
            try {
                event = JSON.parse(line);
            }
            catch {
                continue;
            }
            const update = adapter.read(event, state);
            emitCall(context.id, state.call, context);
            if (update.textChanged)
                request.onText?.(state.call.text);
            try {
                request.onEvent?.(event);
            }
            catch { /* An event observer cannot interrupt the call. */ }
        }
        const outcome = await processHandle.exit;
        state.call.exitCode = outcome.code;
        if (outcome.reason === 'timeout') {
            throw new AgentError('timeout', `${adapter.cli} timed out after ${request.timeoutMs ?? 300_000} ms`, stderrOptions(processHandle, state.call.id));
        }
        if (outcome.reason === 'cancelled') {
            throw new AgentError('cancelled', `${adapter.cli} was cancelled`, stderrOptions(processHandle, state.call.id));
        }
        if (outcome.reason === 'too-large') {
            throw new AgentError('too-large', `${adapter.cli} output exceeded ${request.maxOutputBytes ?? 20 * 1024 * 1024} bytes`, {
                ...stderrOptions(processHandle, state.call.id),
                exitCode: outcome.code,
            });
        }
        if (!state.resultSucceeded)
            throw resultError(state, processHandle);
        return finishCall(state, context);
    }
    catch (error) {
        const agentError = error instanceof AgentError
            ? error
            : new AgentError('no-result', error instanceof Error ? error.message : String(error), {
                ...stderrOptions(processHandle, state.call.id),
                cause: error,
            });
        throw failCall(state, agentError, context);
    }
    finally {
        await processHandle.cleanup();
    }
}
export async function runAgent(request) {
    const context = currentRun();
    if (context)
        return runInside(request, context);
    return withRun(request.label, async () => runInside(request, currentRun()));
}
