// The events of the first screen of the viewer: GET /workspace/events?instance=<name> is a stream of server-sent events.
// Each event is the stamp of home-stamp (home.ts): at the start of the stream, and each time it changes. The page reads
// the screen again then. A file watch makes it come at once, and a look each second catches what no file says (a capture
// whose process died) and what a watch missed. Nothing runs with no open page.
import { watch, type FSWatcher } from "node:fs";
import type { ServerResponse } from "node:http";

const LOOK_EVERY = 1000, SETTLE = 100, KEEP_ALIVE = 15000;
export type Stamp = (instance: string, sync?: boolean) => Promise<{ stamp?: string; folders?: string[]; error?: string }>;

export class HomeEvents {
  private live = new Map<string, { pages: Set<ServerResponse>; stamp: string; watchers: Map<string, FSWatcher>; timer: NodeJS.Timeout; soon?: NodeJS.Timeout; looking?: boolean; sent: number; nextSync: number }>();
  constructor(private readonly stamp: Stamp) {}
  // The count of the open pages.
  get pages(): number { return [...this.live.values()].reduce((sum, item) => sum + item.pages.size, 0); }
  // The count of the watched handbooks, for a proof.
  get watched(): number { return this.live.size; }

  // Opens the stream of one page, or gives the reason why not.
  async open(instance: string, res: ServerResponse): Promise<string | undefined> {
    const first = await this.stamp(instance);
    if (first.stamp === undefined) return first.error ?? "This handbook has no such page.";
    if (res.destroyed || res.socket?.destroyed) return undefined;
    res.writeHead(200, { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" });
    let item = this.live.get(instance);
    if (!item) {
      item = { pages: new Set(), stamp: first.stamp, watchers: new Map(), timer: setInterval(() => void this.look(instance), LOOK_EVERY), sent: Date.now(), nextSync: Date.now() + 15000 };
      this.live.set(instance, item);
      this.follow(instance, first.folders ?? []);
    }
    item.pages.add(res);
    res.write(`data: ${first.stamp}\n\n`);
    res.on("close", () => {
      item.pages.delete(res);
      if (item.pages.size) return;
      clearInterval(item.timer); clearTimeout(item.soon);
      for (const watcher of item.watchers.values()) watcher.close();
      this.live.delete(instance);
    });
    return undefined;
  }

  private follow(instance: string, folders: string[]): void {
    const item = this.live.get(instance);
    if (!item) return;
    for (const [folder, watcher] of item.watchers) if (!folders.includes(folder)) { watcher.close(); item.watchers.delete(folder); }
    // A folder that is not there yet, or a system with no watch: the look of each second sees it.
    for (const folder of folders) if (!item.watchers.has(folder)) try {
      const watcher = watch(folder, { recursive: true }, () => { item.soon ??= setTimeout(() => { item.soon = undefined; void this.look(instance); }, SETTLE); });
      watcher.on("error", () => { watcher.close(); item.watchers.delete(folder); });
      item.watchers.set(folder, watcher);
    } catch { /* not there */ }
  }

  private async look(instance: string): Promise<void> {
    const item = this.live.get(instance);
    if (!item || item.looking) return;
    item.looking = true;
    try {
      const sync = Date.now() >= item.nextSync;
      if (sync) item.nextSync = Date.now() + 15000;
      const { stamp, folders } = await this.stamp(instance, sync);
      if (folders) this.follow(instance, folders);
      const changed = stamp !== undefined && stamp !== item.stamp;
      if (!changed && Date.now() - item.sent < KEEP_ALIVE) return;
      if (changed) item.stamp = stamp;
      item.sent = Date.now();
      for (const page of item.pages) page.write(changed ? `data: ${stamp}\n\n` : ": \n\n");
    } finally { item.looking = false; }
  }
}
