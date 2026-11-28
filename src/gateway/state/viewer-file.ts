// .viewer.json in the data folder: the viewer of this machine that runs, gcontext viewer or the one that gcontext with no
// word started. The viewer writes it when it listens (viewer/server/local.ts), and gcontext reads it (src/cli/open.ts). An
// old file is no problem: the one who reads it asks the port who answers there. Never gcontext serve.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// background: the one that gcontext with no word started. The start of a session starts it again (wakesViewer).
export type ViewerFile = { pid: number; port: number; started: string; background?: boolean };
const file = (data: string) => join(data, ".viewer.json");
export function readViewerFile(data: string): ViewerFile | undefined {
  try {
    const value = JSON.parse(readFileSync(file(data), "utf8")) as ViewerFile;
    return Number.isInteger(value.pid) && Number.isInteger(value.port) && value.port > 0 && value.port < 65536 ? value : undefined;
  } catch { return undefined; }
}
export function writeViewerFile(data: string, value: ViewerFile): void {
  const next = `${file(data)}.${process.pid}.next`;
  writeFileSync(next, `${JSON.stringify(value)}\n`, { mode: 0o600 });
  renameSync(next, file(data));
}
// Whether the page was open before and its viewer ended by itself, so the start of a session starts it again and an old tab
// or a bookmark works. A process with its number is no proof that it is the viewer, but then gcontext opens the page.
export function wakesViewer(data: string): boolean {
  const known = readViewerFile(data);
  if (!known?.background) return false;
  try { process.kill(known.pid, 0); return false; } catch (error) { return (error as NodeJS.ErrnoException).code === "ESRCH"; }
}
// GET /workspace/alive of a viewer.
export type Alive = { viewer: "gcontext"; pid: number; data: string; version: string; background: boolean };
export async function askAlive(port: number): Promise<Alive | undefined> {
  try {
    const answer = await fetch(`http://127.0.0.1:${port}/workspace/alive`, { signal: AbortSignal.timeout(2000) });
    const value = await answer.json() as Alive;
    return answer.ok && value.viewer === "gcontext" && Number.isInteger(value.pid) ? value : undefined;
  } catch { return undefined; }
}
