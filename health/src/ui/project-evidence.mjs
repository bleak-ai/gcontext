import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { THIN_NEEDS, PROOF_LIMITS } from '../score-v1.mjs';
import { resolveReadEvent } from '../sessions.mjs';
import { localSessions } from './projects.mjs';

const key = (...parts) => JSON.stringify(parts);
const readIdOf = (session, event) => createHash('sha256')
  .update(key(session, event.i, event.path, event.message, event.thread, event.tool)).digest('hex');
const factKey = (text, file) => key(text.replace(/\s+/g, ' ').trim(), file ?? null);
const count = (n, name) => n + ' ' + name + (n === 1 ? '' : 's');
const sessionTitle = session => session.title || session.messages?.find(message => message.kind === 'user' && message.text?.trim())?.text.trim().slice(0, 120) || 'Untitled session';
const sessionId = /^[a-f0-9][a-f0-9-]{7,63}$/;
const inside = (file, root) => file === root || file.startsWith(root + path.sep);

export function scoreEvidence(score) {
  const { grades, proof } = score || {};
  const needs = score?.base?.needs ?? grades?.total ?? 0;
  const served = proof?.grades?.served?.needs;
  const other = proof?.grades?.other?.needs;
  const state = score?.shown === 'thin' && needs >= THIN_NEEDS
    ? (proof?.status === 'pass' ? 'score' : 'not-proven') : score?.shown;
  const estimated = state === 'not-proven' && Number.isSafeInteger(needs) && needs >= THIN_NEEDS &&
    proof?.status === 'not-enough' && proof.checks?.enough === false &&
    [proof.checks.searchRate, proof.checks.typedFactRate].every(check => check === null || check === true) &&
    [served, other].every(value => Number.isSafeInteger(value) && value >= 0) &&
    (served < PROOF_LIMITS.served || other < PROOF_LIMITS.other) &&
    Number.isInteger(score.score) && score.score >= 0 && score.score <= 100;
  let reason = score?.reason ?? null;
  if (state === 'not-proven') {
    if (!proof?.status) reason = 'The saved report has no Git history check.';
    else if (proof.status === 'not-enough') {
      if ([proof.text, reason].some(text => typeof text === 'string' && text.includes('not a git repository')))
        reason = 'The history check needs a Git repository to see what the agent could read at the time.';
      else if (proof.sessions?.used === 0 && proof.sessions.leftOut?.length &&
        proof.sessions.leftOut.every(session => session.reason === 'no-commit-before'))
        reason = 'The project had no Git commit before the analyzed sessions began.';
      else
        reason = 'The Git history check needs 10 directly served needs and 10 slow or missed needs from sessions with a commit.' +
          (served != null && other != null ? ' It found ' + served + ' served and ' + other + ' slow or missed.' : '');
    }
  }
  return { score: state === 'score' ? score?.score ?? null : null, estimate: estimated ? score.score : null,
    penalty: score?.penalty?.points ?? 0, reason: state === 'score' ? null : reason, grades: grades ?? null };
}

