// A project that has a handbook of gcontext. At the start of each session, the start hook of gcontext gives Claude Code
// one text (additionalContext): the rules text of gcontext, a blank line, then the start page of the handbook. In some
// sessions it adds the list of the new captures after it. That text is not an instruction file of Claude Code, so the
// collection of the start load does not see it by itself. This file says what the hook loads, as near as the files on
// disk allow.
//
// What the hook does (gcontext: src/local/events.ts, src/local/recent.ts function start, src/local/registry.ts):
// - It finds the project the way `projectRoot` does: the real path of the working folder, then up to the first folder
//   that has a `.git` entry. So a subfolder or a symbolic link of the project finds the same registration.
// - It runs only for a project with a registration in the phase "active". The data folder of gcontext is
//   GCONTEXT_DATA_DIR, else ~/.gcontext, and the registration is .local/projects/<24 hex of the path>/project.json.
// - It always reads <project>/handbook/index.md. A handbook folder named in the settings of gcontext does not count.
// - Its rules text is src/local/start.md of the gcontext package, with {{handbook}} replaced by <project>/handbook.
//   The package is the one that the SessionStart hook command in the settings of Claude Code runs: bin/gcontext.js
//   runs the sources in a checkout (it has src/cli/gcontext.ts) and dist/ in an installed package.
// - With no such hook in the settings, or with `disableAllHooks`, nothing loads.
// - The list of new captures changes with each session, so it is not counted.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const readJson = file => { try { return JSON.parse(readFileSync(file, 'utf8')); } catch { return null; } };
const read = file => { try { return readFileSync(file, 'utf8'); } catch { return null; } };
const isFile = file => { try { return statSync(file).isFile(); } catch { return false; } };
const real = file => { try { return realpathSync(file); } catch { return null; } };
const hasEntry = file => { try { lstatSync(file); return true; } catch { return false; } };

// The words of a shell command: plain words and words in single or double quotes.
const words = command => [...command.matchAll(/'([^']*)'|"([^"]*)"|(\S+)/g)].map(match => match[1] ?? match[2] ?? match[3]);

// The project folder as the hook finds it (projectRoot of gcontext), or null when no folder above has a `.git` entry.
export function hookProject(folder) {
  let dir = real(folder);
  if (!dir) return null;
  while (!hasEntry(path.join(dir, '.git')) && path.dirname(dir) !== dir) dir = path.dirname(dir);
  return hasEntry(path.join(dir, '.git')) ? dir : null;
}

// The rules file of the gcontext package that a SessionStart hook in the settings of Claude Code runs. `null` when the
// settings have no such hook, and `false` when `disableAllHooks` turns all hooks off.
function rulesFile({ project, claudeSettingsHome }) {
  const settings = [path.join(claudeSettingsHome, 'settings.json'), path.join(project, '.claude', 'settings.json'), path.join(project, '.claude', 'settings.local.json')]
    .map(readJson);
  if (settings.some(item => item?.disableAllHooks === true)) return false;
  for (const data of settings) {
    const groups = data?.hooks?.SessionStart;
    for (const hook of Array.isArray(groups) ? groups.flatMap(group => (Array.isArray(group?.hooks) ? group.hooks : [])) : []) {
      if (typeof hook?.command !== 'string') continue;
      const parts = words(hook.command);
      if (!parts.includes('local-event') || !parts.includes('SessionStart')) continue;
      for (const part of parts) {
        if (!path.isAbsolute(part) || !/(^|\/)gcontext(\.js)?$/.test(part)) continue;
        const script = real(part);
        if (!script) continue;
        const pkg = path.dirname(path.dirname(script));
        const rules = existsSync(path.join(pkg, 'src', 'cli', 'gcontext.ts')) ? path.join(pkg, 'src', 'local', 'start.md') : path.join(pkg, 'dist', 'src', 'local', 'start.md');
        if (isFile(rules)) return rules;
      }
    }
  }
  return null;
}

function registrationOf(project, home) {
  const data = process.env.GCONTEXT_DATA_DIR ? path.resolve(process.env.GCONTEXT_DATA_DIR) : path.join(home, '.gcontext');
  const registration = readJson(path.join(data, '.local', 'projects', createHash('sha256').update(project).digest('hex').slice(0, 24), 'project.json'));
  return registration?.project === project && registration.phase === 'active' ? registration : null;
}

