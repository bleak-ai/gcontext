#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { mkdir, open, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTranscript, summarizeLastTurn } from '../src/show-context.mjs';
import { openTarget } from '../src/open-url.mjs';
import { renderShowContextPage } from '../src/show-context-page.mjs';
import { startServer } from '../src/server.mjs';

const help = `Show a Claude Code conversation and the context it read.

Usage: show-context [session-id-or-prefix] [--no-open] [--static] [--latest]

Flags:
  --no-open       Do not open the report.
  --static        Write a static report without a live server.
  --latest        Open at the latest completed answer.
  -h, --help      Show this help.
  -v, --version   Show the version.

Environment:
  SHOW_CONTEXT_OUT          Set the report output path.
  SHOW_CONTEXT_PROJECTS     Set the Claude projects root.
  CONTEXT_LENS_ROOT         Set the old fallback projects root.
  SHOW_CONTEXT_PORT         Set the live server port.
  SHOW_CONTEXT_IDLE_MS      Set the live server idle timeout in milliseconds.
  SHOW_CONTEXT_CLAUDE_BIN   Set the Claude CLI binary.

Example:
  show-context abc123 --no-open
`;

function projectsRoot() {
  return path.resolve(process.env.SHOW_CONTEXT_PROJECTS
    || process.env.CONTEXT_LENS_ROOT
    || (process.env.CLAUDE_CONFIG_DIR && path.join(process.env.CLAUDE_CONFIG_DIR, 'projects'))
    || path.join(os.homedir(), '.claude/projects'));
}

async function allSessions(root) {
  const sessions = [];
  let projects;
  try { projects = await readdir(root, { withFileTypes: true }); }
  catch { throw new Error(`cannot read projects root: ${root}`); }
  for (const project of projects) {
    if (!project.isDirectory()) continue;
    const folder = path.join(root, project.name);
    let entries;
    try { entries = await readdir(folder, { withFileTypes: true }); }
    catch { continue; }
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
      const file = path.join(folder, entry.name);
      const details = await stat(file);
      sessions.push({
        id: entry.name.slice(0, -6), file, project: project.name, mtimeMs: details.mtimeMs
      });
    }
  }
  return sessions;
}

function ambiguous(matches) {
  const ids = matches.map(match => match.id).sort().join(', ');
  throw new Error(`session prefix is ambiguous: ${ids}`);
}

async function selectSession(root, idArgument) {
  const sessions = await allSessions(root);
  if (idArgument) {
    const matches = sessions.filter(session => session.id.startsWith(idArgument));
    if (!matches.length) throw new Error(`session not found: ${idArgument}`);
    if (matches.length > 1) ambiguous(matches);
    return { session: matches[0], guessed: false };
  }
  if (process.env.CLAUDE_CODE_SESSION_ID) {
    const id = process.env.CLAUDE_CODE_SESSION_ID;
    const matches = sessions.filter(session => session.id === id);
    if (!matches.length) throw new Error(`session not found: ${id}`);
    if (matches.length > 1) ambiguous(matches);
    return { session: matches[0], guessed: false };
  }
  const slug = path.resolve(process.cwd()).replaceAll('/', '-').replaceAll('.', '-');
  const matches = sessions
    .filter(session => session.project === slug)
    .sort((a, b) => b.mtimeMs - a.mtimeMs || a.id.localeCompare(b.id));
  if (!matches.length) throw new Error('no session found for this folder');
  return { session: matches[0], guessed: true };
}

function parseArguments(args) {
  const values = { positional: [] };
  const flags = new Set(['--no-open', '--static', '--latest', '--no-file', '--json', '--last-turn']);
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '--transcript') {
      if (!args[index + 1] || args[index + 1].startsWith('-')) throw new Error('missing value for --transcript');
      values.transcript = args[++index];
    } else if (flags.has(argument)) values[argument.slice(2).replaceAll('-', '_')] = true;
    else if (argument.startsWith('-')) throw new Error(`unknown flag: ${argument}. Use --help for help.`);
    else values.positional.push(argument);
  }
  if (values.positional.length > 1) {
    throw new Error('usage: show-context [session-id-or-prefix] [--no-open] [--static] [--latest]');
  }
  if (values.transcript && values.positional.length) throw new Error('--transcript cannot be combined with a session id');
  if (values.no_file && values.static) throw new Error('--no-file is only valid with the live server');
  return values;
}

function explicitSession(file) {
  const resolved = path.resolve(file);
  return { id: path.basename(resolved, '.jsonl'), file: resolved, project: '', mtimeMs: 0 };
}

async function readStdinJson() {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 4 * 1024 * 1024) throw new Error('invalid last-turn input');
    chunks.push(chunk);
  }
  let value;
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw new Error('invalid last-turn input'); }
  if (!value || !Number.isFinite(value.since) || typeof value.answer !== 'string') {
    throw new Error('invalid last-turn input');
  }
  return value;
}

const normalized = value => String(value || '').replaceAll(/\s+/g, ' ').trim();

async function readTail(file) {
  const details = await stat(file);
  const length = Math.min(details.size, 4 * 1024 * 1024);
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(length);
    await handle.read(buffer, 0, length, details.size - length);
    let text = buffer.toString('utf8');
    if (details.size > length) text = text.slice(text.indexOf('\n') + 1);
    return { text, details };
  } finally {
    await handle.close();
  }
}

