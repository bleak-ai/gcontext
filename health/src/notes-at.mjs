// The notes of a project as they were at one minute: the Markdown files of the project at the last commit before that
// minute, with every file write of every session of the project folder replayed in time order. Code only, no model
// call, and it writes nothing: git is only read.
//   notesReplay({ root, home }).at(iso)          -> { at, base, files: { rel: text } }
//   notesReplay(...).grep(iso, terms, options)   -> the best lines for some search words (grepAt of the prototype)
//   notesReplay(...).line(iso, file, line, quote) -> the line that holds the quote at that minute, or why not
// Ported from the need finder prototype (explore-needs/src/livefiles.mjs). What it replays, on purpose a small part:
//   - Write, Edit and MultiEdit of the main thread and of the subagents,
//   - a plain `cat > file <<EOF` heredoc of Bash,
//   - a full Read, which shows the text of the file at that moment: the replay takes that text.
// Other Bash writes (sed -i, scripts, patches) are not replayed: their file keeps its text until the next commit or
// the next full Read. Without git, the base is the files on disk now, and nothing is replayed.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { relPathOf } from './problem-facts.mjs';
import { sessionFolder } from './rule-check.mjs';

const SKIP = /^(node_modules|\.git|\.venv|dist|build|out)\//;

// Only the Markdown files of the project: the notes. A path outside the project ("~/..", "/..", "../..") is not one.
export const inNotes = rel => !!rel && !rel.startsWith('..') && !rel.startsWith('~') && !path.isAbsolute(rel)
  && !SKIP.test(rel) && !rel.includes('/node_modules/') && /\.md$/i.test(rel);

