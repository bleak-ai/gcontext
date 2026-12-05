// The parse cache of the sessions. A real project can have 1 GB of session files, and reading and parsing them all
// takes seconds. So each parsed session is kept in <cacheDir>/sessions/<session id>-<hash of its folder>.json.
// The file has two lines. The first line holds:
//   key:  what the parse used besides the files on disk: the code of the parse, the roots, the home folders and the
//         session folder.
//   file: the session file.
//   deps: each thing that the parse looked at, with what it saw:
//         s: a file that it read: its size, mtime, change time and inode (or that it is missing)
//         k: a path that it checked: its kind (file, folder, other, none)
//         l: a folder that it listed: the names in it
//         f: a project path that it looked up in the list of project files: in the list or not
// The second line holds the parsed session. A saved parse counts only when its key is the same and each dep is still
// the same. Else the session is parsed again and the file is written again. So a new or changed session file, a new
// subagent file, a project file that the parse read and that changed, or a new project file that the parse asked
// about each make a new parse. A new project file that the parse never asked about changes nothing.
// The files hold the full messages and the texts of the files that the session read, so only the owner can read them
// (mode 0600, like the session files of Claude Code), and the saved parse of a session file that is gone is removed.
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { TOKEN_METHOD, tokens } from './collect.mjs';

const VERSION = 4;
const sha = text => createHash('sha256').update(text).digest('hex');

// The code of the parse: a change of it makes each saved parse old. From src/collect.mjs the parse uses only the token
// count, so only that function counts, not the whole file.
let codeStamp = null;
function code() {
  if (codeStamp) return codeStamp;
  const files = ['./sessions.mjs', './session-cache.mjs', '../vendor/show-context/shell-kind.mjs'];
  codeStamp = sha([...files.map(file => { try { return readFileSync(new URL(file, import.meta.url), 'utf8'); } catch { return file; } }),
    String(tokens), TOKEN_METHOD].join('\0'));
  return codeStamp;
}

const kindOf = file => {
  try {
    const stat = statSync(file);
    return stat.isFile() ? 'file' : stat.isDirectory() ? 'folder' : 'other';
  } catch { return 'none'; }
};
// The change time (ctime) changes on each write, also when the size stays and the mtime is set back.
const fileSig = file => {
  try {
    const stat = statSync(file, { bigint: true });
    return stat.isFile() ? `file:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.ino}` : stat.isDirectory() ? 'folder' : 'other';
  } catch { return 'none'; }
};
const listOf = dir => { try { return readdirSync(dir).sort(); } catch { return null; } };

// The reads of one parse. Each read is recorded before it happens, so a file that changes during the parse makes a
// dep that does not match the next time: the session is parsed again, never kept old.
export function tracker() {
  const deps = new Map();
  const note = (type, name, value) => { const id = `${type}\0${name}`; if (!deps.has(id)) deps.set(id, [type, name, value]); };
  return {
    deps: () => [...deps.values()],
    readText(file) {
      note('s', file, fileSig(file));
      try { return readFileSync(file, 'utf8'); } catch { return null; }
    },
    kind(file) {
      const kind = kindOf(file);
      note('k', file, kind);
      return kind;
    },
    list(dir) {
      const found = listOf(dir);
      note('l', dir, found?.join('\0') ?? null);
      return found ?? [];
    },
    listed(fileSet, rel) {
      const has = fileSet.has(rel);
      note('f', rel, has);
      return has;
    }
  };
}

const same = ([type, name, value], fileSet) => (type === 's' ? fileSig(name) : type === 'k' ? kindOf(name)
  : type === 'l' ? listOf(name)?.join('\0') ?? null : type === 'f' ? fileSet.has(name) : undefined) === value;

export function cacheKey(parts) {
  return sha(JSON.stringify([VERSION, code(), ...parts]));
}

const folderOf = cacheDir => path.join(cacheDir, 'sessions');
const fileOf = (cacheDir, sessionId, folderDir) => path.join(folderOf(cacheDir), `${sessionId}-${sha(folderDir).slice(0, 8)}.json`);

// The saved file as { header, rest }, or null. The header line is small, so a check reads no big JSON.
function readSaved(cacheDir, sessionId, folderDir) {
  let text;
  try { text = readFileSync(fileOf(cacheDir, sessionId, folderDir), 'utf8'); } catch { return null; }
  const end = text.indexOf('\n');
  if (end < 0) return null;
  try { return { header: JSON.parse(text.slice(0, end)), rest: text.slice(end + 1) }; } catch { return null; }
}

