import assert from 'node:assert/strict';
import { appendFile, chmod, mkdir, mkdtemp, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import os from 'node:os';
import path from 'node:path';

const repo = path.resolve(import.meta.dirname, '..');
const cli = path.join(repo, 'bin/show-context.mjs');
const now = 1_800_000_000_000;
const line = value => `${JSON.stringify(value)}\n`;

function assistant(id, content, usage, timestamp, extra = {}) {
  return { type: 'assistant', timestamp, isSidechain: false, ...extra,
    message: { id, role: 'assistant', content, ...(usage == null ? {} : { usage: { input_tokens: usage } }) } };
}

function turn(options = {}) {
  const answer = options.answer || 'Final visible answer.';
  const since = options.since || now;
  const rows = [assistant('old', [{ type: 'text', text: options.oldAnswer || 'Earlier answer.' }], 50, since - 20),
    { type: 'user', timestamp: since, isSidechain: false, message: { role: 'user', content: 'Inspect sources.' } },
    ...(options.before || []), assistant('call', options.calls || [], options.callUsage ?? 100, since + 10),
    { type: 'user', timestamp: since + 15, isSidechain: false, message: { role: 'user', content: options.results || [] } },
    ...(options.middle || []), ...(options.compact || []),
    assistant('final', [{ type: 'text', text: answer }], options.finalUsage ?? 300, since + 20)];
  return { source: rows.map(line).join(''), since, answer };
}

async function runCli(args, options = {}) {
  return await new Promise((resolve, reject) => {
    const child = spawn(options.node || process.execPath, [cli, ...args], {
      cwd: repo, env: { ...process.env, ...options.env }, stdio: ['pipe', 'pipe', 'pipe']
    });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', reject);
    child.once('close', code => resolve({ code, stdout, stderr }));
    child.stdin.end(options.input || '');
  });
}

test('latest-answer link and live refresh follow completed answers while an older report stays usable', async () => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'show-context-refresh-'));
  const transcript = path.join(temp, 'session.jsonl');
  await writeFile(transcript, turn().source);
  const result = await runCli(['--transcript', transcript, '--latest', '--no-file', '--no-open', '--json'], {
    env: { SHOW_CONTEXT_IDLE_MS: '10000', SHOW_CONTEXT_CLAUDE_BIN: path.join(repo, 'e2e/fixtures/fake-claude.mjs') }
  });
  assert.equal(result.code, 0, result.stdout);
  const url = new URL(JSON.parse(result.stdout).url);
  assert.equal(url.hash, '#latest');
  const snapshotUrl = new URL('snapshot', url);
  assert.equal((await fetch(new URL('/snapshot', url))).status, 404);
  const initial = await (await fetch(snapshotUrl)).json();
  const updates = () => fetch(new URL('updates?since=' + initial.revision, url)).then(response => response.json());
  assert.equal((await updates()).hasNewAnswer, false);
  await appendFile(transcript, line({ type: 'user', message: { content: 'What happened next?' } }));
  const interrupted = assistant('unfinished', [{ type: 'text', text: 'Still working...' }], 350, now + 70);
  interrupted.message.stop_reason = null;
  await appendFile(transcript, line(interrupted));
  assert.equal((await updates()).hasNewAnswer, false);
  const next = line(assistant('second', [{ type: 'text', text: 'The second answer.' }], 400, now + 100));
  await appendFile(transcript, next.slice(0, 23));
  assert.equal((await updates()).hasNewAnswer, false);
  await appendFile(transcript, next.slice(23));
  const notice = await updates();
  assert.equal(notice.hasNewAnswer, true);
  const latest = await (await fetch(snapshotUrl)).json();
  assert.equal(latest.revision, notice.revision);
  assert.notEqual(initial.revision, latest.revision);
  assert.equal(latest.model.conversation.at(-1).text, 'The second answer.');
  assert.match(await (await fetch(url)).text(), /The second answer/);
  const ask = revision => fetch(new URL('ask', url), {
    method: 'POST', headers: { origin: url.origin, 'content-type': 'application/json' },
    body: JSON.stringify({ revision, kind: 'text', question: 'Where?', text: 'Final visible answer.',
      messageIndex: initial.model.conversation.at(-1).messageIndex })
  });
  assert.equal((await ask('out-of-date')).status, 409);
  assert.equal((await ask(initial.revision)).status, 200);
  const local = path.join(import.meta.dirname, '.local');
  await mkdir(local, { recursive: true });
  await writeFile(path.join(local, 'live-refresh.json'), JSON.stringify({
    openingView: url.hash, before: initial.model.conversation.at(-1).text,
    after: latest.model.conversation.at(-1).text, newAnswerAvailable: notice.hasNewAnswer
  }, null, 2) + '\n');
});

