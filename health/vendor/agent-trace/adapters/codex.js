import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { AgentError } from '../errors.js';
const PARENT_ENV = ['CODEX_SESSION_ID', 'CODEX_THREAD_ID', 'CODEX_TOOL_CALL_ID'];
const TOOL_TYPES = new Set(['command_execution', 'file_change', 'mcp_tool_call', 'web_search']);
function object(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value)
        ? value
        : undefined;
}
function text(value) {
    return typeof value === 'string' ? value : undefined;
}
function number(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
function readUsage(value) {
    const usage = object(value);
    if (!usage)
        return undefined;
    const input = number(usage.input_tokens);
    const output = number(usage.output_tokens);
    if (input === undefined || output === undefined)
        return undefined;
    const cacheRead = number(usage.cached_input_tokens);
    const cacheWrite = number(usage.cache_write_input_tokens);
    const reasoning = number(usage.reasoning_output_tokens);
    return {
        input,
        output,
        ...(cacheRead === undefined ? {} : { cacheRead }),
        ...(cacheWrite === undefined ? {} : { cacheWrite }),
        ...(reasoning === undefined ? {} : { reasoning }),
    };
}
function readTool(item, state) {
    const type = text(item.type);
    if (!type || !TOOL_TYPES.has(type))
        return;
    const id = text(item.id) ?? `${type}:${state.call.tools.length}`;
    const { id: _id, type: _type, output, aggregated_output, exit_code, result, error, ...input } = item;
    let toolOutput = output;
    let isError;
    if (type === 'command_execution' && (aggregated_output !== undefined || exit_code !== undefined)) {
        toolOutput = {
            ...(aggregated_output === undefined ? {} : { aggregated_output }),
            ...(exit_code === undefined ? {} : { exit_code }),
        };
        if (typeof exit_code === 'number')
            isError = exit_code !== 0;
    }
    else if (type === 'mcp_tool_call') {
        if (error !== undefined) {
            toolOutput = error;
            isError = true;
        }
        else if (result !== undefined) {
            toolOutput = result;
            isError = false;
        }
    }
    const tool = {
        name: type,
        input,
        ...(toolOutput === undefined ? {} : { output: toolOutput }),
        ...(isError === undefined ? {} : { isError }),
    };
    state.toolIndexes ??= new Map();
    const index = state.toolIndexes.get(id);
    if (index === undefined) {
        state.toolIndexes.set(id, state.call.tools.length);
        state.call.tools.push(tool);
    }
    else {
        state.call.tools[index] = tool;
    }
}
export const codexAdapter = {
    cli: 'codex',
    parentEnv: PARENT_ENV,
    supports: { system: 'config', model: true, effort: true, cost: false },
    check(request) {
        if (Array.isArray(request.tools))
            throw new AgentError('unsupported', 'Codex does not support the tools option');
        if (request.permissionMode !== undefined)
            throw new AgentError('unsupported', 'Codex does not support the permissionMode option');
        if (request.safe !== undefined)
            throw new AgentError('unsupported', 'Codex does not support the safe option');
        if (request.session !== undefined)
            throw new AgentError('unsupported', 'Codex does not support the session option');
    },
    command(request) {
        const configured = request.bin ?? process.env.AGENT_TRACE_CODEX_BIN ?? 'codex';
        const bin = configured.includes('/') ? resolve(configured) : configured;
        const args = ['exec', '--json', '--ephemeral', '--skip-git-repo-check', '-s', request.sandbox ?? 'read-only'];
        const cleanupFiles = [];
        if (request.isolate !== false)
            args.push('--ignore-user-config', '--ignore-rules');
        if (request.model !== undefined)
            args.push('-m', request.model);
        if (request.effort !== undefined)
            args.push('-c', `model_reasoning_effort=${request.effort}`);
        if (request.system !== undefined)
            args.push('-c', `developer_instructions=${JSON.stringify(request.system)}`);
        if (request.jsonSchema !== undefined) {
            const schemaPath = join(tmpdir(), `agent-trace-schema-${randomUUID()}.json`);
            writeFileSync(schemaPath, JSON.stringify(request.jsonSchema), { flag: 'wx', mode: 0o600 });
            args.push('--output-schema', schemaPath);
            cleanupFiles.push(schemaPath);
        }
        if (request.extraArgs !== undefined)
            args.push(...request.extraArgs);
        args.push('-');
        return { bin, args, stdin: request.input, ...(cleanupFiles.length ? { cleanupFiles } : {}) };
    },
    read(value, state) {
        const event = object(value);
        if (!event)
            return { textChanged: false };
        state.call.raw.push(value);
        const item = object(event.item);
        if (item)
            readTool(item, state);
        let textChanged = false;
        if ((event.type === 'item.completed' || event.type === 'item.updated') && item?.type === 'agent_message') {
            const answer = text(item.text);
            if (answer !== undefined) {
                state.call.text = answer;
                if (state.call.timing.firstTextMs === undefined) {
                    state.call.timing.firstTextMs = Date.now() - Date.parse(state.call.timing.startedAt);
                }
                textChanged = true;
            }
        }
        else if (event.type === 'turn.completed') {
            state.call.final = event;
            state.resultSeen = true;
            state.resultSucceeded = true;
            if (state.expectsStructured) {
                try {
                    state.call.structured = JSON.parse(state.call.text);
                }
                catch { /* Keep the answer text. */ }
            }
            state.call.usage = readUsage(event.usage);
        }
        else if (event.type === 'turn.failed') {
            state.call.final = event;
            state.resultSeen = true;
            state.resultProblem = text(object(event.error)?.message) ?? 'the turn failed';
            state.call.usage = readUsage(event.usage);
        }
        else if (event.type === 'error') {
            state.resultSeen = true;
            state.resultProblem = text(event.message) ?? 'codex reported an error';
        }
        return { textChanged };
    },
};