function findings(report, root) {
  const sessions = new Map((report.sessions?.list ?? []).map(session => [session.sessionId, session]));
  const goals = new Map((report.intents?.sessions ?? []).flatMap(session =>
    (session.intents ?? []).map(intent => [key(session.sessionId, intent.id), intent.goal])));
  const routes = new Set((report.routes?.intents ?? []).flatMap(intent =>
    (intent.needs ?? []).map(need => key(intent.sessionId, intent.intentId, need.needId, need.path))));
  const evidence = new Map();
  const seen = new Set();
  for (const entry of report.needs?.sessions ?? []) {
    const id = entry.sessionId;
    const session = sessions.get(id);
    if (!session) continue;
    const events = new Map((session.events ?? []).map(event => [event.i, event]));
    for (const intent of entry.intents ?? []) for (const need of intent.needs ?? []) {
      if (!intent.intentId || !need.id) continue;
      const occurrence = key(id, intent.intentId, need.id, need.path);
      if (seen.has(occurrence)) continue;
      const file = need.kind === 'file' && need.path && routes.has(occurrence) ? need.path : null;
      const fact = need.kind === 'missing' && typeof need.text === 'string' ? factKey(need.text, need.savedPath) : null;
      if (!file && !fact) continue;
      const event = file ? events.get(need.firstEvent) : null;
      const message = (file ? need.firstMessage : need.message) ?? event?.message;
      const thread = file ? need.thread ?? event?.thread : 'main';
      if (message == null) continue;
      const read = event?.kind === 'read' && event.path === file && event.message === message && event.thread === thread;
      const group = file ?? fact;
      if (!evidence.has(group)) evidence.set(group, []);
      evidence.get(group).push({ sessionId: id, goal: goals.get(key(id, intent.intentId)) ?? null, message, thread, read,
        readId: read && (thread === 'main' || /^agent:[A-Za-z0-9_-]+$/.test(thread)) ? readIdOf(id, event) : null });
      seen.add(occurrence);
    }
  }

  const groups = new Map(['missed', 'far', 'links', 'rules', 'unused'].map(kind => [kind, []]));
  const items = name => report.health?.v1?.questions?.find(question => question.key === name)?.items ?? [];
  const usage = item => item.uses ?? item.tokens ?? Number(/^[\d,]+/.exec(item.count)?.[0].replaceAll(',', '') ?? 0);
  const stat = file => {
    const resolved = path.resolve(root, file);
    if (!inside(resolved, root)) return undefined;
    try { return statSync(resolved, { throwIfNoEntry: false }) ?? null; }
    catch { return undefined; }
  };
  const put = (kind, text, files, count, occurrences = []) => groups.get(kind).push({ text, files, count, occurrences });
  const putFact = item => {
    const file = item.savedPath ?? item.path;
    if (item.saved || (file && stat(file) === null)) return;
    const uses = usage(item);
    const occasions = evidence.get(factKey(item.label, file));
    if (file) put('missed', 'The agent missed this fact ' + count(uses, 'time') + ': “' + item.label +
      '” It is in ' + file + ', which has no link from the start.', [file], uses, occasions);
    else put('rules', 'You typed this rule ' + count(uses, 'time') + ': “' + item.label + '”', [], uses, occasions);
  };
  const reviewedRules = new Set();
  for (const item of [...items('told'), ...items('find').filter(item => item.kind === 'fact')]) {
    const fact = factKey(item.label, item.savedPath ?? item.path);
    if (reviewedRules.has(fact)) continue;
    reviewedRules.add(fact);
    putFact(item);
  }
  for (const item of items('find').filter(item => item.kind === 'file')) {
    const file = item.path ?? item.label;
    if (stat(file) === null) continue;
    const uses = usage(item);
    const occasions = evidence.get(file) ?? [];
    const readCount = occasions.filter(occurrence => occurrence.read).length;
    const across = occasions.length === uses ? ' across ' + count(new Set(occasions.map(row => row.sessionId)).size, 'session') : '';
    put('links', 'No link reaches ' + file + ' from the start. The agent needed it ' + count(uses, 'time') +
      across + '.' + (readCount ? ' The report records ' + count(readCount, 'read') + '.' : ''), [file], uses, occasions);
  }
  for (const item of items('close').filter(item => item.kind === 'file')) {
    const file = item.path ?? item.label;
    if (stat(file) === null) continue;
    const steps = item.steps ?? report.map?.files?.find(node => node.path === file)?.steps;
    if (steps == null) continue;
    const uses = usage(item);
    const typed = items('told').flatMap(rule => rule.saved && (rule.savedPath ?? rule.path) === file
      ? evidence.get(factKey(rule.label, file)) ?? [] : []);
    const route = steps === 1 ? 'The start only links to its folder.' : 'It is ' + count(steps, 'link') + ' from the start.';
    put('far', 'The agent needed ' + file + ' ' + count(uses, 'time') + '. ' + route, [file], uses, [...(evidence.get(file) ?? []), ...typed]);
  }
  for (const link of report.map?.broken ?? []) {
    if (stat(link.source) !== null && !stat(link.target))
      put('links', link.source + (link.line ? ' on line ' + link.line : '') + ' links to the missing file ' + link.target + '.', [link.source, link.target], 1);
  }
  if (report.health?.v1?.penalty?.points > 0) for (const item of items('lean')) {
    const file = item.path ?? item.label;
    if (stat(file) !== null) put('unused', file + ' loads ' + count(usage(item), 'token') + ' at the start and was never used.', [file], usage(item));
  }
  return [...groups].flatMap(([kind, list]) => list.length ? [{ kind, items: list.sort((a, b) => b.count - a.count) }] : []);
}

