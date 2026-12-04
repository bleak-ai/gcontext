import { createHash, randomBytes } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { agentFor } from './agents/index.mjs';
import { validateAskAnswer } from './ask-answer.mjs';
import { buildAskPrompt, scopeForAsk } from './ask-prompt.mjs';
import { parseTranscript, resolveReadTarget } from './show-context.mjs';
import { renderShowContextPage } from './show-context-page.mjs';

function send(response, status, body, type = 'application/json; charset=utf-8', headers = {}) {
  response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers });
  response.end(typeof body === 'string' ? body : JSON.stringify(body));
}

async function readJson(request) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > 64 * 1024) throw new Error('Request body is too large.');
  }
  return JSON.parse(body || '{}');
}

// Polling an unchanged transcript only needs a stat. Concurrent tabs share the same read.
function liveTranscript(file, sessionId, agentId) {
  let current;
  let signature;
  let pending;
  async function read() {
    const info = await stat(file, { bigint: true });
    const next = [info.ino, info.size, info.mtimeNs].join(':');
    if (signature === next) return current;
    const source = await readFile(file, 'utf8');
    const { readTargets, ...model } = parseTranscript(source, {
      sessionId, agentId, allowUnfinishedRow: true, includeReadTargets: true
    });
    const answer = model.conversation.findLast(message => message.isAnswer);
    const revision = createHash('sha256').update(agentId || '').update('\0').update(source).digest('hex');
    current = { model, revision, answer, readTargets };
    signature = next;
    return current;
  }
  return () => {
    pending ??= read().finally(() => { pending = null; });
    return pending;
  };
}

function parseReadTarget(requestUrl) {
  try {
    const target = JSON.parse(requestUrl.searchParams.get('read'));
    if (!target || typeof target.path !== 'string' || !target.path || target.path.includes('\0')) return null;
    if (target.agentId != null && (typeof target.agentId !== 'string'
      || !/^[a-z0-9][a-z0-9_-]{0,127}$/i.test(target.agentId))) return null;
    if (target.recordId != null && typeof target.recordId !== 'string') return null;
    if (target.toolUseId != null && typeof target.toolUseId !== 'string') return null;
    if (target.at != null && !(typeof target.at === 'string' || Number.isFinite(target.at))) return null;
    return target.recordId || target.toolUseId || target.at != null ? target : null;
  } catch {
    return null;
  }
}

function messageFocus(model, param) {
  try {
    const saved = JSON.parse(param);
    if (typeof saved?.text !== 'string' || !saved.text.trim()) return null;
    const normalize = text => text.replace(/\s+/g, ' ').trim();
    const text = normalize(saved.text);
    const found = model.conversation.filter(item => item.role === 'user' &&
      (saved.cut ? normalize(item.text).startsWith(text) : normalize(item.text) === text));
    return found.length === 1 ? { messageIndex: found[0].messageIndex } : null;
  } catch {
    return null;
  }
}

