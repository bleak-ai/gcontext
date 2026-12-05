import path from 'node:path';
import { collect, listFiles } from './collect.mjs';
import { readConfig } from './context-files.mjs';
import { dataRootOf, projectKey, readJson } from './data-folder.mjs';
import { findDuplicates } from './duplicates.mjs';
import { findGroups } from './groups.mjs';
import { DEFAULT_IGNORE } from './ignore.mjs';
import { describeAnalysisRequest, findIntents, runClaude } from './intents.mjs';
import { buildMap } from './map.mjs';
import { findNeeds } from './needs.mjs';
import { findRecurring } from './recurring.mjs';
import { parseInParallel } from './session-workers.mjs';
import { readSessions } from './sessions.mjs';

export function analysisSettings(root, saved, values = {}) {
  const abs = value => path.resolve(value);
  return {
    root,
    oldPaths: values['old-path'] ? values['old-path'].map(abs) : (saved.oldPaths || []),
    config: values.config != null ? abs(values.config) : (saved.config ?? null),
    sessions: values.sessions ?? saved.sessions ?? '20',
    intentsModel: values['intents-model'] ?? saved.intentsModel ?? 'sonnet',
    claudeSettingsHome: values['claude-settings-home'] != null ? abs(values['claude-settings-home']) : (saved.claudeSettingsHome ?? null),
    cache: values.cache != null ? abs(values.cache) : (saved.cache ?? null),
    fixSessions: saved.fixSessions || [],
    ignore: saved.ignore ?? [...DEFAULT_IGNORE]
  };
}

export function applyMap(model, built) {
  model.contextFiles = built.contextFiles;
  model.contextRules = built.contextRules;
  model.totals.contextFiles = built.contextFiles.length;
  model.totals.contextTokens = built.contextFiles.reduce((total, file) => total + file.tokens, 0);
  model.map = built.map;
}

export async function readAnalysisProject({ root, home, claudeSettingsHome, settings, cacheDir, config, readOnly }) {
  const { files } = listFiles(root);
  const sessionArgs = { root, home, claudeSettingsHome, oldPaths: settings.oldPaths, files, skipIds: settings.fixSessions, cacheDir, readOnly };
  // Workers save parsed sessions. Inspection parses uncached sessions in memory.
  if (!readOnly) await parseInParallel(sessionArgs);
  const { report: sessions, memory } = readSessions(sessionArgs);
  const collected = collect({ root, home, claudeSettingsHome, config });
  applyMap(collected, buildMap({ root, model: collected, files, sessions, config }));
  collected.sessions = sessions;
  return { files, sessions, memory, collected };
}

export async function analysisModelSteps({ model, memory, limit, checks, options }) {
  const calls = { ok: 0, failed: 0 };
  const call = async request => {
    const result = await runClaude(request);
    calls[result.ok ? 'ok' : 'failed'] += 1;
    return result;
  };
  const common = { ...options, call };
  model.intents = await findIntents({ sessions: model.sessions, memory, options: { ...common, limit, savedOnly: options.readOnly } });
  const intentsPending = common.inspect && model.intents.totals.notAnalysed > 0;
  model.needs = await findNeeds({ model, memory, options: { ...common, intentsPending }, keep: checks });
  model.groups = await findGroups({ model, options: { ...common, intentsPending } });
  model.duplicates = await findDuplicates({ model, options: { ...common, intentsPending } });
  // The recurring intents of the project: one call per run, after the groups (src/recurring.mjs).
  model.recurring = await findRecurring({ model, options: { ...common, intentsPending } });
  return calls;
}

export async function quietAnalysis(task) {
  const log = console.log;
  console.log = () => {};
  try { return await task(); } finally { console.log = log; }
}

export async function previewAnalysis({ root, dir, toolRoot, home }) {
  let saved = readJson(path.join(dir, 'settings.json'), {});
  if (saved.root && saved.root !== root) saved = {};
  const settings = analysisSettings(root, saved);
  const limit = Number(settings.sessions);
  if (!Number.isInteger(limit) || limit < 1) throw new Error('The saved session limit must be a whole number of 1 or more.');
  const claudeSettingsHome = settings.claudeSettingsHome || path.join(home, '.claude');
  const cacheDir = settings.cache || path.join(dataRootOf(toolRoot, home), '.cache', projectKey(root));
  const config = settings.config == null ? null : readConfig(settings.config, root);
  const steps = [];
  await quietAnalysis(async () => {
    const { memory, collected } = await readAnalysisProject({ root, home, claudeSettingsHome, settings, cacheDir, config, readOnly: true });
    // Load the cache like a normal run. The read-only session parser and the no-calls model pipeline both avoid writes.
    await analysisModelSteps({ model: collected, memory, limit, options: { model: settings.intentsModel, cacheDir, allowCalls: false,
      inspect: request => steps.push(describeAnalysisRequest(request)) } });
  });
  return { steps, ...(!steps.length && { note: 'No model requests are due for the current sessions and files.' }) };
}