function showContext() {
  for (const dir of (process.env.PATH ?? '').split(path.delimiter).filter(path.isAbsolute)) {
    try {
      const file = realpathSync(path.join(dir, 'show-context'));
      if (path.basename(file) === 'show-context.mjs' && path.basename(path.dirname(file)) === 'bin' && statSync(file).isFile()) return file;
      const entry = path.join(path.dirname(path.dirname(file)), 'bin', 'show-context.mjs');
      if (statSync(entry).isFile()) return entry;
    } catch { /* Try the next PATH entry. */ }
  }
  return null;
}

function readSummary(session) {
  const files = new Map();
  for (const event of session.events ?? []) {
    if (event.kind !== 'read' || !event.path) continue;
    const row = files.get(event.path) ?? { path: event.path, tokens: null, partial: false };
    if (event.tokens == null) row.partial = true;
    else row.tokens = (row.tokens ?? 0) + event.tokens;
    files.set(event.path, row);
  }
  return [...files.values()].sort((a, b) => (b.tokens ?? -1) - (a.tokens ?? -1) || a.path.localeCompare(b.path));
}

export function projectEvidence({ report, root, claudeSettingsHome, oldPaths }) {
  const scored = new Set((report?.intents?.sessions ?? []).filter(entry => entry.status === 'ok').map(entry => entry.sessionId));
  const recent = new Map(localSessions({ root, claudeSettingsHome, oldPaths }).map(({ file, ...session }) => [session.id, session]));
  const open = new Set();
  const running = path.join(claudeSettingsHome, 'sessions');
  let runningFiles = [];
  try { runningFiles = readdirSync(running, { withFileTypes: true }); }
  catch { /* No local list of running sessions. */ }
  for (const entry of runningFiles) {
    if (!entry.isFile() || !/^\d+\.json$/.test(entry.name)) continue;
    try {
      const session = JSON.parse(readFileSync(path.join(running, entry.name), 'utf8'));
      if (session.kind !== 'interactive' || !Number.isSafeInteger(session.pid) || session.pid <= 0 ||
        typeof session.cwd !== 'string' || !inside(path.resolve(session.cwd), root) || !sessionId.test(session.sessionId)) continue;
      process.kill(session.pid, 0);
      open.add(session.sessionId);
      if (!recent.has(session.sessionId)) recent.set(session.sessionId, { id: session.sessionId, title: 'Untitled session',
        date: Number.isFinite(session.startedAt) ? new Date(session.startedAt).toISOString() : null, reads: null, tokens: null });
    } catch { /* Closed session or incomplete metadata. */ }
  }
  for (const session of report?.sessions?.list ?? []) {
    const id = session.sessionId;
    recent.set(id, { id, title: sessionTitle(session), date: session.startedAt, analyzed: scored.has(id),
      reads: session.totals?.reads ?? 0, tokens: session.totals?.readTokens ?? 0 });
  }
  return { hasReport: Boolean(report), score: scoreEvidence(report?.health?.v1), showContext: Boolean(showContext()),
    findings: report ? findings(report, root) : [], sessions: [...recent.values()].map(session => ({ ...session, open: open.has(session.id) }))
      .sort((a, b) => String(b.date ?? '').localeCompare(String(a.date ?? ''))) };
}