function tailIsSettled(text, since, answer) {
  const endsInNewline = text.endsWith('\n');
  const lines = text.split('\n');
  if (!endsInNewline) {
    try { JSON.parse(lines.at(-1)); } catch { return false; }
  }
  const records = [];
  for (const [index, row] of lines.entries()) {
    if (!row.trim()) continue;
    try { records.push(JSON.parse(row)); }
    catch { throw new Error(`cannot read transcript line ${index + 1}`); }
  }
  const groups = new Map();
  let lastId = '';
  for (const record of records) {
    if (record.isSidechain === true || record.type !== 'assistant') continue;
    const id = record.message?.id || record.uuid;
    if (!id) continue;
    lastId = id;
    const group = groups.get(id) || { timestamp: null, texts: [] };
    const time = typeof record.timestamp === 'number' ? record.timestamp : Date.parse(record.timestamp || '');
    if (Number.isFinite(time)) group.timestamp = group.timestamp == null ? time : Math.max(group.timestamp, time);
    const content = Array.isArray(record.message?.content) ? record.message.content : [];
    for (const block of content) if (block?.type === 'text' && typeof block.text === 'string') group.texts.push(block.text);
    groups.set(id, group);
  }
  const group = groups.get(lastId);
  if (!group || group.timestamp == null || group.timestamp < since) return false;
  return normalized(group.texts.join('\n')) === normalized(answer)
    || normalized(group.texts.at(-1)) === normalized(answer);
}

async function settledSummary(file, input) {
  const waitMs = Number(process.env.SHOW_CONTEXT_SETTLE_MS ?? 2000);
  const deadline = Date.now() + (Number.isFinite(waitMs) ? Math.max(0, waitMs) : 2000);
  let signature = '';
  while (true) {
    try {
      const tail = await readTail(file);
      const next = `${tail.details.size}:${tail.details.mtimeMs}`;
      if (next !== signature) {
        signature = next;
        if (tailIsSettled(tail.text, input.since, input.answer)) {
          const source = await readFile(file, 'utf8');
          return summarizeLastTurn(source, { since: input.since, home: os.homedir() });
        }
      }
    } catch (error) {
      if (error?.code !== 'ENOENT') throw error;
    }
    if (Date.now() >= deadline) return { complete: false };
    await new Promise(resolve => setTimeout(resolve, Math.min(50, Math.max(1, deadline - Date.now()))));
  }
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === '--serve') {
    const [, transcript, sessionId] = args;
    const { url } = await startServer({ transcript, sessionId, workspaceParent: process.env.SHOW_CONTEXT_WORKSPACE_PARENT,
      workspaceMessage: process.env.SHOW_CONTEXT_WORKSPACE_MESSAGE });
    process.stdout.write(`${url}\n`);
    return;
  }
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(help);
    return;
  }
  if (args.includes('--version') || args.includes('-v')) {
    const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    process.stdout.write(`${packageJson.version}\n`);
    return;
  }
  const options = parseArguments(args);
  if (options.last_turn && !options.transcript && !options.positional[0]) {
    throw new Error('--last-turn requires --transcript or a session id');
  }
  const selected = options.transcript
    ? { session: explicitSession(options.transcript), guessed: false }
    : await selectSession(projectsRoot(), options.positional[0]);
  const { session, guessed } = selected;
  if (options.last_turn) {
    const input = await readStdinJson();
    process.stdout.write(`${JSON.stringify(await settledSummary(session.file, input))}\n`);
    return;
  }
  let source;
  try { source = await readFile(session.file, 'utf8'); }
  catch { throw new Error(`cannot read transcript: ${session.id}`); }
  const model = parseTranscript(source, {
    sessionId: session.id, home: os.homedir(), allowUnfinishedRow: !options.static
  });
  const output = path.resolve(
    process.env.SHOW_CONTEXT_OUT || path.join(os.homedir(), '.cache/show-context/show-context.html')
  );
  if (!options.no_file) {
    const html = renderShowContextPage(options.latest ? { ...model, openLatest: true } : model);
    await mkdir(path.dirname(output), { recursive: true, mode: 0o700 });
    await writeFile(output, html, { mode: 0o600 });
  }
  let target = output;
  if (!options.static) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--serve', session.file, session.id], {
      detached: true,
      env: process.env,
      stdio: ['ignore', 'pipe', 'ignore']
    });
    target = await new Promise((resolve, reject) => {
      let line = '';
      const timeout = setTimeout(() => reject(new Error('live server did not start')), 4000);
      child.once('error', reject);
      child.stdout.on('data', chunk => {
        line += chunk;
        const newline = line.indexOf('\n');
        if (newline < 0) return;
        clearTimeout(timeout);
        resolve(line.slice(0, newline).trim());
      });
    });
    child.stdout.destroy();
    child.unref();
    if (options.latest) target += '#latest';
  }
  const opened = options.no_open ? false : await openTarget(target);
  if (options.json) {
    process.stdout.write(`${JSON.stringify({ url: target, opened })}\n`);
    return;
  }
  const note = guessed ? ' · guessed: newest session in this folder' : '';
  console.log(
    `show-context: ${model.reads.length} reads, ${model.totalReadTokens} tokens` +
    ` · ${session.id.slice(0, 8)}${note} · ${target} · ${output}`
  );
  if (!options.no_open && !opened) console.log(`show-context: no browser opened. Open this: ${target}`);
}

const nodeVersion = process.versions.node;
if (Number(nodeVersion.split('.')[0]) < 22) {
  process.stdout.write(`show-context: Node.js 22 or later is required (found ${nodeVersion}).\n`);
  process.exitCode = 1;
} else {
  try {
    await main();
  } catch (error) {
    console.log(`show-context: ${String(error?.message || error).replaceAll(/\s+/g, ' ').trim()}`);
    process.exitCode = 1;
  }
}
