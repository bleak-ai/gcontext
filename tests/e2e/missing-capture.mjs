// Run with node. GCONTEXT_TEST_DOM names the Happy DOM entry point, as in project-screen.ts.
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createElement, act } from "react";
import { createServer } from "vite";

const { Window } = await import(process.env.GCONTEXT_TEST_DOM || "happy-dom");
const data = await mkdtemp(join(tmpdir(), "gcontext-missing-capture-"));
process.env.GCONTEXT_DATA_DIR = data;
process.env.GCONTEXT_MODEL_PROVIDER = "replay";
const instance = { name: "fixture", traces: join(data, "fixture", "traces"), local: true };
const dir = join(instance.traces, "session", "capture");
const server = await createServer({
  root: "viewer", cacheDir: join(data, "vite"), optimizeDeps: { noDiscovery: true, include: [] },
  server: { host: "127.0.0.1", port: 0, open: false, hmr: false },
});
let root;
try {
  await server.listen();
  const origin = "http://127.0.0.1:" + server.httpServer.address().port;
  const win = new Window({ url: origin });
  Object.assign(globalThis, {
    window: win, document: win.document, ResizeObserver: win.ResizeObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  const http = globalThis.fetch;
  globalThis.fetch = (path, options) => {
    if (path.startsWith("/fs/")) return http(new URL(path, origin), options);
    // Only the capture files matter here. Supply empty ancillary inspection and queue data.
    const answers = { "capture-inspection": { calls: [] }, "review-context": { passages: [], rules: [], changes: [], superseded: false }, "queue-current": null };
    const action = path.replace("/workspace/", "");
    assert.ok(Object.hasOwn(answers, action), action);
    return Promise.resolve(Response.json(answers[action]));
  };
  const { browserReader } = await server.ssrLoadModule("/src/browser-reader.ts");
  const { loadCapture } = await server.ssrLoadModule("/src/loader.ts");
  await assert.rejects(loadCapture(browserReader, dir), /Cannot find the capture folder/);
  const { sessionScreen } = await server.ssrLoadModule("/src/inspection-workspace.tsx");
  const { TooltipProvider } = await server.ssrLoadModule("/src/components/ui/tooltip.tsx");
  const { createRoot } = await import("react-dom/client");
  const host = document.body.appendChild(document.createElement("main"));
  root = createRoot(host);
  const route = { screen: "capture", instance: instance.traces, dir, step: "old-step", piece: null };
  await act(() => root.render(createElement(TooltipProvider, {}, sessionScreen({
    route, instance, row: null, settings: null, version: 0, refresh() {}, running: null, next: null,
  }))));
  async function until(predicate) {
    for (let attempt = 0; attempt < 200; attempt++) {
      if (predicate()) return;
      await act(() => delay(25));
    }
    assert.fail(host.textContent);
  }
  await until(() => host.querySelector('[role="alert"]'));
  const alert = host.querySelector('[role="alert"]');
  assert.match(alert.textContent, /Cannot find the capture folder/);
  assert.doesNotMatch(host.textContent, /Unknown|This capture has no proposal/);
  const retry = alert.querySelector("button");
  assert.equal(retry.textContent, "Try again");

  await mkdir(dir, { recursive: true });
  assert.deepEqual((await loadCapture(browserReader, dir)).files, []);
  await writeFile(join(dir, "trace.json"), JSON.stringify({ title: "Recovered session", status: "done" }));
  await act(() => retry.click());
  await until(() => host.textContent.includes("Recovered session"));
  assert.equal(host.querySelector('[role="alert"]'), null);
  assert.match(host.textContent, /This capture has no proposal/);
  console.log("Missing folder, empty folder, mounted read error and Try again recovery passed.");
} finally {
  if (root) await act(() => root.unmount());
  await server.close();
  await rm(data, { recursive: true, force: true });
}
