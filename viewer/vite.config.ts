import { existsSync, readdirSync, realpathSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, dirname, isAbsolute, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { dataDirectory } from "../src/gateway/state/paths.js";
import { readSettings } from "../src/gateway/state/settings.js";
import { lockState } from "./src/capture-progress.js";
import { localViewer } from "./server/local.js";
import { workspaceRoute } from "./server/route.js";

// The real path of a path: the real path of its nearest existing folder, with the rest added. A link cannot lead out.
function realOf(path: string): string {
  let head = path;
  let tail = "";
  for (;;) {
    try { return join(realpathSync(head), tail); } catch {
      const parent = dirname(head);
      if (parent === head) return path;
      tail = join(basename(head), tail);
      head = parent;
    }
  }
}

// The folders that /fs may read: the data folder, and the handbook folder of each handbook in it. Read at each request,
// so a new handbook needs no restart.
function readableRoots(): string[] {
  const data = dataDirectory();
  const roots = [data];
  try {
    for (const entry of readdirSync(data, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      try { roots.push(readSettings(entry.name).handbook); } catch { /* not a handbook folder */ }
    }
  } catch { /* no data folder yet */ }
  return roots.map(realOf);
}
const inside = (path: string, roots: string[]) => roots.some((root) => path === root || path.startsWith(root + sep));

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

const sender = (res: ServerResponse) => (code: number, body: string, type = "text/plain; charset=utf-8") => {
  res.statusCode = code;
  res.setHeader("Content-Type", type);
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
};

type Middleware = (req: IncomingMessage, res: ServerResponse, next: (error?: unknown) => void) => void | Promise<void>;

// A pid lives when process.kill(pid, 0) succeeds. EPERM: it lives, under another user.
const pidAlive = (pid: number) => {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
};

// The folder reader, the lock reader, and the workspace route.
//   GET /fs/list?path=<absolute folder>            [{ name, isDirectory }]
//   GET /fs/read?path=<absolute file>              the file as text
//   GET /fs/lock?path=<absolute state folder>      { pid, time, trace, alive } of <state folder>/lock, or null
//   POST /workspace/<action>                       see server/route.ts
// A relative path gets 400. A path outside the data folder and the handbook folders gets 403. A missing path gets 404.
// A state folder with no lock gets 200 and null: the Review page asks every few seconds, and a 404 there was an error
// line in the console of the browser at each ask.
// /fs/lock checks the pid of the lock on this server: the browser cannot. trace is null until the capture
// folder opens. A lock that is not JSON yet (half written) gives null fields and alive true.
// Only the workspace actions write, each in its own process.
// The dev server (gcontext viewer) and the preview server of the built viewer (gcontext serve) use the same middleware.
function folderReader(): Plugin {
  const workspace = workspaceRoute(repoRoot);
  const middleware: Middleware = async (req, res, next) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname.startsWith("/workspace/")) return workspace(req, res);
    if (url.pathname !== "/fs/list" && url.pathname !== "/fs/read" && url.pathname !== "/fs/lock") return next();
    const send = sender(res);
    if (req.headers.origin && req.headers.origin !== `http://${req.headers.host}` && req.headers.origin !== `https://${req.headers.host}`) return send(403, "Open gcontext on this local server before reading files.");
    if (req.method !== "GET") return send(405, "read only");
    const raw = url.searchParams.get("path") ?? "";
    if (!raw || raw.includes("\0") || !isAbsolute(raw)) return send(400, "the path must be absolute");
    const path = normalize(raw);
    if (!inside(realOf(path), readableRoots())) return send(403, "outside the data folder and the handbook folders");
    if (url.pathname === "/fs/lock") {
      let text: string;
      try { text = await readFile(resolve(path, "lock"), "utf8"); } catch { return send(200, "null", "application/json; charset=utf-8"); }
      return send(200, JSON.stringify(lockState(text, pidAlive)), "application/json; charset=utf-8");
    }
    try {
      const info = await stat(path);
      if (url.pathname === "/fs/list") {
        if (!info.isDirectory()) return send(400, "not a folder");
        const entries = await readdir(path, { withFileTypes: true });
        const list = entries.map((entry) => ({ name: entry.name, isDirectory: entry.isDirectory() }));
        return send(200, JSON.stringify(list), "application/json; charset=utf-8");
      }
      if (!info.isFile()) return send(400, "not a file");
      return send(200, await readFile(path, "utf8"));
    } catch {
      return send(404, "not found");
    }
  };
  return {
    name: "viewer-folder-reader",
    configureServer(server) {
      const seen = localViewer(server.httpServer, workspace.busy);
      server.middlewares.use((req, _res, next) => { seen(req); next(); });
      server.middlewares.use(middleware);
    },
    configurePreviewServer(server) {
      const seen = localViewer(server.httpServer, workspace.busy);
      server.middlewares.use((req, _res, next) => { seen(req); next(); });
      server.middlewares.use(middleware);
      // gcontext serve: the worker of automatic capture (server/automatic.ts) takes the ready marks of the agents. The
      // build of the viewer reads this config too, so the worker starts here, with the server, not before.
      if (process.env.GCONTEXT_SERVE === "1") workspace.startAutomatic();
    },
  };
}

function securityHeaders(): Plugin {
  const install = (server: { middlewares: { use: (handler: Middleware) => void } }) => {
    server.middlewares.use((_req, res, next) => {
      res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
      res.removeHeader("Access-Control-Allow-Origin");
      next();
    });
  };
  return { name: "gcontext-security-headers", configureServer: install, configurePreviewServer: install };
}

