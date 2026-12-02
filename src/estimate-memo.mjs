// The saved answer of `--estimate`. The dashboard asks for the estimate each time a project page opens, and the full
// work reads every session and every project file (seconds on a real project). So the answer is kept in
// <cacheDir>/estimate.json, with what it depended on, and it is given again while all of that is the same.
//
// What it depended on is recorded, not listed by hand: while the estimate runs, the file functions of node:fs and the
// git calls are watched, and each file, folder and git answer that the run saw becomes a dep:
//   s: a file or folder that the run read or checked: the kind, and for a file its size, mtime, change time and inode
//   l: a folder that the run listed: the names in it
//   r: a path that the run resolved: the real path
//   x: a git command that the run made, in its working folder: a hash of its output
// The key holds what does not come from a file: the settings of the run, the folders, the environment and the code of
// the tool. The saved answer counts only when the key is the same and each dep is the same today. So a new or changed
// session, a changed setting, a new model answer in the cache (a new report) or a changed context file each give a
// new answer at once.
//
// What can never give a stale answer:
// - Any other way to read (fs.promises, the callback functions, opendirSync, readlinkSync, accessSync, a stream, any
//   other child process) marks the run as not reusable, and nothing is saved. Only the cache folder itself is exempt.
// - The saved file is data, never a command: a git dep is replayed only when its arguments are one of the few read-only
//   forms in ALLOWED_GIT, with fixed options from this file. Any other dep, or odd content, means no saved answer.
import { execFileSync } from 'node:child_process';
import childProcess from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSION = 2;
const sha = value => createHash('sha256').update(value).digest('hex');
const WATCHED = ['readFileSync', 'statSync', 'lstatSync', 'existsSync', 'readdirSync', 'realpathSync', 'openSync'];
// Reads that the memo cannot record. A call outside the cache folder makes the run not reusable.
const UNWATCHED = ['accessSync', 'opendirSync', 'readlinkSync', 'createReadStream', 'watch', 'watchFile',
  'readFile', 'stat', 'lstat', 'readdir', 'realpath', 'open', 'access', 'exists', 'opendir', 'readlink'];
const UNWATCHED_PROMISES = ['readFile', 'stat', 'lstat', 'readdir', 'realpath', 'open', 'access', 'opendir', 'readlink', 'watch'];
const PROCESSES = ['spawnSync', 'execSync', 'spawn', 'exec', 'execFile', 'fork'];
const real = {
  ...Object.fromEntries([...WATCHED, ...UNWATCHED].map(name => [name, fs[name]])),
  native: fs.realpathSync.native,
  promises: Object.fromEntries(UNWATCHED_PROMISES.map(name => [name, fs.promises[name]])),
  process: Object.fromEntries([...PROCESSES, 'execFileSync'].map(name => [name, childProcess[name]])),
  execFileSync
};

// The git commands that a saved answer may replay: `git -C <absolute folder> <one of these>`. Nothing else runs.
const ALLOWED_GIT = [
  ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  ['rev-parse', '--show-toplevel'],
  ['rev-parse', '--path-format=absolute', '--git-common-dir']
];
const isAllowedGit = args => Array.isArray(args) && args.length >= 3 && args[0] === '-C' && typeof args[1] === 'string'
  && path.isAbsolute(args[1]) && !args[1].includes('\0')
  && ALLOWED_GIT.some(tail => tail.length === args.length - 2 && tail.every((word, i) => args[i + 2] === word));
// The fixed options of a replay. Only the working folder comes from the saved file, and it must be an absolute path.
const GIT_OPTIONS = { maxBuffer: 1024 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], shell: false };

const sigOf = file => {
  try {
    const stat = real.statSync(file, { bigint: true });
    return stat.isFile() ? `file:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}:${stat.ino}` : stat.isDirectory() ? 'folder' : 'other';
  } catch { return 'none'; }
};
const namesOf = dir => { try { return real.readdirSync(dir).sort().join('\0'); } catch { return null; } };
const realOf = file => { try { return real.realpathSync(file); } catch { return null; } };
const outputHash = out => sha(Buffer.isBuffer(out) ? out : Buffer.from(String(out ?? ''), 'utf8'));
const gitAnswer = (args, cwd) => {
  if (!isAllowedGit(args) || typeof cwd !== 'string' || !path.isAbsolute(cwd)) return undefined;
  try { return outputHash(real.execFileSync('git', args, { ...GIT_OPTIONS, cwd })); } catch { return 'error'; }
};

// The code of the tool: a change of any file in src/, vendor/ or bin/ makes the saved answer old.
function codeStamp() {
  const top = fileURLToPath(new URL('..', import.meta.url));
  const hash = createHash('sha256');
  const walk = dir => {
    let entries;
    try { entries = real.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.isFile()) hash.update(file).update('\0').update(real.readFileSync(file)).update('\0');
    }
  };
  for (const dir of ['src', 'vendor', 'bin']) walk(path.join(top, dir));
  return hash.digest('hex');
}

// One saved dep as it is today, or undefined for a dep of an unknown form.
function now(dep) {
  if (!Array.isArray(dep)) return undefined;
  const [type, name, , cwd] = dep;
  if (type === 'x') return gitAnswer(name, cwd);
  if (typeof name !== 'string' || !path.isAbsolute(name)) return undefined;
  return type === 's' ? sigOf(name) : type === 'l' ? namesOf(name) : type === 'r' ? realOf(name) : undefined;
}

