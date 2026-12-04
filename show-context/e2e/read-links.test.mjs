import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { startServer } from '../src/server.mjs';

const sessionId = 'c5b286bf-9119-4281-b5db-125bb4d10296';
const agentId = 'a0123456789abcdef0';
const timestamp = '2026-11-30T12:00:00.000Z';

function transcript(cwd, calls, sidechain = false) {
  const records = calls.flatMap(({ id, name, input, output }) => [
    { type: 'user', message: { content: `Inspect ${id}.` } },
    { type: 'assistant', message: {
      id: `message-${id}`, usage: { input_tokens: 100 },
      content: [{ type: 'text', text: `Reading ${id}.` }, { type: 'tool_use', id, name, input }]
    } },
    { type: 'user', uuid: `result-${id}`, message: { content: [{ type: 'tool_result', tool_use_id: id, content: output }] } }
  ]);
  return records.map(record => JSON.stringify({ ...record, cwd, timestamp, isSidechain: sidechain })).join('\n');
}

// Run the generated client against the DOM methods it uses to focus and expand a read.
class ProbeElement {
  children = [];
  dataset = {};
  style = { setProperty() {} };
  classList = {
    names: new Set(),
    add(...names) { for (const name of names) this.names.add(name); },
    remove(...names) { for (const name of names) this.names.delete(name); },
    contains(name) { return this.names.has(name); }
  };
  constructor(id) { this.id = id; }
  addEventListener() {}
  setAttribute() {}
  focus() {}
  scrollIntoView() {}
  append(...children) { this.children.push(...children); }
  insertAdjacentHTML() {}
  replaceChildren(...children) { this.children = children; }
  set className(value) { this.classList.add(...value.split(' ')); }
  get innerHTML() { return this.html || ''; }
  set innerHTML(value) {
    this.html = value;
    this.children = [];
    if (this.id === 'conv') {
      for (const [, index] of value.matchAll(/data-msg="(\d+)"/g)) {
        const message = new ProbeElement();
        message.dataset.msg = index;
        this.append(message);
      }
    } else if (value.startsWith('<summary')) {
      this.append(new ProbeElement('summary'));
    }
  }
  querySelector(selector) {
    if ([".viewer-close", ".full", ".body", ".read-detail"].includes(selector)) return new ProbeElement();
    if (selector === '.focused') return this.children.find(node => node.classList.contains('focused'));
    const index = selector.match(/^\[data-msg="(\d+)"\]$/)?.[1];
    if (index != null) return this.children.find(node => node.dataset.msg === index);
    return this.children.find(node => node.id === selector);
  }
  querySelectorAll() { return []; }
}

function pageProbe(html, url) {
  const serialized = html.match(/id="show-context-data" type="application\/json">([^]*?)<\/script>/)[1];
  const client = html.match(/<script>\n([^]*?)<\/script>/)[1];
  const elements = new Map([...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => [id, new ProbeElement(id)]));
  const get = id => elements.get(id);
  get('show-context-data').textContent = serialized;
  if (get('sort')) get('sort').value = 'largest';
  const navigations = [];
  const location = new URL(url);
  location.assign = next => navigations.push(next);
  location.replace = next => navigations.push(next);
  runInNewContext(client, {
    document: {
      body: new ProbeElement(),
      documentElement: new ProbeElement(),
      createElement: id => new ProbeElement(id),
      getElementById: get,
      addEventListener() {}
    },
    location, URLSearchParams, setInterval() {}, addEventListener() {},
    requestAnimationFrame() {}, cancelAnimationFrame() {},
    history: { replaceState: (_state, _title, next) => navigations.push(next) }
  });
  return { data: JSON.parse(serialized), get, navigations };
}

function allChildren(node) {
  return node.children.flatMap(child => [child, ...allChildren(child)]);
}

