import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, symlinkSync, existsSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { basename, join } from "node:path";
import { randomInt } from "node:crypto";
import { fixture, repo } from "./setup-fixture.js";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
export const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
export async function until(check: () => unknown | Promise<unknown>, why: string, ms = 15000) {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (await check()) return;
    await sleep(50);
  }
  assert.fail(why);
}
export async function occupy(port: number) {
  const server = createServer();
  await new Promise<void>((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
  return server;
}
export const closeServer = (s: Server) => new Promise<void>(resolve => s.close(() => resolve()));
export async function freeRange() {
  for (;;) {
    const first = randomInt(49000, 63000), held: Server[] = [];
    try {
      for (let i = 0; i < 10; i++) held.push(await occupy(first + i));
      return first;
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== "EADDRINUSE") throw e; }
    finally { await Promise.all(held.map(closeServer)); }
  }
}
export class ViewFixture {
  readonly pids = new Set<number>();
  readonly viewerFile: string;
  readonly doorFile: string;
  constructor(readonly scope: ReturnType<typeof fixture>) {
    const install = join(scope.root, "installation");
    const source = join(scope.root, "source");
    for (const path of ["package.json", "src", "clients", "viewer", "templates", "skills/gcontext", "skills/gcontext-seed", "scripts/build-package.mjs"]) {
      cpSync(join(repo, path), join(source, path), { recursive: true, filter: file => !["node_modules", "dist"].includes(basename(file)) });
    }
    symlinkSync(join(repo, "node_modules"), join(source, "node_modules"));
    // The bundled session hooks use the check queue from the health source tree.
    symlinkSync(join(repo, "health"), join(source, "health"));
    execFileSync(process.execPath, ["scripts/build-package.mjs"], { cwd: source, env: scope.env, stdio: "pipe" });
    mkdirSync(install);
    cpSync(join(source, "dist"), join(install, "dist"), { recursive: true });
    cpSync(join(repo, "bin/gcontext.js"), join(install, "bin/gcontext.js"));
    symlinkSync(join(repo, "node_modules"), join(install, "node_modules"));
    scope.env.GCONTEXT_PROOF_CLI = join(install, "bin/gcontext.js");
    const data = scope.env.GCONTEXT_DATA_DIR!;
    this.viewerFile = join(data, ".viewer.json");
    this.doorFile = join(data, ".local/door.json");
  }
  start(args: string[]) {
    const { env, project } = this.scope;
    const child = spawn(process.execPath, [env.GCONTEXT_PROOF_CLI!, ...args], { env, cwd: project, stdio: "ignore" });
    this.pids.add(child.pid!);
    return child.pid!;
  }
  trackViewer() {
    if (!existsSync(this.viewerFile)) return;
    const { pid } = read(this.viewerFile);
    this.pids.add(pid);
    if (!alive(pid)) return;
    const parent = Number(execFileSync("ps", ["-o", "ppid=", "-p", String(pid)], { encoding: "utf8" }).trim());
    if (parent > 1) this.pids.add(parent);
    return pid as number;
  }
  async stop(pid: number) {
    if (alive(pid)) process.kill(pid, "SIGTERM");
    await until(() => !alive(pid), "Process still running: " + pid);
  }
  async finish() {
    this.trackViewer();
    for (const pid of this.pids) await this.stop(pid);
    assert([...this.pids].every(pid => !alive(pid)));
  }
}
