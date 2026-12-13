import { existsSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import type { AddressInfo, Server } from "node:net";
import { processGone } from "../../src/gateway/state/lock.js";
import { dataDirectory } from "../../src/gateway/state/paths.js";
import { askAlive, readViewerFile, writeViewerFile } from "../../src/gateway/state/viewer-file.js";

const IDLE_MS = 30 * 60 * 1000;

// Requests other than the stream and active jobs keep an idle viewer alive.
export function localViewer(server: Pick<Server, "once" | "address"> | null, busy: () => boolean): (req: IncomingMessage) => void {
  const kind = process.env.GCONTEXT_VIEWER;
  if (!server || kind !== "background" && kind !== "foreground") return () => {};
  const data = dataDirectory();
  const stopWhenFolderMissing = kind === "background" || existsSync(data);
  let last = Date.now();
  server.once("listening", () => {
    void register(server.address() as AddressInfo | string | null, kind === "background");
    const starter = Number(process.env.GCONTEXT_VIEWER_STARTER);
    const given = Number(process.env.GCONTEXT_VIEWER_IDLE_MS), idle = Number.isFinite(given) && given > 0 ? given : IDLE_MS;
    setInterval(() => {
      if (stopWhenFolderMissing && !existsSync(data)) process.exit(0);
      if (kind === "foreground" && process.ppid !== 1 && starter !== 1 && !processGone(starter)) return;
      if (busy()) last = Date.now();
      else if (Date.now() - last >= idle) process.exit(0);
    }, Math.min(idle / 4, 15000));
  });
  return req => { if (req.url?.split("?")[0] !== "/workspace/events") last = Date.now(); };
}

// Another viewer of this data folder that answers keeps its place.
async function register(address: AddressInfo | string | null, background: boolean): Promise<void> {
  const data = dataDirectory();
  if (!address || typeof address === "string" || !existsSync(data)) return;
  try {
    const known = readViewerFile(data);
    if (known && known.pid !== process.pid && known.port !== address.port && (await askAlive(known.port))?.pid === known.pid) return;
    writeViewerFile(data, { pid: process.pid, port: address.port, started: new Date().toISOString(), background });
  } catch { /* gcontext then starts its own viewer. */ }
}
