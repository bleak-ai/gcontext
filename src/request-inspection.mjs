// The model requests of a project. The library agent-trace runs each `claude -p` call and records it.
// A recorded run is a trace in <project data dir>/traces. The dashboard shows it with the <agent-trace> viewer.
// The preview ("What would run") is built here in context-health, before any call.
import { realpathSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { configure, fileStore, withRun } from '@bernatsampera/agent-trace';

// The library reads AGENT_TRACE_CLAUDE_BIN. CONTEXT_HEALTH_CLAUDE_BIN keeps working (the tests use a fake claude).
if (process.env.CONTEXT_HEALTH_CLAUDE_BIN) process.env.AGENT_TRACE_CLAUDE_BIN = process.env.CONTEXT_HEALTH_CLAUDE_BIN;

// A call outside a recorded run (--read-only, --no-save, --out) writes no trace. Without this, the library
// would write it to .agent-trace in the current folder, which can be the project.
configure({ store: {
  async append() {},
  async listRuns() { return []; },
  async readRun(id) { throw new Error('Run not found: ' + id); }
} });

// Env of a parent Claude Code session. A call must not join that session. agent-trace removes it for its own calls.
// The fix agent and find mode still start claude here (see fix-worktree.mjs and map-find.mjs), so they need it too.
export const PARENT_ENV = ['CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_PID', 'CLAUDE_CODE_ENTRYPOINT',
  'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_EMIT_SESSION_STATE_EVENTS', 'CLAUDE_CODE_SESSION_ATTENDED'];

export function modelRequestLocation(bin) {
  const command = bin + ' -p';
  return bin === 'claude'
    ? 'Claude Code (' + command + ') on ' + hostname() + ', using its configured model provider.'
    : 'Configured runner (' + command + ') on ' + hostname() + '. The runner controls whether a provider is contacted.';
}

export const MODEL_REQUEST_LOCATION = modelRequestLocation(process.env.CONTEXT_HEALTH_CLAUDE_BIN || 'claude');

export const traceFolder = dir => path.resolve(dir, 'traces');
const stores = new Map();
// One store for each folder, so the dashboard and its child runs read and write the same files.
export function traceStore(dir) {
  const folder = traceFolder(dir);
  if (!stores.has(folder)) stores.set(folder, fileStore(folder));
  return stores.get(folder);
}

const LABELS = { analysis: 'Analyze sessions', benchmark: 'Run benchmark questions', intents: 'Generate from intents',
  generate: 'Generate from project', fix: 'Draft edits' };

// Record every model call of task as one run of the project.
export function traceRun({ dir, root, operation, versionId, revision }, task) {
  const meta = { operation, projectRoot: realpathSync(root), ...(versionId && { versionId }),
    ...(revision != null && { revision: String(revision) }) };
  return withRun(LABELS[operation] ?? operation, task, { store: traceStore(dir), meta });
}

// The recorded runs of one action of the project, newest first.
export async function listTraceRuns({ dir, root, operation, versionId }) {
  const meta = { operation, projectRoot: realpathSync(root), ...(versionId && { versionId }) };
  const runs = await traceStore(dir).listRuns({ meta });
  // A run of the project without a version must not show for a saved version, and the other way round.
  return runs.filter(run => (run.meta?.versionId ?? null) === (versionId ?? null))
    .map(({ id, label, startedAt, status, callCount, meta: { operation: _, projectRoot: __, ...meta } = {} }) =>
      ({ id, label, startedAt, status, callCount, ...meta }));
}

export async function prepareRequestPreview(runs, task) {
  try {
    return await task();
  } catch (error) {
    if (!runs.length || ['EACCES', 'EPERM'].includes(error.code) || error.status === 403) throw error;
    return { steps: [], note: 'The current preview could not be prepared. ' + error.message };
  }
}
