import { resolve } from 'node:path';
import { AgentError } from '../errors.js';
const PARENT_ENV = [
    'CLAUDECODE',
    'CLAUDE_CODE_SESSION_ID',
    'CLAUDE_CODE_CHILD_SESSION',
    'CLAUDE_PID',
    'CLAUDE_CODE_ENTRYPOINT',
    'CLAUDE_CODE_MESSAGING_SOCKET',
    'CLAUDE_CODE_MESSAGING_TOKEN',
    'CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS',
    'CLAUDE_CODE_SESSION_ATTENDED',
];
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
function readModel(event, state) {
    if (event.type === 'assistant') {
        const model = text(object(event.message)?.model);
        if (model)
            state.call.model.used = model;
    }
    if (event.type === 'stream_event') {
        const inner = object(event.event);
        if (inner?.type === 'message_start') {
            const model = text(object(inner.message)?.model);
            if (model)
                state.call.model.used = model;
        }
    }
}
function addTool(id, name, input, state) {
    state.toolIndexes ??= new Map();
    if (state.toolIndexes.has(id))
        return;
    state.toolIndexes.set(id, state.call.tools.length);
    state.call.tools.push({ name, input });
}
function readTools(event, state) {
    if (event.type === 'assistant') {
        const content = object(event.message)?.content;
        if (Array.isArray(content)) {
            for (const block of content) {
                const item = object(block);
                if (item?.type === 'tool_use') {
                    addTool(text(item.id) ?? `${state.call.tools.length}`, text(item.name) ?? 'unknown', item.input, state);
                }
            }
        }
    }
    if (event.type === 'user') {
        const content = object(event.message)?.content;
        if (Array.isArray(content)) {
            for (const block of content) {
                const item = object(block);
                if (item?.type !== 'tool_result')
                    continue;
                const index = state.toolIndexes?.get(text(item.tool_use_id) ?? '');
                if (index === undefined)
                    continue;
                const tool = state.call.tools[index];
                if (item.content !== undefined)
                    tool.output = item.content;
                if (typeof item.is_error === 'boolean')
                    tool.isError = item.is_error;
            }
        }
    }
    if (event.type !== 'stream_event')
        return;
    const inner = object(event.event);
    if (!inner)
        return;
    if (inner.type === 'content_block_start') {
        const block = object(inner.content_block);
        if (block?.type === 'tool_use') {
            const id = text(block.id) ?? `${state.call.tools.length}`;
            addTool(id, text(block.name) ?? 'unknown', block.input ?? {}, state);
            state.partialToolJson ??= new Map();
            state.partialToolJson.set(id, '');
        }
    }
    const delta = object(inner.delta);
    if (delta?.type === 'input_json_delta' && typeof delta.partial_json === 'string' && state.partialToolJson?.size) {
        const id = [...state.partialToolJson.keys()].at(-1);
        if (id)
            state.partialToolJson.set(id, `${state.partialToolJson.get(id) ?? ''}${delta.partial_json}`);
    }
    if (inner.type === 'content_block_stop' && state.partialToolJson?.size) {
        const id = [...state.partialToolJson.keys()].at(-1);
        const json = id ? state.partialToolJson.get(id) : undefined;
        const index = id ? state.toolIndexes?.get(id) ?? -1 : -1;
        if (json && index >= 0) {
            try {
                state.call.tools[index].input = JSON.parse(json);
            }
            catch {
                state.call.tools[index].input = json;
            }
            state.partialToolJson.delete(id);
        }
    }
}
function usageFrom(value) {
    const usage = object(value);
    if (!usage)
        return undefined;
    const input = number(usage.input_tokens);
    const output = number(usage.output_tokens);
    if (input === undefined || output === undefined)
        return undefined;
    const cacheRead = number(usage.cache_read_input_tokens);
    const cacheWrite = number(usage.cache_creation_input_tokens);
    return {
        input,
        output,
        ...(cacheRead === undefined ? {} : { cacheRead }),
        ...(cacheWrite === undefined ? {} : { cacheWrite }),
    };
}
function rawEvent(event, mode) {
    if (mode === 'full')
        return event;
    if (event.type === 'rate_limit_event')
        return undefined;
    if (event.type !== 'system' || event.subtype !== 'init')
        return event;
    const trimmed = {};
    for (const key of ['type', 'subtype', 'model', 'claude_code_version', 'tools']) {
        if (event[key] !== undefined)
            trimmed[key] = event[key];
    }
    if (Array.isArray(event.mcp_servers)) {
        trimmed.mcp_servers = event.mcp_servers.map((server) => {
            const entry = object(server);
            return entry ? text(entry.name) ?? '' : String(server);
        }).filter(Boolean);
    }
    return trimmed;
}
export const claudeAdapter = {
    cli: 'claude',
    parentEnv: PARENT_ENV,
    supports: { system: 'flag', model: true, effort: true, cost: true },
    check(request) {
        if (request.sandbox !== undefined)
            throw new AgentError('unsupported', 'Claude does not support the sandbox option');
        if (request.session !== undefined && !request.session.id)
            throw new AgentError('unsupported', 'A Claude session needs an id');
    },
    command(request) {
        const configured = request.bin ?? process.env.AGENT_TRACE_CLAUDE_BIN ?? 'claude';
        const bin = configured.includes('/') ? resolve(configured) : configured;
        const args = [
            '-p',
            '--output-format', 'stream-json',
            '--verbose',
            '--include-partial-messages',
        ];
        // Without a session the call leaves no transcript. A session keeps one so a later call can resume it.
        if (request.session === undefined)
            args.push('--no-session-persistence');
        if (request.model !== undefined)
            args.push('--model', request.model);
        if (request.effort !== undefined)
            args.push('--effort', request.effort);
        if (request.system !== undefined)
            args.push('--system-prompt', request.system);
        const tools = request.tools ?? 'none';
        if (tools !== 'default')
            args.push('--tools', tools === 'none' ? '' : tools.join(','));
        if (request.safe !== false)
            args.push('--safe-mode', '--strict-mcp-config');
        if (request.permissionMode !== undefined)
            args.push('--permission-mode', request.permissionMode);
        if (request.jsonSchema !== undefined)
            args.push('--json-schema', JSON.stringify(request.jsonSchema));
        if (request.extraArgs !== undefined)
            args.push(...request.extraArgs);
        if (request.session !== undefined)
            args.push(request.session.resume ? '--resume' : '--session-id', request.session.id);
        return { bin, args, stdin: request.input };
    },
    read(value, state) {
        const event = object(value);
        if (!event)
            return { textChanged: false };
        const raw = rawEvent(event, state.raw);
        if (raw !== undefined)
            state.call.raw.push(raw);
        readModel(event, state);
        readTools(event, state);
        let textChanged = false;
        if (event.type === 'stream_event') {
            const inner = object(event.event);
            // A new assistant message starts its text from zero. Only the result event gives the final answer.
            if (inner?.type === 'message_start' && state.call.text) {
                state.call.text = '';
                textChanged = true;
            }
            const delta = object(inner?.delta);
            if (delta?.type === 'text_delta') {
                state.call.text += text(delta.text) ?? '';
                if (state.call.timing.firstTextMs === undefined) {
                    state.call.timing.firstTextMs = Date.now() - Date.parse(state.call.timing.startedAt);
                }
                textChanged = true;
            }
        }
        else if (event.type === 'result') {
            state.call.final = event;
            state.resultSeen = true;
            const result = text(event.result) ?? '';
            const subtype = text(event.subtype);
            const errors = Array.isArray(event.errors) ? event.errors.map(String).join('; ') : '';
            if (event.is_error === true || (subtype !== undefined && subtype !== 'success')) {
                state.resultProblem = result.trim() || errors || `the result reported an error (${subtype ?? 'no details'})`;
            }
            else if (!result.trim()) {
                state.resultProblem = 'the result had no text';
            }
            else {
                state.resultSucceeded = true;
                state.call.text = result;
                if (event.structured_output !== undefined)
                    state.call.structured = event.structured_output;
            }
            state.call.usage = usageFrom(event.usage);
            const cost = number(event.total_cost_usd);
            if (cost !== undefined)
                state.call.costUsd = cost;
            const turns = number(event.num_turns);
            if (turns !== undefined)
                state.call.turns = turns;
            const cliMs = number(event.duration_ms);
            if (cliMs !== undefined)
                state.call.timing.cliMs = cliMs;
        }
        return { textChanged };
    },
};
