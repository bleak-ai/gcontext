// gcontext with no word, in a project with a handbook of the local version: the first screen of the viewer in the browser.
// One viewer for each data folder: the one that answers, gcontext viewer
// too, else a new one in the background, on 127.0.0.1 only. It stops by itself (viewer/server/local.ts). No model call.
// The browser opens only where there is one: not with GCONTEXT_NO_OPEN, not over SSH, not on a Linux with no display.
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync } from "node:fs";
import { createServer } from "node:net";
import { homedir } from "node:os";
import { join } from "node:path";
import { marked, messages } from "../local/messages.js";
import { BUILD } from "../built.js";
import { outsideSession } from "../gateway/auto/marks.js";
import { localCapture } from "../gateway/state/local.js";
import { takeLock } from "../gateway/state/lock.js";
import { dataDirectory, rawSettings } from "../gateway/state/paths.js";
import { askAlive, readViewerFile, type Alive } from "../gateway/state/viewer-file.js";
import { handbooksHere } from "./handbook-here.js";

// Not the port of gcontext viewer and gcontext serve.
const PORT = 4321, STARTS = 40000;

// The handbooks of the local version of this folder, or none.
export function localHandbooksHere(): string[] {
  try { return handbooksHere().filter((name) => localCapture(rawSettings(join(dataDirectory(), name)))); } catch { return []; }
}

const short = (path: string) => { const home = homedir(); return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path; };
export async function openHandbook(names: string[], repo: string, screen="home"): Promise<string> {
  const { address } = await import("../local/door-address.js");
  const door = await startedDoor(), base = address(door ?? await viewerPort(repo));
  const name = encodeURIComponent(names[0] ?? "");
  const page = screen === "captures"
    ? base + (door ? "/p/" + name : (await import("../local/door.js")).projectDestination(name))
    : base + "/#/" + (names.length === 1 ? "home/" + name : "instances");
  if (hasBrowser()) browser(page);
  if (screen === "captures" && names.length === 1) {
    const say = messages(new URL("../local/messages.md", import.meta.url));
    return marked(say("captures-address", { url: page })) + "\n" + say("copy-marked");
  }
  return [...names.map((name) => `Handbook ${name}: ${short(String(rawSettings(join(dataDirectory(), name))?.handbook ?? ""))}`), page].join("\n");
}

// The project screen of one project (viewer/src/simple.tsx), through the door when it runs, else on the viewer.
export async function openProject(key: string, repo: string): Promise<string> {
  const { address } = await import("../local/door-address.js");
  const door = await startedDoor();
  const page = door ? address(door) + "/p/" + encodeURIComponent(key) : address(await viewerPort(repo)) + "/#/p/" + encodeURIComponent(key);
  if (hasBrowser()) browser(page);
  const say = messages(new URL("../local/messages.md", import.meta.url));
  return marked(say("captures-address", { url: page })) + "\n" + say("copy-marked");
}

// The door of the helper. With a local setup, the helper starts when it does not run, and the door gets 3 seconds to answer.
// Without it, the address is the one of the viewer.
async function startedDoor(): Promise<number | undefined> {
  const { respondingDoor } = await import("../local/door-address.js");
  const known = await respondingDoor();
  if (known) return known;
  const { ensureWorker } = await import("../local/worker-start.js");
  try { if (!ensureWorker()) return undefined; } catch { return undefined; }
  for (const end = Date.now() + 3000; Date.now() < end;) {
    await new Promise((done) => setTimeout(done, 100));
    const port = await respondingDoor();
    if (port) return port;
  }
  return undefined;
}

// The viewer with no browser, for the start of a session (wakesViewer).
export const wakeViewer = async (repo: string): Promise<void> => { await viewerPort(repo); };