const norm = text => String(text ?? '').replace(/[`*_]/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim().toLowerCase();

// True when every part of the quote (split at "...") is in the text.
export function quoteIn(quote, text) {
  const parts = String(quote ?? '').split(/\.\.\.|\u2026|\[\.\.\.\]/).map(norm).filter(part => part.length >= 3);
  if (!parts.length) return false;
  const value = norm(text);
  return parts.every(part => value.includes(part));
}

function git(root, args) {
  const out = spawnSync('git', ['-C', root, ...args], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return out.status === 0 ? out.stdout : null;
}

// The session files of the project folder, also the files of the subagents in <session>/subagents/.
function sessionFiles(folder) {
  if (!existsSync(folder)) return [];
  const out = [];
  const walk = dir => {
    for (const name of readdirSync(dir)) {
      const full = path.join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (name.endsWith('.jsonl')) out.push(full);
    }
  };
  walk(folder);
  return out;
}

// The writes and full reads of the notes in one session file, with the time of their result.
function eventsOf(file, { root, home }) {
  const events = [];
  const uses = new Map();
  let lines;
  try { lines = readFileSync(file, 'utf8').split('\n'); } catch { return events; }
  for (const line of lines) {
    if (!line.trim()) continue;
    let record;
    try { record = JSON.parse(line); } catch { continue; }
    if (record.type === 'assistant') {
      for (const block of Array.isArray(record.message?.content) ? record.message.content : []) {
        if (block.type === 'tool_use') uses.set(block.id, { name: block.name, input: block.input ?? {}, cwd: record.cwd });
      }
      continue;
    }
    if (record.type !== 'user' || !Array.isArray(record.message?.content)) continue;
    for (const block of record.message.content) {
      if (block.type !== 'tool_result' || block.is_error) continue;
      const use = uses.get(block.tool_use_id);
      if (!use) continue;
      const ms = Date.parse(record.timestamp);
      if (Number.isNaN(ms)) continue;
      const result = record.toolUseResult && typeof record.toolUseResult === 'object' ? record.toolUseResult : {};
      const rel = relPathOf(use.input.file_path, { root, home, cwd: use.cwd });
      const original = typeof result.originalFile === 'string' && result.originalFile !== '' ? result.originalFile : null;
      const base = { ms, rel, file };
      if (use.name === 'Write') events.push({ ...base, op: 'write', content: String(use.input.content ?? '') });
      else if (use.name === 'Edit') events.push({ ...base, op: 'edit', original, edits: [{ old: use.input.old_string, neu: use.input.new_string, all: !!use.input.replace_all }] });
      else if (use.name === 'MultiEdit') events.push({ ...base, op: 'edit', original, edits: (use.input.edits ?? []).map(e => ({ old: e.old_string, neu: e.new_string, all: !!e.replace_all })) });
      else if (use.name === 'Read' && result.file && typeof result.file.content === 'string' && (result.file.startLine ?? 1) === 1 && result.file.numLines === result.file.totalLines) {
        events.push({ ...base, rel: relPathOf(result.file.filePath || use.input.file_path, { root, home, cwd: use.cwd }), op: 'observe', content: result.file.content });
      } else if (use.name === 'Bash') {
        const heredoc = String(use.input.command ?? '').match(/^\s*cat\s*>\s*(\S+)\s*<<-?\s*['"]?(\w+)['"]?\n([\s\S]*?)\n\2\s*$/);
        if (heredoc) events.push({ ...base, rel: relPathOf(heredoc[1].replace(/^["']|["']$/g, ''), { root, home, cwd: use.cwd }), op: 'write', content: `${heredoc[3]}\n` });
      }
    }
  }
  return events.filter(event => inNotes(event.rel));
}

// Applies one event to the state. A failed edit keeps the file as it was and is counted.
function applyEvent(state, event, log) {
  if (event.op === 'write') { state.set(event.rel, event.content); return; }
  if (event.op === 'observe') {
    const before = state.get(event.rel);
    if (before == null || before.replace(/\n$/, '') !== event.content.replace(/\n$/, '')) {
      state.set(event.rel, event.content.endsWith('\n') ? event.content : `${event.content}\n`);
      log.resynced += 1;
    }
    return;
  }
  let text = state.get(event.rel);
  // The Edit record holds the file as the tool saw it: that is the truth before the edit.
  if (event.original != null && text !== event.original) { text = event.original; log.resynced += 1; }
  if (text == null) { log.failed += 1; return; }
  for (const edit of event.edits) {
    if (edit.old === '' || edit.old == null) { text = `${edit.neu ?? ''}${text}`; continue; }
    if (!text.includes(edit.old)) { log.failed += 1; return; }
    text = edit.all ? text.split(edit.old).join(edit.neu ?? '') : text.replace(edit.old, () => edit.neu ?? '');
  }
  state.set(event.rel, text);
}

// The notes of the files on disk now: the base when the project has no git.
function filesNow(root) {
  const files = new Map();
  const walk = (dir, rel) => {
    for (const name of readdirSync(dir)) {
      if (name === '.git' || name === 'node_modules') continue;
      const full = path.join(dir, name), next = rel ? `${rel}/${name}` : name;
      let info;
      try { info = statSync(full); } catch { continue; }
      if (info.isDirectory()) walk(full, next);
      else if (inNotes(next) && info.size < 2_000_000) files.set(next, readFileSync(full, 'utf8'));
    }
  };
  walk(root, '');
  return files;
}

// One replay of a project. It reads the commits and the session files once; each minute is then cached.
export function notesReplay({ root, home }) {
  const log = git(root, ['log', '--reverse', '--format=%H %cI']);
  const commits = (log ?? '').trim().split('\n').filter(Boolean).map(line => {
    const [sha, date] = line.split(' ');
    const touched = (git(root, ['diff-tree', '--root', '--no-commit-id', '--name-only', '-r', sha]) ?? '').split('\n').filter(inNotes);
    return { sha, ms: Date.parse(date), touched };
  });
  const blobs = new Map();
  const showAt = (sha, rel) => {
    const key = `${sha}:${rel}`;
    if (!blobs.has(key)) blobs.set(key, git(root, ['show', key]));
    return blobs.get(key);
  };
  const events = commits.length
    ? sessionFiles(sessionFolder(home, root)).flatMap(file => eventsOf(file, { root, home })).sort((a, b) => a.ms - b.ms)
    : [];
  const cache = new Map();

  function at(iso) {
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) throw new Error(`Not a time: ${iso}`);
    if (cache.has(ms)) return cache.get(ms);
    let result;
    if (!commits.length) {
      result = { at: new Date(ms).toISOString(), base: 'files now', files: Object.fromEntries(filesNow(root)), resynced: 0, failed: 0 };
    } else {
      const first = commits[0];
      const state = new Map();
      for (const rel of (git(root, ['ls-tree', '-r', '--name-only', first.sha]) ?? '').split('\n').filter(inNotes)) {
        const text = showAt(first.sha, rel);
        if (text != null) state.set(rel, text);
      }
      const counts = { resynced: 0, failed: 0 };
      let next = 1, base = first;
      const commitUpTo = limit => {
        while (next < commits.length && commits[next].ms <= limit) {
          const commit = commits[next];
          for (const rel of commit.touched) {
            const text = showAt(commit.sha, rel);
            if (text == null) state.delete(rel); else state.set(rel, text);
          }
          base = commit;
          next += 1;
        }
      };
      for (const event of events) {
        if (event.ms > ms) break;
        commitUpTo(event.ms);
        // A write before the first commit is in that commit already.
        if (event.ms <= first.ms) continue;
        applyEvent(state, event, counts);
      }
      commitUpTo(ms);
      result = { at: new Date(ms).toISOString(), base: base.sha.slice(0, 7), files: Object.fromEntries([...state].sort((a, b) => a[0].localeCompare(b[0]))), ...counts };
    }
    cache.set(ms, result);
    return result;
  }

  // The lines of the notes at that minute that hold the most search words. A hit comes with the lines around it.
  function grep(iso, terms, { context = 1, top = 8 } = {}) {
    const low = terms.map(term => String(term).toLowerCase().trim()).filter(term => term.length >= 3);
    if (!low.length) return [];
    const hits = [];
    for (const [rel, text] of Object.entries(at(iso).files)) {
      const lines = text.split('\n');
      const has = lines.map(line => { const value = line.toLowerCase(); return low.filter(term => value.includes(term)); });
      for (let i = 0; i < lines.length; i += 1) {
        if (!has[i].length) continue;
        const near = new Set();
        for (let k = Math.max(0, i - context); k <= Math.min(lines.length - 1, i + context); k += 1) for (const term of has[k]) near.add(term);
        const from = Math.max(0, i - context);
        hits.push({ path: rel, line: i + 1, text: lines[i], score: has[i].length, near: near.size,
          around: lines.slice(from, i + context + 1).map((value, k) => ({ line: from + k + 1, text: value })) });
      }
    }
    hits.sort((a, b) => b.score - a.score || b.near - a.near || a.path.localeCompare(b.path) || a.line - b.line);
    const out = [];
    for (const hit of hits) {
      if (out.some(other => other.path === hit.path && Math.abs(other.line - hit.line) <= context)) continue;
      out.push(hit);
      if (out.length >= top) break;
    }
    return out;
  }

  // The line of a file at that minute that holds the quote: the given line, a line up to 3 away, or any line.
  function line(iso, file, number, quote) {
    if (!quote) return { ok: false, why: 'no quote' };
    const snapshot = at(iso);
    const text = snapshot.files[file];
    if (text == null) return { ok: false, why: `no file ${file} at ${iso}` };
    const lines = text.split('\n');
    if (text.endsWith("\n")) lines.pop();
    const n = Number(number) || 0;
    function matched(k) {
      const first = Math.max(1, k - 1);
      const excerpt = { first, lines: lines.slice(first - 1, k + 1), source: snapshot.base === 'files now' ? 'current' : 'replay' };
      return { ok: true, path: file, line: k, text: lines[k - 1], corrected: k !== n, excerpt };
    }
    for (let d = 0; d <= 3; d += 1) for (const k of [n - d, n + d]) {
      if (k >= 1 && k <= lines.length && quoteIn(quote, lines[k - 1])) return matched(k);
    }
    const k = lines.findIndex(value => quoteIn(quote, value));
    return k >= 0 ? matched(k + 1) : { ok: false, why: `the quote is not in ${file} at ${iso}` };
  }

  return { at, grep, line };
}