export function estimateMemo({ cacheDir, parts }) {
  const file = path.join(cacheDir, 'estimate.json');
  // The parse cache of the sessions is derived data: its own deps (the session files) are seen when it is checked.
  const skip = [file, `${path.join(cacheDir, 'sessions')}${path.sep}`, path.join(cacheDir, 'sessions')];
  const key = sha(JSON.stringify([VERSION, codeStamp(), process.env.HOME ?? null, process.env.GCONTEXT_DATA_DIR ?? null, ...parts]));

  // The saved answer, or null. Odd content is a missing answer, never a crash.
  const load = () => {
    try {
      const saved = JSON.parse(real.readFileSync(file, 'utf8'));
      if (saved?.key !== key || !Array.isArray(saved.deps) || saved.answer == null || typeof saved.answer !== 'object' || Array.isArray(saved.answer)) return null;
      // Git last: it is the slowest check.
      const deps = [...saved.deps.filter(dep => !Array.isArray(dep) || dep[0] !== 'x'), ...saved.deps.filter(dep => Array.isArray(dep) && dep[0] === 'x')];
      for (const dep of deps) {
        const value = now(dep);
        if (value === undefined || value !== dep[2]) return null;
      }
      return saved.answer;
    } catch { return null; }
  };

  // Watch the file functions and git while `task` runs, then save its answer with the deps.
  const record = async task => {
    const deps = new Map();
    let ok = true;
    const pathOf = value => (value instanceof URL ? fileURLToPath(value) : Buffer.isBuffer(value) ? value.toString() : typeof value === 'string' ? value : null);
    const skipped = full => skip.some(item => full === item || full.startsWith(item));
    const note = (type, value, make) => {
      const name = pathOf(value);
      if (name == null) { ok = false; return; }
      const full = path.resolve(name);
      if (skipped(full)) return;
      const id = `${type}\0${full}`;
      if (!deps.has(id)) deps.set(id, [type, full, make(full)]);
    };
    // A read that cannot be recorded: fine inside the cache folder, else no saved answer.
    const blind = target => {
      const name = pathOf(target);
      if (name == null || !skipped(path.resolve(name))) ok = false;
    };
    const watch = {
      readFileSync: (target, ...rest) => { note('s', target, sigOf); return real.readFileSync(target, ...rest); },
      statSync: (target, ...rest) => { note('s', target, sigOf); return real.statSync(target, ...rest); },
      lstatSync: (target, ...rest) => { note('s', target, sigOf); return real.lstatSync(target, ...rest); },
      existsSync: target => { note('s', target, sigOf); return real.existsSync(target); },
      openSync: (target, ...rest) => { note('s', target, sigOf); return real.openSync(target, ...rest); },
      readdirSync: (target, ...rest) => { note('l', target, namesOf); return real.readdirSync(target, ...rest); },
      realpathSync: Object.assign((target, ...rest) => { note('r', target, realOf); return real.realpathSync(target, ...rest); },
        { native: (target, ...rest) => { note('r', target, realOf); return real.native(target, ...rest); } }),
      ...Object.fromEntries(UNWATCHED.map(name => [name, (target, ...rest) => { blind(target); return real[name](target, ...rest); }]))
    };
    const promises = Object.fromEntries(UNWATCHED_PROMISES.map(name => [name, (target, ...rest) => { blind(target); return real.promises[name](target, ...rest); }]));
    const processes = Object.fromEntries(PROCESSES.map(name => [name, (...rest) => { ok = false; return real.process[name](...rest); }]));
    const git = (command, args, options) => {
      const cwd = path.resolve(options?.cwd ?? process.cwd());
      const id = `x\0${JSON.stringify([args, cwd])}`;
      if (command !== 'git' || !isAllowedGit(args)) ok = false;
      let out;
      try { out = real.execFileSync(command, args, options); } catch (error) {
        if (command === 'git') deps.set(id, ['x', args, 'error', cwd]);
        throw error;
      }
      if (command === 'git') deps.set(id, ['x', args, outputHash(out), cwd]);
      return out;
    };
    const restore = () => {
      Object.assign(fs, Object.fromEntries([...WATCHED, ...UNWATCHED].map(name => [name, real[name]])));
      fs.realpathSync.native = real.native;
      Object.assign(fs.promises, real.promises);
      Object.assign(childProcess, real.process);
      syncBuiltinESMExports();
    };
    Object.assign(fs, watch);
    Object.assign(fs.promises, promises);
    Object.assign(childProcess, processes, { execFileSync: git });
    syncBuiltinESMExports();
    let answer;
    try { answer = await task(); } finally { restore(); }
    if (ok) {
      const temp = `${file}.${process.pid}.tmp`;
      try {
        fs.mkdirSync(cacheDir, { recursive: true });
        fs.writeFileSync(temp, JSON.stringify({ key, deps: [...deps.values()], answer }), { mode: 0o600 });
        fs.renameSync(temp, file);
      } catch { try { fs.unlinkSync(temp); } catch { /* not written */ } }
    }
    return answer;
  };

  return { load, record };
}
