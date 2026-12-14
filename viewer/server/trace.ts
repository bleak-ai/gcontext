// The recorded model calls of one project, with the viewer of agent-trace (its handler and viewer.js, with a local page
// for one run), for the Tests tab of the project screen (src/screen/test-run.tsx):
//   GET /workspace/trace/<project key>/runs, /runs/<id>, /runs/<id>/live, /viewer.js, /view/<id>?call=<call id>
// The traces are the ones context-health writes in <its data folder>/<project key>/traces (src/request-inspection.mjs).
// Read only: the store of agent-trace does not create the folder when it reads. No token: like the other workspace
// routes, these answer only on this machine (route.ts checks the Host and the Origin, and gcontext serve has none).
// agent-trace comes with context-health, not with the viewer, so it is loaded from the folder of the tool: its vendored
// copy (vendor/agent-trace), or for an older tool its node_modules.
import { existsSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { healthToolRoot } from "../../src/local/health-tool.js";
import { dataRoot, HealthRequest, json, rootOf } from "./health.js";

type Handler = (req: IncomingMessage, res: ServerResponse) => boolean;
type AgentTrace = { fileStore: (dir: string) => unknown; traceHandler: (options: { store: unknown; basePath: string }) => Handler };

export const TRACE_PREFIX = "/workspace/trace/";
const handlers = new Map<string, Handler>();
let loaded: Promise<AgentTrace> | undefined;

function agentTrace(): Promise<AgentTrace> {
  loaded ??= (async () => {
    const tool = healthToolRoot();
    if (!tool) throw new Error("The health tool is not on this machine.");
    const vendored = join(tool, "vendor", "agent-trace", "index.js");
    if (existsSync(vendored)) return await import(pathToFileURL(vendored).href) as AgentTrace;
    // The package has only an import entry, so require.resolve cannot find it: look in node_modules from the tool up.
    for (let dir = tool; ; dir = dirname(dir)) {
      const folder = join(dir, "node_modules", "@bernatsampera", "agent-trace");
      const entry = json<{ exports?: { ".": { import?: string } } }>(join(folder, "package.json"))?.exports?.["."]?.import;
      if (entry) return await import(pathToFileURL(join(folder, entry)).href) as AgentTrace;
      if (dirname(dir) === dir) throw new Error("agent-trace is not installed with context-health.");
    }
  })();
  // A failed load is tried again on the next request, for example after the tool is installed.
  loaded.catch(() => { loaded = undefined; });
  return loaded;
}

// Answers a request under /workspace/trace/. The caller has checked that it is a GET from this machine.
export async function traceRoute(req: IncomingMessage, res: ServerResponse, send: (status: number, value: unknown) => void): Promise<void> {
  const path = new URL(req.url ?? "/", "http://localhost").pathname;
  let key = "";
  try { key = decodeURIComponent(path.slice(TRACE_PREFIX.length).split("/")[0] ?? ""); } catch { /* not a key */ }
  const data = dataRoot();
  const asked = HealthRequest.safeParse({ project: key });
  if (!key || !data || !asked.success) return send(404, { error: "No recorded runs of this project." });
  // Only a project of this machine: rootOf checks that the key is the key of its folder, so the key never leaves the
  // data folder.
  try { rootOf(asked.data); } catch { return send(404, { error: "No recorded runs of this project." }); }
  const base = TRACE_PREFIX + encodeURIComponent(key);
  let handler = handlers.get(key);
  if (!handler) {
    let library: AgentTrace;
    try { library = await agentTrace(); } catch { return send(503, { error: "The viewer of recorded runs could not load. Check that context-health is installed." }); }
    handler = library.traceHandler({ store: library.fileStore(join(data, key, "traces")), basePath: base });
    handlers.set(key, handler);
  }
  const view = base + "/view/";
  if (path.startsWith(view) && /^[^/]+$/.test(path.slice(view.length))) {
    // The installed handler serves the component and run API. Some versions have no standalone page.
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(`<!doctype html><meta charset="utf-8"><title>Trace</title><body>
<script type="module">
import "${base}/viewer.js";
const viewer = document.createElement('agent-trace');
viewer.src = "${base}";
viewer.theme = "dark";
viewer.run = decodeURIComponent(location.pathname.split('/').pop());
const call = new URLSearchParams(location.search).get('call');
if (call) {
  // This viewer renders the call rows asynchronously and replaces them when a row opens.
  const root = viewer.shadowRoot;
  const id = 'call-' + call;
  const observer = new MutationObserver(() => {
    const row = root.getElementById(id)?.querySelector('button[aria-expanded]');
    if (!row) return;
    observer.disconnect();
    if (row.getAttribute('aria-expanded') === 'false') row.click();
    root.getElementById(id)?.scrollIntoView();
  });
  observer.observe(root, { childList: true, subtree: true });
}
document.body.append(viewer);
</script>`);
    return;
  }
  if (!handler(req, res)) send(404, { error: "Not found" });
}