// A saved file with the right key and odd content (a dep that is not a list, for example) is a missing file, never a crash.
const current = (saved, key, fileSet) => {
  try {
    return saved?.header?.key === key && Array.isArray(saved.header.deps)
      && saved.header.deps.every(dep => Array.isArray(dep) && typeof dep[1] === 'string' && same(dep, fileSet));
  } catch { return false; }
};

// The form that readSessions needs: a skip reason, or a parse with its report and its texts.
const isObject = value => value != null && typeof value === 'object' && !Array.isArray(value);
// A session that an agent started keeps its short form (`agent`): an older parse without it is parsed again.
const usable = value => isObject(value) && ((typeof value.skip === 'string' && (value.skip !== 'headless' || isObject(value.agent)))
  || (isObject(value.report) && isObject(value.report.totals) && Array.isArray(value.report.events) && Array.isArray(value.report.startLoad)
    && Array.isArray(value.report.messages) && isObject(value.memory) && typeof value.file === 'string'));

// True when the saved parse of the session can be used as it is.
export function isSaved(cacheDir, sessionId, folderDir, key, fileSet) {
  return Boolean(cacheDir) && current(readSaved(cacheDir, sessionId, folderDir), key, fileSet);
}

// The saved parse, or null when it is missing, damaged or old.
export function loadParse(cacheDir, sessionId, folderDir, key, fileSet) {
  if (!cacheDir) return null;
  const saved = readSaved(cacheDir, sessionId, folderDir);
  if (!current(saved, key, fileSet)) return null;
  let value;
  try { value = JSON.parse(saved.rest); } catch { return null; }
  return usable(value) ? value : null;
}

// True when the cache folder can take a saved parse. The parse in worker threads (src/session-workers.mjs) needs it:
// with no saved parse, the work of the workers is lost and the sessions are parsed twice.
export function canSave(cacheDir) {
  if (!cacheDir) return false;
  const dir = folderOf(cacheDir);
  const probe = path.join(dir, `.probe.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`);
  try {
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    writeFileSync(probe, '', { mode: 0o600 });
  } catch { return false; }
  try { unlinkSync(probe); } catch { /* the probe file of this run only */ }
  return true;
}

// Write to a new file and rename it, so a reader at the same time (the dashboard and a run) never sees half a file.
// A cache that cannot be written is no error: the next run parses again.
export function saveParse(cacheDir, sessionId, folderDir, key, deps, value, sessionFile) {
  if (!cacheDir) return false;
  const file = fileOf(cacheDir, sessionId, folderDir);
  const temp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  try {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(temp, `${JSON.stringify({ key, file: sessionFile, deps })}\n${JSON.stringify(value)}`, { mode: 0o600 });
    renameSync(temp, file);
    return true;
  } catch {
    try { unlinkSync(temp); } catch { /* not written */ }
    return false;
  }
}

// The first line of a saved file, read in small parts: a saved parse can be many megabytes.
function headerOf(file) {
  let fd = null;
  try {
    fd = openSync(file, 'r');
    const parts = [];
    const buffer = Buffer.alloc(64 * 1024);
    for (let at = 0; ;) {
      const count = readSync(fd, buffer, 0, buffer.length, at);
      if (!count) return null;
      const end = buffer.subarray(0, count).indexOf(10);
      parts.push(Buffer.from(buffer.subarray(0, end < 0 ? count : end)));
      if (end >= 0) return JSON.parse(Buffer.concat(parts).toString('utf8'));
      at += count;
    }
  } catch { return null; } finally { if (fd != null) closeSync(fd); }
}

// Remove the saved parse of each session file that is gone. Only the files of this cache folder that name a session
// file are touched: a saved parse whose session file still exists stays, also when this run did not read its folder.
// Leftover temporary files of a run that stopped are removed too.
export function pruneParses(cacheDir) {
  if (!cacheDir) return;
  const dir = folderOf(cacheDir);
  let names;
  try { names = readdirSync(dir); } catch { return; }
  for (const name of names) {
    const file = path.join(dir, name);
    let remove = false;
    if (name.endsWith('.tmp')) {
      const pid = Number(name.split('.').at(-3));
      remove = Number.isInteger(pid) && !alive(pid);
    } else if (/^[^/]+-[0-9a-f]{8}\.json$/.test(name)) {
      const header = headerOf(file);
      remove = typeof header?.file === 'string' && path.isAbsolute(header.file) && kindOf(header.file) === 'none';
    }
    if (remove) { try { unlinkSync(file); } catch { /* removed by another run */ } }
  }
}

const alive = pid => { try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; } };
