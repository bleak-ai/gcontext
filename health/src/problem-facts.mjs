// The facts of one session that the told check needs (told-check.mjs). Code only, no model call.
//   messages: the messages of the user in the main thread, in order, each with its kind (typed, queued while the agent
//             worked, or an answer to a question of the agent), its time, and the last text of the agent before it.
//   start:    the lines loaded at the start of the session (the instruction files and the start hook of a handbook),
//             each with its source and its line number.
//   reads:    the files the main thread read or got loaded during the session, with the time.
// seenBefore() says which files were in front of the agent before a message: the start load, or a read before it.
// Ported from the need finder prototype (explore-needs: USER_KINDS of needs-lib.mjs, readThread of facts.mjs,
// contextAt). Only the main thread counts: a subagent read is not in front of the main agent.
import { readFileSync } from 'node:fs';
import path from 'node:path';

// The text of the start hook of a gcontext handbook names this page (sessions.mjs HOOK_PAGE).
const HOOK_PAGE = 'handbook/index.md';
export const NOT_USER_TEXT = /^(<task-notification|<local-command-|<bash-input|<bash-stdout|<bash-stderr|<system-reminder|<user-memory-input|\[SYSTEM NOTIFICATION)/;
const READ_PROGRAMS = new Set(['cat', 'head', 'tail', 'less', 'more', 'bat']);

const textOf = content => {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map(part => part?.type === 'text' ? part.text : part?.type === 'image' ? '[image]' : '').filter(Boolean).join('\n');
};
const cleanText = text => String(text ?? '').replaceAll('\r', '')
  .replace(/<system-reminder\b[^>]*>[\s\S]*?<\/system-reminder>/gi, '')
  .replace(/<local-command-[^>]+>[\s\S]*?<\/local-command-[^>]+>/gi, '')
  .replace(/\n{3,}/g, '\n\n').trim();

// A path as the project sees it: relative to the root, "~/..." under the home folder, else as it is.
export function relPathOf(file, { root, home, cwd }) {
  if (!file) return null;
  const full = path.resolve(cwd || root, String(file));
  const inRoot = path.relative(root, full);
  if (!inRoot.startsWith('..') && !path.isAbsolute(inRoot)) return inRoot || '.';
  const inHome = path.relative(home, full);
  if (!inHome.startsWith('..') && !path.isAbsolute(inHome)) return `~/${inHome}`;
  return full;
}

const numbered = (source, text) => String(text ?? '').split('\n').map((line, i) => ({ source, line: i + 1, text: line }))
  .filter(item => item.text.trim());

// The file that a simple shell read names: `cat docs/run.md`, `head -50 CLAUDE.md`. One command, no pipe.
function shellRead(command) {
  const first = String(command ?? '').split('\n')[0].trim();
  if (/[|;&><`$]/.test(first)) return [];
  const words = first.split(/\s+/);
  if (!READ_PROGRAMS.has(path.basename(words[0] ?? ''))) return [];
  return words.slice(1).filter(word => !word.startsWith('-') && !/^\d+$/.test(word)).map(word => word.replace(/^["']|["']$/g, ''));
}

// The facts of one session file. root and home turn the paths into project paths.
export function sessionFacts(file, { root, home }) {
  const records = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try { records.push(JSON.parse(line)); } catch { /* a damaged line: skip it */ }
  }
  const sessionId = path.basename(file).replace(/\.jsonl$/, '');
  const messages = [], start = [], reads = [];
  const calls = new Map();
  let startDone = false, hookDone = false, lastText = null, lastAt = null, startedAt = null;
  const add = (kind, at, text) => {
    const clean = cleanText(text);
    if (!clean) return;
    messages.push({ n: messages.length + 1, kind, at, text: clean, agentBefore: lastText ? { text: lastText, at: lastAt } : null });
  };
  for (const record of records) {
    if (record.timestamp && !startedAt) startedAt = record.timestamp;
    if (record.isSidechain === true) continue;
    const at = record.timestamp ?? null;
    const where = { root, home, cwd: record.cwd };
    if (record.type === 'assistant') {
      for (const block of Array.isArray(record.message?.content) ? record.message.content : []) {
        if (block.type === 'text' && block.text?.trim()) { lastText = block.text.trim(); lastAt = at; }
        if (block.type === 'tool_use') calls.set(block.id, { name: block.name, input: block.input ?? {}, cwd: record.cwd });
      }
      continue;
    }
    if (record.type === 'attachment') {
      const att = record.attachment ?? {};
      if (att.type === 'instructions' && !startDone) {
        startDone = true;
        for (const item of att.files ?? []) start.push(...numbered(relPathOf(item.path, where), item.content));
      } else if (att.type === 'hook_additional_context' && !hookDone && (att.hookEvent === 'SessionStart' || /^SessionStart\b/.test(att.hookName ?? ''))) {
        hookDone = true;
        const text = (Array.isArray(att.content) ? att.content : [att.content]).filter(item => typeof item === 'string').join('\n');
        if (text.includes(HOOK_PAGE)) start.push(...numbered(HOOK_PAGE, text));
      } else if (att.type === 'queued_command') {
        const prompt = typeof att.prompt === 'string' ? att.prompt : textOf(att.prompt);
        if (att.origin?.kind === 'task-notification' || att.origin?.kind === 'coordinator' || NOT_USER_TEXT.test(prompt.trim())) continue;
        add('queued', at, prompt);
      } else if (att.type === 'nested_memory') {
        const rel = relPathOf(att.path || att.content?.path, where);
        if (rel) reads.push({ at, path: rel, how: 'loaded' });
      }
      continue;
    }
    if (record.type !== 'user') continue;
    const content = record.message?.content;
    const blocks = Array.isArray(content) ? content : [];
    const results = blocks.filter(block => block.type === 'tool_result');
    for (const block of results) {
      const call = calls.get(block.tool_use_id);
      if (!call || block.is_error) continue;
      if (call.name === 'AskUserQuestion') {
        const answers = record.toolUseResult?.answers;
        const text = answers && typeof answers === 'object'
          ? Object.entries(answers).map(([question, answer]) => `${question} ${answer}`).join('\n')
          : textOf(block.content).replace(/\s*(Read the answers carefully|You can now continue)[\s\S]*$/i, '').trim();
        add('answer', at, text);
      } else if (call.name === 'Read') {
        const rel = relPathOf(call.input.file_path, { root, home, cwd: call.cwd });
        if (rel) reads.push({ at, path: rel, how: 'Read' });
      } else if (call.name === 'Bash') {
        for (const word of shellRead(call.input.command)) reads.push({ at, path: relPathOf(word, { root, home, cwd: call.cwd }), how: 'Bash' });
      }
    }
    if (results.length || record.isMeta || record.isCompactSummary || record.promptSource === 'system' || record.origin?.kind === 'task-notification') continue;
    const text = textOf(content).trim();
    if (!text || NOT_USER_TEXT.test(text) || /^\[Request interrupted by user/.test(text)) continue;
    const command = text.match(/<command-name>([\s\S]*?)<\/command-name>/)?.[1]?.trim();
    if (command) {
      const args = text.match(/<command-args>([\s\S]*?)<\/command-args>/)?.[1]?.trim();
      add('typed', at, `${command.startsWith('/') ? command : `/${command}`}${args ? ` ${args}` : ''}`);
      continue;
    }
    add('typed', at, text);
  }
  return { sessionId, startedAt, messages, start, reads };
}

// The files in front of the agent before the time `at`: the start load, then each file read before it.
// Map path -> "start load" or "read before".
export function seenBefore(facts, at) {
  const seen = new Map();
  for (const line of facts.start) if (!seen.has(line.source)) seen.set(line.source, 'start load');
  const ms = Date.parse(at);
  for (const read of facts.reads) if (Date.parse(read.at) < ms && !seen.has(read.path)) seen.set(read.path, 'read before');
  return seen;
}