// True when the project has a handbook of gcontext: a registration of this exact folder, in any phase. The viewer
// finds a handbook the same way (viewer/server/health.ts rootOf), so the screen and its texts agree.
export function hasHandbook(project, home) {
  const data = process.env.GCONTEXT_DATA_DIR ? path.resolve(process.env.GCONTEXT_DATA_DIR) : path.join(home, '.gcontext');
  return readJson(path.join(data, '.local', 'projects', createHash('sha256').update(project).digest('hex').slice(0, 24), 'project.json'))?.project === project;
}

// Only load a companion selected by the user's Claude Code settings. Project files can disable hooks
// but cannot supply executable code to the dashboard process.
export function analysisCompanionPath(claudeSettingsHome) {
  const settings = readJson(path.join(claudeSettingsHome, 'settings.json'));
  if (settings?.disableAllHooks || !Array.isArray(settings?.hooks?.SessionEnd)) return null;
  for (const group of settings.hooks.SessionEnd) {
    for (const hook of Array.isArray(group?.hooks) ? group.hooks : []) {
      if (typeof hook?.command !== 'string') continue;
      const parts = words(hook.command);
      if (parts.slice(-3).join(' ') !== 'local-event claude SessionEnd') continue;
      const bin = parts.at(-4);
      if (!bin || !path.isAbsolute(bin) || !/(^|\/)gcontext(\.js)?$/.test(bin)) continue;
      const script = real(bin);
      if (!script) continue;
      const pkg = path.dirname(path.dirname(script));
      if (readJson(path.join(pkg, 'package.json'))?.name === '@bleak-ai/gcontext') return pkg;
    }
  }
  return null;
}

export function hasAnalysisHook({ root, home }) {
  if (hookProject(root) !== root || !registrationOf(root, home)) return false;
  return ['settings.json', 'settings.local.json'].every(file =>
    readJson(path.join(root, '.claude', file))?.disableAllHooks !== true);
}

export async function readAnalysisCompanion(pkg, dataRoot) {
  const moduleUrl = value => pathToFileURL(path.join(pkg, value)).href;
  const tools = existsSync(path.join(pkg, 'src', 'cli', 'gcontext.ts'))
    ? await (await import(moduleUrl('bin/dev.js'))).load('health-tools')
    : await import(moduleUrl('dist/health-tools.js'));
  if (!tools.healthCommand()) return null;
  const shared = tools.healthData();
  return shared && (real(shared) ?? path.resolve(shared)) === (real(dataRoot) ?? path.resolve(dataRoot)) ? tools : null;
}

// What the start hook of the active handbook loads: { page, text, via }, or null. `page` is the start page (the map
// starts there), `text` is what the hook gives as far as the files on disk tell it, `via` says what is counted.
// `realRoot`: the project folder of today, where the registration and the hook settings are looked up.
// `root`: the folder that is collected. It is a copy of an old commit in the proof (src/history.mjs), so the page is
// read there. `at`: the time of that commit. A commit before the registration (`since`) had no start hook.
export function gcontextStart({ root, realRoot = root, home, claudeSettingsHome, at = null }) {
  const project = hookProject(realRoot);
  if (!project) return null;
  const registration = registrationOf(project, home);
  if (!registration) return null;
  if (at != null && typeof registration.since === 'string' && Date.parse(at) < Date.parse(registration.since)) return null;
  const rules = rulesFile({ project, claudeSettingsHome });
  if (!rules) return null;
  // The same place in the collected folder: <root> stands for the real path of <realRoot>.
  const page = path.resolve(root, path.relative(real(realRoot) ?? realRoot, project), 'handbook', 'index.md');
  const guide = isFile(page) ? read(page) : null;
  if (guide == null) return null;
  const rulesText = read(rules)?.replaceAll('{{handbook}}', path.join(project, 'handbook'));
  if (!rulesText) return null;
  return { page, text: `${rulesText}\n\n${guide}`, via: 'gcontext start hook: its rules text, then this page. The list of new captures changes with each session and is not counted' };
}
