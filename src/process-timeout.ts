import { spawnSync } from "node:child_process";

const WRAPPER = `
const { spawn, spawnSync } = require("node:child_process");
const command = process.argv[1], limit = Number(process.argv[2]), args = process.argv.slice(3);
const win = process.platform === "win32", viaShell = win && /\\.(cmd|bat)$/i.test(command);
const child = viaShell ? spawn([command, ...args].map(word => '"' + word.replace(/"/g, '""') + '"').join(" "), [], { stdio: ["pipe", "pipe", "pipe"], shell: true, windowsHide: true }) : spawn(command, args, { stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
const descendants = pid => { const out = spawnSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" } }).stdout || ""; const rows = out.trim().split(/\\n/).map(line => line.trim().split(/\\s+/).map(Number)).filter(row => row.length === 2); const found = []; for (let changed = true; changed;) { changed = false; for (const [id, parent] of rows) if ((parent === pid || found.includes(parent)) && !found.includes(id)) { found.push(id); changed = true; } } return found.reverse(); };
const killTree = () => { if (win) { spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); return; } for (const pid of [...descendants(child.pid), child.pid]) try { process.kill(pid, "SIGKILL"); } catch {} };
process.stdin.pipe(child.stdin); child.stdout.pipe(process.stdout); child.stderr.pipe(process.stderr);
child.stdin.on("error", error => { if (error.code !== "EPIPE") process.stderr.write(error.message); process.stdin.unpipe(child.stdin); process.stdin.resume(); });
let timed = false, inputDone = false, childDone = false, code = 1;
const finish = () => { if (!inputDone || !childDone) return; process.exitCode = timed ? 124 : code; };
process.stdin.on("end", () => { inputDone = true; finish(); });
const timer = setTimeout(() => { timed = true; killTree(); }, limit);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, () => { killTree(); process.exitCode = signal === "SIGINT" ? 130 : 143; });
child.on("error", error => { clearTimeout(timer); process.stderr.write("__GCONTEXT_SPAWN_ERROR__" + error.message); code = 127; childDone = true; process.stdin.resume(); finish(); });
child.on("close", value => { clearTimeout(timer); code = value ?? 1; childDone = true; if (timed) process.stderr.write("\\nprocess group timed out after " + limit + " ms\\n"); finish(); });
`;

export function killProcessTree(pid?: number): void {
  if (!pid) return;
  if (process.platform === "win32") { spawnSync("taskkill", ["/pid", String(pid), "/T", "/F"], { stdio: "ignore", windowsHide: true }); return; }
  const out = spawnSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8", env: { ...process.env, LC_ALL: "C", TZ: "UTC" } }).stdout ?? "";
  const rows = out.trim().split(/\n/).map((line) => line.trim().split(/\s+/).map(Number)).filter((row) => row.length === 2) as Array<[number, number]>;
  const found: number[] = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const [child, parent] of rows) if ((parent === pid || found.includes(parent)) && !found.includes(child)) { found.push(child); changed = true; }
  }
  for (const child of [...found.reverse(), pid]) try { process.kill(child, "SIGKILL"); } catch { /* It ended. */ }
}

export function spawnSyncWithGroupTimeout(command: string, args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; input?: string; maxBuffer: number; timeout: number }) {
  const result = spawnSync(process.execPath, ["-e", WRAPPER, command, String(options.timeout), ...args], {
    cwd: options.cwd, env: options.env, input: options.input, encoding: "utf8", maxBuffer: options.maxBuffer, timeout: options.timeout + 5000, windowsHide: true,
  });
  const marker = "__GCONTEXT_SPAWN_ERROR__";
  if (result.stderr?.includes(marker)) {
    const error = new Error(result.stderr.slice(result.stderr.indexOf(marker) + marker.length));
    return { ...result, stderr: result.stderr.slice(0, result.stderr.indexOf(marker)), error };
  }
  return result;
}
