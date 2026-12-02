import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { appendFileSync, closeSync, constants, fstatSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync,
  realpathSync, renameSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';

const activeRun = new AsyncLocalStorage();
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const folderOf = dir => path.join(dir, 'request-history');

export function modelRequestLocation(bin) {
  const command = bin + ' -p';
  return bin === 'claude'
    ? 'Claude Code (' + command + ') on ' + hostname() + ', using its configured model provider.'
    : 'Configured runner (' + command + ') on ' + hostname() + '. The runner controls whether a provider is contacted.';
}

export const MODEL_REQUEST_LOCATION = modelRequestLocation(process.env.CONTEXT_HEALTH_CLAUDE_BIN || 'claude');

export function withRequestHistory({ dir, root, operation, versionId, revision }, task) {
  const projectRoot = realpathSync(root);
  const id = randomUUID();
  const header = { id, startedAt: new Date().toISOString(), operation, projectRoot, ...(versionId && { versionId }),
    ...(revision && { revision }) };
  const folder = folderOf(dir);
  const file = path.join(folder, id + '.jsonl');
  const meta = path.join(folder, id + '.json');
  let started = false;
  const write = step => {
    try {
      if (!started) {
        mkdirSync(folder, { mode: 0o700, recursive: true });
        const info = lstatSync(folder);
        if (!info.isDirectory() || (info.mode & 0o077)) return;
        writeFileSync(file, JSON.stringify(step) + '\n', { flag: 'wx', mode: 0o600 });
        writeFileSync(meta, JSON.stringify(header), { flag: 'wx', mode: 0o600 });
        started = true;
      } else {
        appendFileSync(file, JSON.stringify(step) + '\n', { flag: constants.O_WRONLY | constants.O_APPEND | constants.O_NOFOLLOW });
      }
    } catch {
      // Recording must not interrupt a project run if the private data folder cannot be written.
    }
  };
  const linkBatch = batchId => {
    if (!started) return;
    try {
      const temp = meta + '.tmp';
      writeFileSync(temp, JSON.stringify({ ...header, batchId }), { flag: 'wx', mode: 0o600 });
      renameSync(temp, meta);
    } catch { /* The requests remain available without a batch link. */ }
  };
  return activeRun.run(write, () => task({ linkBatch }));
}

export function recordRequest({ label, prompt, input, cwd, tools, location = MODEL_REQUEST_LOCATION, files, note }) {
  const write = activeRun.getStore();
  if (!write) return;
  let resolved = cwd;
  try { resolved = cwd && realpathSync(cwd); } catch { /* The runner may have removed its temporary folder. */ }
  write({ label, prompt, input, cwd: resolved, location, tools, ...(files && { files }), ...(note && { note }),
    requestedAt: new Date().toISOString() });
}

function readPrivate(file) {
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | constants.O_NOFOLLOW);
    const info = fstatSync(fd);
    if (!info.isFile() || (info.mode & 0o077)) return null;
    return readFileSync(fd, 'utf8');
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export function inspectRequestHistory({ dir, root, operation, versionId, runId }) {
  const folder = folderOf(dir);
  const projectRoot = realpathSync(root);
  let entries = [];
  try {
    const info = lstatSync(folder);
    if (info.isDirectory() && !(info.mode & 0o077)) entries = readdirSync(folder);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const runs = [];
  let recorded;
  for (const file of entries) {
    if (!file.endsWith('.json')) continue;
    const id = file.slice(0, -5);
    if (!uuid.test(id)) continue;
    let header;
    try { header = JSON.parse(readPrivate(path.join(folder, file))); } catch { continue; }
    if (!header) continue;
    const { projectRoot: owner, operation: kind, ...meta } = header;
    if (owner !== projectRoot || kind !== operation || meta.id !== id || (meta.versionId ?? null) !== (versionId ?? null)) continue;
    runs.push(meta);
    if (id === runId) {
      const contents = readPrivate(path.join(folder, id + '.jsonl'));
      if (contents === null) throw new Error('The saved requests for this run could not be read.');
      // The last record may still be written while the owner opens the inspector.
      recorded = { id, steps: contents.split('\n').slice(0, -1).map(line => JSON.parse(line)) };
    }
  }
  if (runId && !recorded) throw new Error('No recorded requests match this project, operation and version.');
  runs.sort((left, right) => right.startedAt.localeCompare(left.startedAt));
  return { runs, ...(recorded && { recorded }) };
}

export async function prepareRequestPreview(runs, task) {
  try {
    return await task();
  } catch (error) {
    if (!runs.length || ['EACCES', 'EPERM'].includes(error.code) || error.status === 403) throw error;
    return { steps: [], note: 'The current preview could not be prepared. ' + error.message };
  }
}
