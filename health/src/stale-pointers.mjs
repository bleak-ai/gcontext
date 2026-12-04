// The stale pointer check, by code and git, with no model call.
// A pointer is stale when it leads to a file that is no longer the source: the file was moved or renamed, or a line
// that names it says it is old ("no prompt and no code reads it", "retired", "kept as history").
// It looks at the markdown files that git moved in the last 60 days, and at markdown files that an index line marks as
// old. For each one it lists what still points there:
// - a benchmark question whose last answer was given on a saved map that still had the old link,
// - a context file that still names the old path,
// - a recent session that opened the old file.
// It also gives the commit that took the old link out, and the line it removed.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const OLD_WORDS = /\b(no prompt and no code|no longer|not read by|retired|deprecated|obsolete|superseded|old version|old shared|history only|kept as (the )?(human )?reference)\b/i;
const git = (root, args) => {
  const out = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return out.status === 0 ? out.stdout : '';
};
const day = at => at ? String(at).slice(0, 10) : null;

// Markdown files that git moved: [{ from, to, commit, at, subject }], newest first.
function movedFiles(root) {
  const text = git(root, ['log', '--since=60.days', '-M', '--diff-filter=R', '--name-status', '--format=@@%h %aI %s', '--', '*.md']);
  const moves = [];
  let commit = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('@@')) {
      const [hash, at, ...subject] = line.slice(2).split(' ');
      commit = { commit: hash, at, subject: subject.join(' ') };
    } else if (/^R\d*\t/.test(line) && commit) {
      const [, from, to] = line.split('\t');
      moves.push({ from, to, ...commit });
    }
  }
  return moves;
}

// Every index.md of the project (not in node_modules or hidden folders), as relative paths.
function indexFiles(root, dir = '', out = []) {
  let entries = [];
  try { entries = readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return out; }
  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'retired') continue;
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) { if (rel.split('/').length < 5) indexFiles(root, rel, out); }
    else if (entry.name === 'index.md' || entry.name === 'README.md' || entry.name === 'AGENTS.md' || entry.name === 'CLAUDE.md') out.push(rel);
  }
  return out;
}

// The line of an index file that links to the file and says it is old: { file, line, text }.
function oldMark(root, rel, indexes) {
  const name = path.posix.basename(rel);
  for (const index of indexes) {
    const lines = readFileSync(path.join(root, index), 'utf8').split('\n');
    for (let i = 0; i < lines.length; i += 1) {
      const target = path.posix.normalize(path.posix.join(path.posix.dirname(index), (lines[i].match(/\]\(([^)#]+)/) ?? [])[1] ?? ''));
      if (lines[i].includes(name) && target === rel && OLD_WORDS.test(lines[i])) return { file: index, line: i + 1, text: lines[i].trim() };
    }
  }
  return null;
}

// The commits that removed a line naming the old path, with the line: [{ commit, at, file, text }].
function removedLinks(root, from) {
  const text = git(root, ['log', '-p', '-U0', '--format=@@%h %aI', `-S${from.split('/').slice(-2).join('/')}`, '--', '*.md']);
  const removed = [];
  let commit = null, file = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('@@') && !line.startsWith('@@ ')) { const [hash, at] = line.slice(2).split(' '); commit = { commit: hash, at }; }
    else if (line.startsWith('--- a/')) file = line.slice(6);
    else if (line.startsWith('-') && !line.startsWith('---') && line.includes(path.posix.basename(from)) && commit) {
      removed.push({ ...commit, file, text: line.slice(1).trim().slice(0, 240) });
    }
  }
  return removed;
}

// Benchmark questions whose last answer used a saved map in which a file pointed to `from`.
async function questionsThrough(outDir, from) {
  const file = path.join(outDir, 'map-versions', 'versions.sqlite');
  if (!existsSync(file)) return [];
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    const versions = new Map(db.prepare('SELECT id, name, createdAt, snapshot FROM versions').all().map(row => [row.id, row]));
    // Only an answer on the newest saved map counts: after a new map is saved, the question waits for a new run.
    const newest = [...versions.values()].sort((x, y) => (x.createdAt < y.createdAt ? 1 : -1))[0];
    const found = [];
    for (const row of db.prepare('SELECT q.id, q.question, q.expected, r.versionId, r.data FROM questions q JOIN results r ON r.questionId = q.id').all()) {
      const version = versions.get(row.versionId);
      if (!version || version.id !== newest?.id) continue;
      let snapshot = null, data = null;
      try { snapshot = JSON.parse(version.snapshot); data = JSON.parse(row.data); } catch { continue; }
      // Only a real link to the old place counts: a markdown link whose target, read from the folder of its file, is
      // the old path. A link to the new place of the file is fine.
      const oldLine = file => file.text.split('\n').find(line => [...line.matchAll(/\]\(([^)#\s]+)/g)]
        .some(m => path.posix.normalize(path.posix.join(path.posix.dirname(file.path), m[1])) === from));
      const linking = (snapshot.files ?? []).filter(file => typeof file.text === 'string' && file.path !== from && oldLine(file));
      if (!linking.length) continue;
      const pick = linking.find(file => file.path.endsWith('index.md')) ?? linking[0];
      const line = { file: pick.path, text: oldLine(pick)?.trim() };
      found.push({ questionId: row.id, question: row.question, expected: row.expected, versionId: version.id, version: version.name,
        answeredAt: day(data.at ?? data.finishedAt ?? version.createdAt), status: data.status ?? null, source: data.source ?? null, link: line });
    }
    return found;
  } finally { db.close(); }
}

// sessions: [{ id, startedAt, steps }] from rule-check.readSession. The sessions that opened one of the paths.
function sessionsThatRead(sessions, paths) {
  return sessions.filter(session => session.steps.some(step => step.kind === 'Read' && paths.some(p => step.text.endsWith(p))))
    .map(session => ({ id: session.id, startedAt: session.startedAt }));
}

// The findings: [{ id, path, from, to, moved, mark, removed, questions, files, sessions }].
export async function stalePointers({ root, outDir, sessions = [] }) {
  if (!existsSync(path.join(root, '.git')) && !git(root, ['rev-parse', '--git-dir'])) return [];
  const indexes = indexFiles(root);
  const moves = movedFiles(root).map(move => ({ ...move, mark: oldMark(root, move.to, indexes) })).sort((a, b) => (b.mark ? 1 : 0) - (a.mark ? 1 : 0));
  const findings = [];
  const seen = new Set(), asked = new Set();
  for (const move of moves) {
    if (seen.has(move.to) || !existsSync(path.join(root, move.to))) continue;
    seen.add(move.to);
    const mark = move.mark;
    // One question is named under one moved file only: the first that a line marks as old, else the newest move.
    const questions = (await questionsThrough(outDir, move.from)).filter(q => !asked.has(q.questionId));
    const files = indexes.filter(index => readFileSync(path.join(root, index), 'utf8').includes(move.from) || readFileSync(path.join(root, index), 'utf8').includes(path.posix.relative(path.posix.dirname(index), move.from)));
    const read = sessionsThatRead(sessions, [move.from, move.to]);
    // A move alone is fine. It is stale when something still points to the old place or to an old file.
    if (!questions.length && !files.length && !(mark && read.length)) continue;
    for (const q of questions) asked.add(q.questionId);
    findings.push({ id: `stale:${move.to}`, path: move.to, from: move.from, to: move.to,
      moved: { commit: move.commit, at: day(move.at), subject: move.subject }, mark, removed: removedLinks(root, move.from).slice(0, 3),
      questions, files, sessions: read });
  }
  return findings;
}