export async function startServer({ transcript, sessionId, workspaceParent, workspaceMessage }) {
  if (workspaceParent) {
    const parent = new URL(workspaceParent);
    if (parent.origin !== workspaceParent || !['http:', 'https:'].includes(parent.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(parent.hostname)) throw new Error('Invalid workspace origin.');
  }
  const latest = liveTranscript(transcript, sessionId);
  const agents = new Map();
  async function agentSnapshot(agentId) {
    const parentDir = await realpath(path.dirname(transcript));
    const file = path.join(parentDir, path.basename(transcript, '.jsonl'), 'subagents', `agent-${agentId}.jsonl`);
    if (await realpath(file) !== file) throw new Error('The saved subagent transcript is unavailable.');
    if (!agents.has(agentId)) {
      if (agents.size === 3) agents.delete(agents.keys().next().value);
      agents.set(agentId, liveTranscript(file, sessionId, agentId));
    }
    return agents.get(agentId)();
  }
  // Keep previously displayed reports usable while another tab accepts a newer one.
  const displayed = new Map();
  function remember(snapshot) {
    displayed.delete(snapshot.revision);
    displayed.set(snapshot.revision, snapshot);
    if (displayed.size > 3) displayed.delete(displayed.keys().next().value);
  }
  remember(await latest());
  const token = randomBytes(32).toString('hex');
  const port = process.env.SHOW_CONTEXT_PORT ? Number(process.env.SHOW_CONTEXT_PORT) : 0;
  const idleMs = Number(process.env.SHOW_CONTEXT_IDLE_MS) || (workspaceParent ? 2 : 30) * 60 * 1000;
  let busy = false;
  let timer;
  let origin = '';
  const touch = () => {
    clearTimeout(timer);
    if (busy) return;
    timer = setTimeout(() => server.close(), idleMs);
    timer.unref();
  };
  const server = http.createServer(async (request, response) => {
    if (workspaceParent && request.headers.host !== new URL(origin).host) return send(response, 403, { error: 'Wrong host.' });
    const requestUrl = new URL(request.url, origin || 'http://127.0.0.1');
    const root = `/${token}/`;
    if (!requestUrl.pathname.startsWith(root)) return send(response, 404, { error: 'Not found.' });
    touch();
    const workspaceHeaders = workspaceParent ? {
      'content-security-policy': 'frame-ancestors ' + workspaceParent,
      'referrer-policy': 'no-referrer'
    } : {};
    if (workspaceParent && request.method === 'HEAD' && requestUrl.pathname === root)
      return send(response, 200, '', 'text/html; charset=utf-8', workspaceHeaders);
    if (request.method === 'GET' && [root, `${root}updates`, `${root}snapshot`].includes(requestUrl.pathname)) {
      try {
        const target = parseReadTarget(requestUrl);
        const agent = target?.agentId ? await agentSnapshot(target.agentId).catch(() => null) : null;
        const agentFocus = agent ? resolveReadTarget(agent.model, agent.readTargets, target) : null;
        const snapshot = agentFocus ? agent : await latest();
        const { model, revision, answer, readTargets } = snapshot;
        if (requestUrl.pathname === `${root}updates`) {
          const previous = displayed.get(requestUrl.searchParams.get('since'))?.answer;
          const hasNewAnswer = Boolean(answer && (answer.recordIndex !== previous?.recordIndex || answer.text !== previous?.text));
          return send(response, 200, { revision, hasNewAnswer });
        }
        remember(snapshot);
        const display = requestUrl.searchParams.has('read') ? {
          ...model,
          readFocus: target && !target.agentId ? resolveReadTarget(model, readTargets, target) : agentFocus,
          agentId: agentFocus ? target.agentId : null
        } : workspaceParent && requestUrl.searchParams.has('message') ? {
          ...model, messageFocus: messageFocus(model, workspaceMessage)
        } : model;
        if (requestUrl.pathname === `${root}snapshot`) return send(response, 200, { revision, model: display });
        return send(response, 200, renderShowContextPage(display, { live: true, revision, workspaceParent }), 'text/html; charset=utf-8',
          workspaceHeaders);
      } catch {
        return send(response, 503, { error: 'The session transcript is unavailable. Try again in a moment.' });
      }
    }
    if (request.method !== 'POST' || requestUrl.pathname !== `${root}ask`) {
      return send(response, 404, { error: 'Not found.' });
    }
    if (request.headers.origin !== origin) return send(response, 403, { error: 'Origin is not allowed.' });
    if (!String(request.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
      return send(response, 415, { error: 'Content-Type must be application/json.' });
    }
    if (busy) return send(response, 409, { error: 'An ask is already running.' });
    busy = true;
    clearTimeout(timer);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 180_000);
    response.on('close', () => {
      if (!response.writableEnded) controller.abort();
    });
    try {
      const body = await readJson(request);
      if (!['text', 'tool'].includes(body.kind) || typeof body.question !== 'string') {
        return send(response, 400, { error: 'Ask request is invalid.' });
      }
      const snapshot = body.revision == null ? await latest() : displayed.get(body.revision);
      if (!snapshot) return send(response, 409, { error: 'This report is out of date. Refresh the page and select the passage again.' });
      const scoped = scopeForAsk(snapshot.model, body);
      const prompt = buildAskPrompt(scoped, body);
      const result = await agentFor().ask({
        prompt,
        signal: controller.signal
      });
      const answer = validateAskAnswer(result.result, scoped, {
        costUsd: result.totalCostUsd,
        durationMs: result.durationMs
      });
      if (!response.destroyed) send(response, 200, answer);
    } catch (error) {
      const message = error.name === 'AbortError'
        ? 'Claude did not finish within three minutes. Try again.'
        : String(error.message || error);
      if (!response.destroyed) send(response, 500, { error: message });
    } finally {
      clearTimeout(timeout);
      busy = false;
      touch();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  const address = server.address();
  origin = `http://127.0.0.1:${address.port}`;
  touch();
  return { server, url: `${origin}/${token}/` };
}