test('a live read link opens the correct main message or subagent and expands the selected read', async t => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'show-context-read-links-'));
  const project = path.join(folder, 'project');
  const file = path.join(folder, `${sessionId}.jsonl`);
  const agentDir = path.join(folder, sessionId, 'subagents');
  const wanted = path.join(project, 'README.md');
  await mkdir(agentDir, { recursive: true });
  const read = (id, output) => ({ id, name: 'Read', input: { file_path: wanted }, output });
  await writeFile(file, transcript(project, [read('first', 'Earlier copy'), read('second', 'Selected main read')]));
  await writeFile(path.join(agentDir, `agent-${agentId}.jsonl`), transcript(project, [
    read('first', 'Earlier subagent copy'),
    { id: 'shell', name: 'Bash', input: { command: 'cat README.md notes.md' }, output: 'Combined read of both files' }
  ], true));
  const { server, url } = await startServer({ transcript: file, sessionId });
  t.after(() => server.close());

  async function visit(toolUseId, agent, extra = {}) {
    const target = { path: wanted, toolUseId, recordId: `result-${toolUseId}`, at: timestamp, agentId: agent, ...extra };
    const link = new URL(url);
    link.searchParams.set('theme', 'dark');
    link.searchParams.set('read', JSON.stringify(target));
    const response = await fetch(link);
    assert.equal(response.status, 200);
    return { ...pageProbe(await response.text(), link), link };
  }
  function selected(probe, text) {
    const message = probe.get('conv').querySelector('.focused');
    assert.equal(Number(message.dataset.msg), probe.data.readFocus.messageIndex);
    assert.equal(probe.get('turn-reads').hidden, false);
    const active = allChildren(probe.get('turn-reads')).filter(node => node.classList.contains('read-linked'));
    assert.equal(active.length, 1);
    assert.equal(active[0].open, true);
    assert.ok([active[0], ...allChildren(active[0])].some(node => node.innerHTML.includes(text)));
  }

  const main = await visit('second');
  selected(main, 'Selected main read');
  assert.equal(main.data.readFocus.fileRef, 'r1');
  main.get('whole-session').onclick();
  assert.ok(!main.get('conv').querySelector('.focused'));
  assert.equal(main.get('turn-reads').hidden, true);
  assert.deepEqual(main.navigations, [main.link.pathname + '?theme=dark']);

  const agent = await visit('shell', agentId);
  selected(agent, 'Combined read of both files');
  assert.equal(agent.data.agentId, agentId);
  assert.equal(agent.data.readFocus.combinedPath, wanted);
  const snapshot = new URL('snapshot', url);
  snapshot.search = agent.link.search;
  const refreshed = await (await fetch(snapshot)).json();
  assert.deepEqual(refreshed.model.readFocus, agent.data.readFocus);
  agent.get('whole-session').onclick();
  assert.deepEqual(agent.navigations, [agent.link.pathname + '?theme=dark']);

  const stale = await visit('second', undefined, { recordId: 'stale' });
  assert.equal(stale.data.readFocus, null);
  assert.ok(!stale.get('conv').querySelector('.focused'));
  assert.equal(stale.get('read-link-status').hidden, false);
  const ambiguous = await visit(undefined, undefined, { recordId: undefined });
  assert.equal(ambiguous.data.readFocus, null);
  const noAgent = await visit('first', 'missing');
  assert.equal(noAgent.data.readFocus, null);

  const workspaceParent = 'http://localhost:7788';
  const embedded = await startServer({
    transcript: file, sessionId, workspaceParent, workspaceMessage: JSON.stringify({ text: 'Inspect second.' })
  });
  t.after(() => embedded.server.close());
  const messageUrl = new URL(embedded.url);
  messageUrl.searchParams.set('message', '1');
  const messagePage = await fetch(messageUrl);
  assert.equal(messagePage.headers.get('content-security-policy'), 'frame-ancestors ' + workspaceParent);
  const exactMessage = pageProbe(await messagePage.text(), messageUrl);
  const index = exactMessage.data.messageFocus.messageIndex;
  assert.equal(exactMessage.data.conversation.find(item => item.messageIndex === index).text, 'Inspect second.');
  assert.equal(Number(exactMessage.get('conv').querySelector('.focused').dataset.msg), index);
  assert.equal(exactMessage.get('read-link-status').hidden, true);
  const embeddedAgentUrl = new URL(embedded.url);
  embeddedAgentUrl.search = agent.link.search;
  const embeddedAgent = pageProbe(await (await fetch(embeddedAgentUrl)).text(), embeddedAgentUrl);
  selected(embeddedAgent, 'Combined read of both files');
  embeddedAgent.get('whole-session').onclick();
  assert.deepEqual(embeddedAgent.navigations, [embeddedAgentUrl.pathname + '?theme=dark']);
  const staleMessageServer = await startServer({ transcript: file, sessionId, workspaceParent,
    workspaceMessage: JSON.stringify({ text: 'Inspect ', cut: true }) });
  t.after(() => staleMessageServer.server.close());
  const staleMessageUrl = new URL(staleMessageServer.url);
  staleMessageUrl.searchParams.set('message', '1');
  const staleMessage = pageProbe(await (await fetch(staleMessageUrl)).text(), staleMessageUrl);
  assert.equal(staleMessage.data.messageFocus, null);
  assert.equal(staleMessage.get('read-link-status').hidden, false);

  const proof = path.join(folder, 'read-link-proof.json');
  await writeFile(proof, JSON.stringify({
    main: main.data.readFocus, agent: agent.data.readFocus,
    staleReadNotice: !stale.get('read-link-status').hidden, ambiguousRead: ambiguous.data.readFocus,
    refreshMatches: true, returnsToWholeSession: true, embeddedParent: workspaceParent,
    embeddedMessage: exactMessage.data.messageFocus, ambiguousMessageNotice: !staleMessage.get('read-link-status').hidden
  }, null, 2));
  t.diagnostic(`Proof saved to ${proof}`);
});