async function lastTurn(fixture, options = {}) {
  const temp = options.temp || await mkdtemp(path.join(os.tmpdir(), 'show-context-last-'));
  const file = options.file || path.join(temp, 'session.jsonl');
  if (!options.noWrite) await writeFile(file, fixture.source);
  const result = await runCli(['--last-turn', '--transcript', file], {
    input: JSON.stringify({ since: fixture.since, answer: fixture.answer }),
    env: { SHOW_CONTEXT_SETTLE_MS: options.settle || '100', ...options.env }
  });
  return { ...result, json: result.code === 0 ? JSON.parse(result.stdout) : null };
}

test('last-turn follows one complete turn and ignores stale or incomplete answers', async () => {
  for (const halfWritten of [false, true]) {
    const fixture = turn();
    const temp = await mkdtemp(path.join(os.tmpdir(), 'show-context-settle-'));
    const file = path.join(temp, 'session.jsonl');
    const cut = halfWritten ? fixture.source.length - 12 : fixture.source.lastIndexOf('\n', fixture.source.length - 2) + 1;
    await writeFile(file, fixture.source.slice(0, cut));
    const pending = lastTurn(fixture, { temp, file, noWrite: true, settle: '1000' });
    setTimeout(() => appendFile(file, fixture.source.slice(cut)).catch(() => {}), 250);
    assert.equal((await pending).json.complete, true);
  }
  const absent = turn({ answer: 'Missing answer.' });
  absent.source = absent.source.replace('Missing answer.', 'Different answer.');
  assert.deepEqual((await lastTurn(absent)).json, { complete: false });
  const stale = turn({ oldAnswer: 'Repeated answer.' }); stale.answer = 'Repeated answer.';
  assert.deepEqual((await lastTurn(stale)).json, { complete: false });
  const side = turn();
  side.source = side.source.split('\n').slice(0, -2).join('\n') + '\n'
    + line(assistant('side', [{ type: 'text', text: 'Side answer.' }], 300, now + 20, { isSidechain: true }));
  side.answer = 'Side answer.';
  assert.deepEqual((await lastTurn(side)).json, { complete: false });

  const homeFile = path.join(os.homedir(), 'invented', 'alder.txt');
  const absolute = { type: 'tool_use', id: 'absolute', name: 'Read', input: { file_path: homeFile } };
  const tilde = { type: 'tool_use', id: 'tilde', name: 'Bash', input: { command: 'cat ~/invented/alder.txt' } };
  const steps = turn({ calls: [absolute], results: [{ type: 'tool_result', tool_use_id: 'absolute', content: 'Alder.' }],
    middle: [assistant('next', [tilde], 140, now + 16), { type: 'user', timestamp: now + 17,
      message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tilde', content: 'Alder.' }] } }], finalUsage: 200 });
  assert.deepEqual((await lastTurn(steps)).json, {
    complete: true, sources: 1, partial: false, tokens: 100, biggest: { name: 'alder.txt', tokens: 100 }
  });
  const saved = '/invented/cache/result.txt';
  const savedFlow = turn({ before: [assistant('search', [{ type: 'tool_use', id: 'search', name: 'Bash',
    input: { command: 'rg alder', description: 'Find alder' } }], 100, now + 1),
  { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'search', content: `Output too large. Full output saved to: ${saved}` }] } }],
  calls: [{ type: 'tool_use', id: 'saved', name: 'Read', input: { file_path: saved } }], callUsage: 130,
  results: [{ type: 'tool_result', tool_use_id: 'saved', content: 'One alder.' }], finalUsage: 200 });
  assert.deepEqual((await lastTurn(savedFlow)).json, {
    complete: true, sources: 1, partial: false, tokens: 100, biggest: { name: 'Find alder', tokens: 100 }
  });
  const shell = turn({ calls: [{ type: 'tool_use', id: 'shell', name: 'Bash', input: { command: 'cat /invented/one /invented/two' } }],
    results: [{ type: 'tool_result', tool_use_id: 'shell', content: 'one\ntwo' }], finalUsage: 500 });
  assert.deepEqual((await lastTurn(shell)).json, {
    complete: true, sources: 2, partial: false, tokens: 400, biggest: { name: '2 files', tokens: 400 }
  });
  const read = [{ type: 'tool_use', id: 'read', name: 'Read', input: { file_path: '/invented/data.txt' } }];
  const results = [{ type: 'tool_result', tool_use_id: 'read', content: 'data' }];
  assert.equal((await lastTurn(turn({ calls: read, results, compact: [{ type: 'system', subtype: 'compact_boundary' }] }))).json.tokens, null);
  assert.equal((await lastTurn(turn({ calls: read, results, finalUsage: 80 }))).json.tokens, null);
  assert.equal((await lastTurn(turn({ calls: [{ type: 'tool_use', id: 'agent', name: 'Agent', input: {} }] }))).json.partial, true);
  const notified = turn({ calls: [] });
  const notification = { type: 'user', timestamp: notified.since + 1, origin: { kind: 'task-notification' }, message: { role: 'user', content: '<task-notification>done</task-notification>' } };
  const rows = notified.source.trim().split('\n'); rows.splice(1, 0, JSON.stringify(notification));
  assert.equal((await lastTurn({ ...notified, source: `${rows.join('\n')}\n` })).json.partial, true);
  const unsafe = '\u001b[31malder.txt';
  const clean = await lastTurn(turn({ calls: [{ type: 'tool_use', id: 'clean', name: 'Read', input: { file_path: `/invented/${unsafe}` } }],
    results: [{ type: 'tool_result', tool_use_id: 'clean', content: 'data' }] }));
  assert.equal(clean.json.biggest.name, 'alder.txt');
});

async function opener(platform, behavior) {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'show-context-open-'));
  const bin = path.join(temp, 'bin'); await mkdir(bin);
  const preload = path.join(temp, 'platform.mjs');
  await writeFile(preload, `Object.defineProperty(process, 'platform', { value: ${JSON.stringify(platform)} });\n`);
  const command = platform === 'darwin' ? 'open' : platform === 'win32' ? 'rundll32' : 'xdg-open';
  if (behavior !== 'missing') {
    const file = path.join(bin, command);
    await writeFile(file, `#!/bin/sh\n${behavior === 'fail' ? 'exit 7' : behavior === 'block' ? '/bin/sleep 5' : 'exit 0'}\n`);
    await chmod(file, 0o700);
  }
  const transcript = path.join(temp, 'session.jsonl'); const output = path.join(temp, 'report.html');
  await writeFile(transcript, turn().source);
  const started = Date.now();
  const result = await runCli(['--transcript', transcript, '--static'], {
    env: { PATH: bin, SHOW_CONTEXT_OUT: output, NODE_OPTIONS: `--import=${preload}` }
  });
  return { ...result, elapsed: Date.now() - started, output };
}

