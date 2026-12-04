#!/usr/bin/env node
import { appendFile } from 'node:fs/promises';
import http from 'node:http';

const logFile = process.env.SHOW_CONTEXT_FAKE_API_LOG;
const files = {
  one: process.env.SHOW_CONTEXT_FAKE_ONE,
  schema: process.env.SHOW_CONTEXT_FAKE_SCHEMA,
  routes: process.env.SHOW_CONTEXT_FAKE_ROUTES,
  config: process.env.SHOW_CONTEXT_FAKE_CONFIG,
  long: process.env.SHOW_CONTEXT_FAKE_LONG
};
let sequence = 0;

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(block => block?.text || JSON.stringify(block)).join(' ');
}

function promptOf(body) {
  for (let index = body.messages.length - 1; index >= 0; index -= 1) {
    const message = body.messages[index];
    if (message.role !== 'user') continue;
    const blocks = Array.isArray(message.content) ? message.content : [];
    if (blocks.some(block => block?.type === 'tool_result')) continue;
    return textOf(message.content);
  }
  return '';
}

function hasToolResult(body) {
  for (let index = body.messages.length - 1; index >= 0; index -= 1) {
    const message = body.messages[index];
    if (message.role === 'system') continue;
    return message.role === 'user' && Array.isArray(message.content)
      && message.content.some(block => block?.type === 'tool_result');
  }
  return false;
}

function hasTool(body, name) {
  return body.tools?.some(tool => tool.name === name) === true;
}

function usage(inputTokens) {
  return {
    input_tokens: inputTokens,
    output_tokens: 12,
    cache_read_input_tokens: 0,
    cache_creation_input_tokens: 0
  };
}

function responseFor(body) {
  const prompt = promptOf(body);
  const mark = prompt.match(/#(\d+)\s*$/)?.[1];
  const suffix = mark ? ` answer ${mark}.` : '';
  const afterTool = hasToolResult(body);
  if (/SUBAGENT ONLY/.test(prompt)) {
    return { content: [{ type: 'text', text: 'Subagent answer.' }], stop: 'end_turn', tokens: 1800 };
  }
  if (afterTool) {
    const tokens = /READ SEVERAL/.test(prompt) ? 9200 : /LONG READ/.test(prompt) ? 14500 : 6100;
    return { content: [{ type: 'text', text: `Answer after reading the requested source.${suffix}` }], stop: 'end_turn', tokens };
  }
  if (/READ SEVERAL/.test(prompt) && hasTool(body, 'Read')) {
    return {
      content: [
        { type: 'tool_use', id: `toolu_schema_${sequence}`, name: 'Read', input: { file_path: files.schema } },
        { type: 'tool_use', id: `toolu_routes_${sequence}`, name: 'Read', input: { file_path: files.routes } },
        { type: 'tool_use', id: `toolu_config_${sequence}`, name: 'Read', input: { file_path: files.config } }
      ],
      stop: 'tool_use', tokens: 1000
    };
  }
  if (/READ ONE/.test(prompt) && hasTool(body, 'Read')) {
    return {
      content: [{ type: 'tool_use', id: `toolu_one_${sequence}`, name: 'Read', input: { file_path: files.one } }],
      stop: 'tool_use', tokens: 1000
    };
  }
  if (/LONG READ/.test(prompt) && hasTool(body, 'Read')) {
    return {
      content: [{ type: 'tool_use', id: `toolu_long_${sequence}`, name: 'Read', input: { file_path: files.long } }],
      stop: 'tool_use', tokens: 1000
    };
  }
  if (/GREP/.test(prompt) && hasTool(body, 'Grep')) {
    return {
      content: [{ type: 'tool_use', id: `toolu_grep_${sequence}`, name: 'Grep', input: { pattern: 'alder', path: files.routes } }],
      stop: 'tool_use', tokens: 1000
    };
  }
  if (/AGENT/.test(prompt) && hasTool(body, 'Agent')) {
    return {
      content: [{
        type: 'tool_use', id: `toolu_agent_${sequence}`, name: 'Agent',
        input: { description: 'Read in a subagent', prompt: 'SUBAGENT ONLY', subagent_type: 'general-purpose' }
      }],
      stop: 'tool_use', tokens: 1000
    };
  }
  if (/REJECT TOOL/.test(prompt) && hasTool(body, 'Write')) {
    return {
      content: [{ type: 'tool_use', id: `toolu_reject_${sequence}`, name: 'Write', input: { file_path: `${files.one}.write`, content: 'blocked' } }],
      stop: 'tool_use', tokens: 1000
    };
  }
  return { content: [{ type: 'text', text: `Plain answer from the fake API.${suffix}` }], stop: 'end_turn', tokens: 1000 };
}

function event(response, type, value) {
  response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...value })}\n\n`);
}

async function sendMessage(response, body, slow) {
  const selected = responseFor(body);
  const message = {
    id: `msg_${sequence}`,
    type: 'message',
    role: 'assistant',
    model: body.model || 'claude-test',
    content: [],
    stop_reason: null,
    stop_sequence: null,
    usage: usage(selected.tokens)
  };
  if (!body.stream) {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ ...message, content: selected.content, stop_reason: selected.stop }));
    return;
  }
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  event(response, 'message_start', { message });
  for (const [index, block] of selected.content.entries()) {
    const start = block.type === 'text' ? { type: 'text', text: '' } : { ...block, input: {} };
    event(response, 'content_block_start', { index, content_block: start });
    if (block.type === 'text') {
      const first = slow ? 'Started.\n\nThen ' : block.text;
      event(response, 'content_block_delta', { index, delta: { type: 'text_delta', text: first } });
      if (slow) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        event(response, 'content_block_delta', { index, delta: { type: 'text_delta', text: block.text } });
      }
    } else {
      event(response, 'content_block_delta', {
        index,
        delta: { type: 'input_json_delta', partial_json: JSON.stringify(block.input) }
      });
    }
    event(response, 'content_block_stop', { index });
  }
  event(response, 'message_delta', {
    delta: { stop_reason: selected.stop, stop_sequence: null },
    usage: { output_tokens: 12 }
  });
  event(response, 'message_stop', {});
  response.end();
}

const server = http.createServer(async (request, response) => {
  let raw = '';
  for await (const chunk of request) raw += chunk;
  if (request.url?.includes('count_tokens')) {
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ input_tokens: 1000 }));
    return;
  }
  if (!request.url?.startsWith('/v1/messages')) {
    response.writeHead(404);
    response.end();
    return;
  }
  sequence += 1;
  const body = JSON.parse(raw);
  if (logFile) await appendFile(logFile, `${JSON.stringify(body)}\n`);
  const prompt = promptOf(body);
  // A failed turn has no answer, so its prompt and the next one share one message.
  if (/API ERROR\s*$/.test(prompt)) {
    response.writeHead(400, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: 'fake API error' } }));
    return;
  }
  if (/SUBAGENT ONLY/.test(prompt)) await new Promise(resolve => setTimeout(resolve, 1500));
  await sendMessage(response, body, /SLOW STREAM/.test(prompt));
});

server.listen(0, '127.0.0.1', () => {
  const address = server.address();
  process.stdout.write(`${JSON.stringify({ port: address.port })}\n`);
});

for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
