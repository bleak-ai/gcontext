import { hasDashboard, hasHealthTool, healthData, healthKey } from "./health-tool.js";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer, request, type IncomingMessage, type ServerResponse } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { viewerPort } from "../cli/open.js";
import { existingInstance } from "../gateway/state/paths.js";
import { address, doorFile, firstPort, savedDoor } from "./door-address.js";
import { BUILD } from "../built.js";
import { projects, record } from "./registry.js";
import { starts } from "./open-sessions.js";
import { queued, results } from "./recent.js";
import { shared } from "./messages.js";

export function captureFolder(name: string, id: string, capture?: string) {
  const traces = existingInstance(name).traces;
  if (capture?.includes("/")) {
    const dir = join(traces, capture);
    return statSync(dir, { throwIfNoEntry: false })?.isDirectory() ? dir : undefined;
  }
  const parent = join(traces, id);
  if (!statSync(parent, { throwIfNoEntry: false })?.isDirectory()) return;
  const leaf = readdirSync(parent, { withFileTypes: true }).filter(entry => entry.isDirectory() && /^(capture|rerun)-/.test(entry.name))
    .map(entry => entry.name).sort().at(-1);
  return leaf ? join(parent, leaf) : undefined;
}
function destination(code: string) {
  const matches = projects().flatMap(p => [
    ...results(p).filter(r => !r.error),
    ...starts(p).filter(s => !s.ended).map(s => ({ id: s.id, time: s.start, capture: undefined })),
    ...queued(p).map(e => ({ ...e, capture: undefined })),
  ].filter(r => r.id.startsWith(code)).map(r => ({ p, r }))).sort((a,b) => b.r.time.localeCompare(a.r.time));
  const match = matches[0];
  if (!match) return "/";
  const { p, r } = match;
  if ("written" in r && r.written && r.change) return "/#/home/" + encodeURIComponent(p.name) + "?change=" + encodeURIComponent(r.change);
  if ("written" in r && !r.error) return "/#/home/" + encodeURIComponent(p.name) + "?receipt=" + encodeURIComponent(r.id);
  const dir = captureFolder(p.name, r.id, r.capture);
  const query = new URLSearchParams({ instance: p.name });
  query.set(dir ? "dir" : "session", dir ?? r.id);
  return "/#/" + (dir ? "capture" : "instance") + "?" + query;
}
export function projectDestination(segment: string) {
  let name: string;
  try { name = decodeURIComponent(segment); } catch { return "/"; }
  // The first page of a project is its project screen (viewer/src/simple.tsx). The segment is the name of a handbook or
  // the key of a project that the health tool checked.
  const handbook = projects().find(p => p.name === name || healthKey(p.project) === name);
  if (handbook) {
    const book = encodeURIComponent(handbook.name);
    if (!hasDashboard()) return "/#/instance?instance=" + book;
    return hasHealthTool() ? "/#/p/" + encodeURIComponent(healthKey(handbook.project)) : "/#/home/" + book;
  }
  const data = healthData();
  if (data && !/[/\\]/.test(name) && existsSync(join(data, name, "settings.json"))) return "/#/p/" + encodeURIComponent(name);
  return "/";
}

function forward(req: IncomingMessage, res: ServerResponse, port: number) {
  return new Promise<void>((resolve, reject) => {
    const upstream = request({ hostname: "127.0.0.1", port, agent: false, method: req.method, path: req.url, headers: req.headers }, answer => {
      res.writeHead(answer.statusCode!, answer.headers);
      answer.on("error", () => res.destroy());
      answer.pipe(res);
      resolve();
    });
    const close = () => upstream.destroy();
    res.once("close", close);
    upstream.once("close", () => res.off("close", close));
    upstream.once("error", reject);
    // Keep the incoming body unread until there is a viewer to receive it.
    upstream.once("socket", socket => socket.once("connect", () => req.pipe(upstream)));
  });
}

type Proxy = (req: IncomingMessage, res: ServerResponse) => Promise<void>;
async function handle(req: IncomingMessage, res: ServerResponse, port: number, proxy: Proxy) {
  if (!["127.0.0.1:" + port, "localhost:" + port].includes(req.headers.host ?? "")) {
    res.writeHead(403).end();
    return;
  }
  const path = new URL(req.url!, address(port)).pathname;
  if (["GET", "HEAD"].includes(req.method!) && path === "/door") {
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ door: "gcontext", pid: process.pid, version: BUILD ?? "checkout" }));
    return;
  }
  if (req.method === "GET") {
    const code = /^\/c\/([0-9a-f]{8})$/.exec(path);
    const project = /^\/p\/([^/]+)$/.exec(path);
    if (code || project) {
      res.writeHead(302, { Location: code ? destination(code[1]!) : projectDestination(project![1]!) }).end();
      return;
    }
  }
  await proxy(req, res);
}
export async function startDoor(onRequest: () => void = () => {}) {
  let port = 0;
  let viewer: Promise<number> | undefined;
  async function proxy(req: IncomingMessage, res: ServerResponse) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const current = viewer ??= viewerPort(fileURLToPath(new URL("../../", import.meta.url)));
      let internal: number;
      try { internal = await current; }
      catch (error) { if (viewer === current) viewer = undefined; throw error; }
      if (res.destroyed) return;
      try { await forward(req, res, internal); return; }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ECONNREFUSED" || res.headersSent) throw error;
        if (viewer === current) viewer = undefined;
        if (attempt || res.destroyed) throw error;
      }
    }
  }
  const server = createServer((req, res) => {
    onRequest();
    void handle(req, res, port, proxy).catch(() => {
      if (res.destroyed || res.headersSent) return;
      const lines = readFileSync(new URL("./door-failed.md", import.meta.url), "utf8").trim().split("\n\n");
      res.writeHead(503, { "Content-Type": "text/html; charset=utf-8" }).end(lines.map(s => "<p>" + s + "</p>").join("\n"));
    });
  });
  const ports = Array.from({ length: 10 }, (_, i) => firstPort() + i);
  const old = savedDoor()?.port;
  const order = new Set([...(old && ports.includes(old) ? [old] : []), ...ports]);
  let timer: NodeJS.Timeout | undefined, stopped = false;
  async function bind() {
    for (const candidate of order) {
      if (stopped) return;
      const ok = await new Promise<boolean>(resolve => {
        const failed = () => { server.off("listening", ready); resolve(false); };
        const ready = () => { server.off("error", failed); resolve(true); };
        server.once("error", failed).once("listening", ready).listen(candidate, "127.0.0.1");
      });
      if (ok) {
        port = candidate;
        record(doorFile(), { port, pid: process.pid });
        return;
      }
    }
    console.error(shared("door-unavailable", { first: firstPort(), last: firstPort() + 9 }));
    if (!stopped) timer = setTimeout(() => void bind(), 60000);
  }
  await bind();
  return () => { stopped = true; clearTimeout(timer); server.close(); server.closeAllConnections(); };
}