test('openers cover each platform, fallback, and a blocking program', async () => {
  for (const platform of ['darwin', 'linux', 'win32']) {
    const result = await opener(platform, 'success');
    assert.equal(result.code, 0);
    assert.doesNotMatch(result.stdout, /no browser opened/);
  }
  for (const behavior of ['missing', 'fail']) {
    const result = await opener('linux', behavior);
    assert.equal(result.code, 0);
    assert.ok(result.stdout.endsWith(`show-context: no browser opened. Open this: ${result.output}\n`), result.stdout);
  }
  const blocked = await opener('linux', 'block');
  assert.equal(blocked.code, 0);
  assert.ok(blocked.elapsed < 3000, `blocking opener took ${blocked.elapsed} ms`);
});

test('session selection, file control, JSON, and Node 18 form one CLI contract', async t => {
  const temp = await mkdtemp(path.join(os.tmpdir(), 'show-context-select-'));
  const config = path.join(temp, 'config'); const project = path.join(config, 'projects', 'one');
  await mkdir(project, { recursive: true });
  const fixture = turn(); const transcript = path.join(project, 'unique-session.jsonl');
  await writeFile(transcript, fixture.source);
  const input = JSON.stringify({ since: fixture.since, answer: fixture.answer });
  assert.equal((await runCli(['--last-turn', '--transcript', transcript], { input })).code, 0);
  assert.equal((await runCli(['--last-turn', 'unique'], { input, env: { CLAUDE_CONFIG_DIR: config } })).code, 0);
  const output = path.join(temp, 'must-not-exist', 'report.html');
  const noFile = await runCli(['--transcript', transcript, '--no-file', '--no-open', '--json'], {
    env: { SHOW_CONTEXT_OUT: output, SHOW_CONTEXT_IDLE_MS: '10' }
  });
  assert.deepEqual(Object.keys(JSON.parse(noFile.stdout)).sort(), ['opened', 'url']);
  assert.equal(JSON.parse(noFile.stdout).opened, false);
  await assert.rejects(stat(path.dirname(output)));
  const json = await runCli(['--transcript', transcript, '--static', '--no-open', '--json'], { env: { SHOW_CONTEXT_OUT: output } });
  assert.equal(json.stdout, `${JSON.stringify({ url: output, opened: false })}\n`);
  const versions = path.join(os.homedir(), '.nvm/versions/node'); let entries = [];
  try { entries = await readdir(versions); } catch {}
  const name = entries.sort().find(entry => /^v18(?:\.|$)/.test(entry));
  if (!name) return t.diagnostic('Node 18 is not installed. The Node 18 check was skipped.');
  const old = await runCli(['--not-a-real-flag'], { node: path.join(versions, name, 'bin/node') });
  assert.equal(old.stdout, `show-context: Node.js 22 or later is required (found ${name.slice(1)}).\n`);
  assert.equal(old.stderr, '');
});