export function projectSessionReads(report, id) {
  if (typeof id !== 'string' || !sessionId.test(id)) return null;
  const session = report?.sessions?.list?.find(session => session.sessionId === id);
  return session ? { files: readSummary(session) } : null;
}

function replayRead({ file, expected, reportFiles, root, home, claudeSettingsHome, oldPaths, expectedIndices }) {
  const sub = path.join(path.dirname(file), path.basename(file, '.jsonl'), 'subagents');
  const allowed = candidate => {
    if (candidate !== file && candidate !== sub &&
      !(path.dirname(candidate) === sub && /^agent-[A-Za-z0-9_-]+\.(?:jsonl|meta\.json)$/.test(path.basename(candidate)))) return null;
    try { return realpathSync(candidate) === candidate ? statSync(candidate) : null; }
    catch { return null; }
  };
  let bytes = 0;
  return resolveReadEvent({ expected, expectedIndices, file, root, home, claudeSettingsHome, oldPaths, files: reportFiles,
    readText(candidate) {
      const stat = allowed(candidate);
      if (!stat?.isFile()) return null;
      bytes += stat.size;
      if (bytes > 50 * 1024 * 1024) throw new Error('The saved chat is too large to replay.');
      return readFileSync(candidate, 'utf8');
    },
    kind: candidate => allowed(candidate)?.isDirectory() ? 'folder' : 'none',
    list: candidate => candidate === sub && allowed(candidate)?.isDirectory() ? readdirSync(candidate) : []
  });
}

if (!isMainThread && workerData?.type === 'project-evidence-read') {
  parentPort.postMessage(replayRead(workerData));
}

function exactRead(input) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { ...input, type: 'project-evidence-read' },
      resourceLimits: { maxOldGenerationSizeMb: 512 }
    });
    const timer = setTimeout(() => {
      reject(new Error('Timed out while replaying the saved read.'));
      void worker.terminate();
    }, 30_000);
    worker.once('message', resolve);
    worker.once('error', reject);
    worker.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('The saved chat no longer has a matching file read.'));
    });
  });
}

export async function projectSessionLink({ report, root, home, claudeSettingsHome, oldPaths, id, readId }) {
  if (typeof id !== 'string' || !sessionId.test(id)) throw new Error('Choose a project session.');
  const session = report?.sessions?.list?.find(session => session.sessionId === id);
  const expected = readId && session?.events?.find(event => event.kind === 'read' && readIdOf(id, event) === readId);
  if (readId && !expected) throw new Error('The report no longer has that file read.');
  const file = localSessions({ root, claudeSettingsHome, oldPaths, id, folder: session?.folder })[0]?.file;
  if (!file) throw new Error('The saved chat for this session is unavailable.');
  const command = showContext();
  if (!command) throw new Error('Opening a session needs show-context on this machine.');
  let target;
  if (expected) {
    const expectedIndices = session.events.filter(event => event.kind === 'read' && event.path === expected.path &&
      event.message === expected.message && event.thread === expected.thread && (!expected.tool || expected.tool === event.tool)).map(event => event.i);
    const reportFiles = [...new Set([...(report.map?.files ?? []).map(file => file.path),
      ...session.events.flatMap(event => [event.path, ...(event.resultPaths ?? [])]).filter(Boolean)])];
    target = await exactRead({ expected, expectedIndices, file, root, home, claudeSettingsHome, oldPaths, reportFiles });
    if (!target || target.agentId !== (expected.thread === 'main' ? undefined : expected.thread?.slice(6)))
      throw new Error('The saved chat no longer has a matching file read.');
  }
  const { stdout } = await promisify(execFile)(process.execPath, [command, '--transcript', file, '--no-open', '--no-file'], { timeout: 30_000 });
  const found = /http:\/\/127\.0\.0\.1:\d+\/[^\s]+/.exec(stdout)?.[0];
  if (!found) throw new Error('Show-context did not return a local address.');
  const url = new URL(found);
  url.searchParams.set('theme', 'dark');
  if (target) url.searchParams.set('read', JSON.stringify(target));
  return { url: url.href };
}