export async function viewerPort(repo: string): Promise<number> {
  const folder = dataDirectory();
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const data = realpathSync(folder);
  // Two commands at the same time start one viewer.
  const lock = await takeLock(join(data, ".viewer.lock"), STARTS);
  try {
    const known = readViewerFile(data), alive = known && await answers(known.port, data);
    if (known && alive) {
      if (alive.version === (BUILD ?? "checkout") || !alive.background) return known.port;
      // A viewer of an earlier version of gcontext.
      try { process.kill(alive.pid, "SIGTERM"); } catch { /* It ended. */ }
      for (const end = Date.now() + 5000; Date.now() < end && await answers(known.port, data);) await new Promise((done) => setTimeout(done, 100));
    }
    // The port of before first, so an old tab finds it.
    const before = known?.background ? known.port : PORT;
    const port = await free(before) ? before : await free(PORT) ? PORT : await freePort();
    await start(repo, data, port);
    return port;
  } finally { await lock.release(); }
}
async function answers(port: number, data: string): Promise<Alive | undefined> {
  const alive = await askAlive(port);
  return alive?.data === data ? alive : undefined;
}

const listen = (port: number) => new Promise<number | undefined>((done) => {
  const server = createServer();
  server.once("error", () => done(undefined));
  server.listen(port, "127.0.0.1", () => { const { port: taken } = server.address() as { port: number }; server.close(() => done(taken)); });
});
const free = async (port: number) => await listen(port) !== undefined;
async function freePort(): Promise<number> {
  const port = await listen(0);
  if (port === undefined) throw new Error("No port of 127.0.0.1 is free.");
  return port;
}

// The viewer outlives this command and the terminal: its own session, no pipe. It gets no variable of a Claude Code
// session: an agent can run this command, and the calls of a capture that a person starts on the page are no nested ones.
async function start(repo: string, data: string, port: number): Promise<void> {
  const log = join(data, ".viewer.log"), out = openSync(log, "w", 0o600);
  // repo is the checkout, or dist/ of the package.
  const bin = join(repo, ...(BUILD ? [".."] : []), "bin", "gcontext.js");
  const child = spawn(process.execPath, [bin, "viewer", "--port", String(port)], { cwd: data, env: { ...outsideSession(), GCONTEXT_DATA_DIR: data, GCONTEXT_VIEWER_BACKGROUND: "1" }, stdio: ["ignore", out, out], detached: true, windowsHide: true });
  closeSync(out);
  let ended = false;
  child.on("exit", () => { ended = true; });
  child.on("error", () => { ended = true; });
  for (const end = Date.now() + STARTS; Date.now() < end && !ended;) {
    if (await answers(port, data)) { child.unref(); return; }
    await new Promise((done) => setTimeout(done, 100));
  }
  if (!ended) (await import("../local/process-info.js")).killTree(child.pid!);
  const said = existsSync(log) ? readFileSync(log, "utf8").trim().split("\n").slice(-3).join("\n") : "";
  throw new Error(`The viewer did not start.${said ? `\n${said}` : ""}`);
}

const hasBrowser = () => !process.env.GCONTEXT_NO_OPEN && !process.env.SSH_CONNECTION && !process.env.SSH_TTY
  && (process.platform !== "linux" || !!process.env.DISPLAY || !!process.env.WAYLAND_DISPLAY);
function browser(page: string): void {
  const [command, args] = process.platform === "darwin" ? ["open", [page]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", page]] : ["xdg-open", [page]];
  const child = spawn(command as string, args as string[], { stdio: "ignore", detached: true });
  child.on("error", () => { /* No program opens a page: the address is printed. */ });
  child.unref();
}

// The address of a viewer that already runs for this data folder. This never starts one.
export async function runningViewerAddress(): Promise<string | undefined> {
  const { address } = await import("../local/door-address.js");
  const root = dataDirectory();
  if (!existsSync(root)) return undefined;
  let data: string;
  try { data = realpathSync(root); } catch { return undefined; }
  const known = readViewerFile(data);
  return known && await answers(known.port, data) ? address(known.port) : undefined;
}