// gcontext serve adds the routes of the connected agents and senders: /agents, /text, /hooks, /records, /mcp, /packages,
// and the prefix of each client that declares one (src/gateway/server/routes.ts). gcontext viewer has none of them, and does not load their code.
// The built viewer of gcontext serve is one page: / (and /index.html) with its files under /assets/. The page routes with
// the hash of its address. Any other address that no route answers gets 404, not the page: an address of a client that
// is not in the catalogue is unknown, as any other unknown address.
const pageAddress = (pathname: string) => pathname === "/" || pathname === "/index.html" || pathname.startsWith("/assets/");
function agentRoutes(): Plugin {
  const middleware = async (built: boolean): Promise<Middleware> => {
    const { serverRoute } = await import("../src/gateway/server/routes.js");
    return (req, res, next) => {
      void serverRoute(req, res).then((done) => {
        if (done) return;
        if (!built || pageAddress(new URL(req.url ?? "/", "http://localhost").pathname)) return next();
        res.statusCode = 404;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify({ error: "Unknown address." }));
      }, next);
    };
  };
  return {
    name: "gcontext-serve-routes",
    configureServer: async (server) => { server.middlewares.use(await middleware(false)); },
    configurePreviewServer: async (server) => {
      server.middlewares.use(await middleware(true));
      // The public listener (src/gateway/server/public.ts), in this process, so it shares the log of what the server saw
      // and the one-at-a-time writes of a send. It opens only with GCONTEXT_PUBLIC_PORT and the login values
      // or GCONTEXT_PUBLIC_NO_LOGIN=1, and it closes with the server.
      const { startPublic } = await import("../src/gateway/server/public.js");
      const listener = startPublic();
      if (listener) server.httpServer.once("close", () => listener.close());
    },
  };
}

// gcontext viewer adds only the addresses that the actions of a client and Remove use on the page: the addresses of each
// client with local: true in its client file (clients/index.ts), the text send /text/<name>/<agent>,
// the remove of an agent, and the remove of a handbook (src/gateway/server/viewer-routes.ts), so a local handbook has
// the same clients. gcontext
// serve answers them in its routes.
function viewerRoutes(): Plugin {
  const middleware = async (): Promise<Middleware> => {
    const { viewerRoute } = await import("../src/gateway/server/viewer-routes.js");
    return (req, res, next) => { void viewerRoute(req, res).then((done) => { if (!done) next(); }, next); };
  };
  return {
    name: "gcontext-viewer-routes",
    configureServer: async (server) => { server.middlewares.use(await middleware()); },
    configurePreviewServer: async (server) => { server.middlewares.use(await middleware()); },
  };
}

// The cache of the built viewer (gcontext serve). The files under /assets/ have a hash of their content in the name, so a
// browser may keep them for a year. The page and every route are no-store: a new build reaches the browser at the next
// load. The header is set when the head of the answer is written, so it wins over the headers of Vite and of the routes.
// A missing asset is no-store too: Vite answers it with the page.
const assets = fileURLToPath(new URL("./dist/assets/", import.meta.url));
const builtAsset = (pathname: string) => {
  if (!pathname.startsWith("/assets/")) return false;
  try {
    const file = normalize(join(assets, decodeURIComponent(pathname.slice("/assets/".length))));
    return file.startsWith(assets) && existsSync(file);
  } catch { return false; }
};
function builtCache(): Plugin {
  return {
    name: "gcontext-built-cache",
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const asset = builtAsset(new URL(req.url ?? "/", "http://localhost").pathname);
        const writeHead = res.writeHead.bind(res) as (...args: unknown[]) => ServerResponse;
        res.writeHead = ((...args: unknown[]) => {
          const code = typeof args[0] === "number" ? args[0] : res.statusCode;
          for (const part of args.slice(1)) {
            if (!part || typeof part !== "object" || Array.isArray(part)) continue;
            for (const key of Object.keys(part)) if (key.toLowerCase() === "cache-control") delete (part as Record<string, unknown>)[key];
          }
          res.setHeader("Cache-Control", asset && code === 200 ? "public, max-age=31536000, immutable" : "no-store");
          return writeHead(...args);
        }) as typeof res.writeHead;
        next();
      });
    },
  };
}

// The host names that the viewer accepts besides localhost and IP addresses, from GCONTEXT_HOSTS, separated by commas:
// for example the tailnet name of the server behind tailscale serve. Empty by default, so the viewer refuses other host
// names, as Vite does.
const allowedHosts = () => (process.env.GCONTEXT_HOSTS ?? "").split(",").map((host) => host.trim()).filter(Boolean);

// The prebuilt libraries of each dev server go to viewer/.vite/<port>, in this checkout. The default folder is in
// node_modules, and a worktree whose node_modules is a link to another checkout shares it with every viewer of that
// checkout. One server then wrote new chunks under the same ?v= tag, the browser mixed old and new chunks, and the page
// had two copies of React (Invalid hook call). dedupe keeps one React even if two paths lead to it.
const portArgument = process.argv.indexOf("--port");
const cacheDir = fileURLToPath(new URL(`./.vite/${portArgument > 0 ? process.argv[portArgument + 1] : "default"}`, import.meta.url));

// The dev server may serve the files of the whole checkout: the server code imports src/. It listens on 127.0.0.1
// only. The preview server (gcontext serve) accepts the same host names. The built page is one script of about 580 kB,
// so the size warning of Vite is off.
export default defineConfig({
  cacheDir,
  resolve: { dedupe: ["react", "react-dom"] },
  plugins: [react(), tailwindcss(), securityHeaders(), builtCache(), folderReader(), ...(process.env.GCONTEXT_SERVE === "1" ? [agentRoutes()] : [viewerRoutes()])],
  server: { fs: { allow: [repoRoot] }, allowedHosts: allowedHosts(), cors: false },
  preview: { allowedHosts: allowedHosts(), cors: false },
  build: { chunkSizeWarningLimit: 2000 },
});
