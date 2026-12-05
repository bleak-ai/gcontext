import type { Entry, LockState, Reader } from "./loader.ts";

// The browser side of the folder reader in vite.config.ts. Read only.
export const browserReader: Reader = {
  async list(path: string): Promise<Entry[] | null> {
    const response = await fetch(`/fs/list?path=${encodeURIComponent(path)}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`${path}: ${await response.text()}`);
    return (await response.json()) as Entry[];
  },
  async read(path: string): Promise<string | null> {
    const response = await fetch(`/fs/read?path=${encodeURIComponent(path)}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`${path}: ${await response.text()}`);
    return response.text();
  },
  // The dev server reads the lock and checks its pid. The browser cannot check a pid. No lock: null (an older server
  // answers 404).
  async lock(instanceDir: string): Promise<LockState | null> {
    const response = await fetch(`/fs/lock?path=${encodeURIComponent(instanceDir)}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`${instanceDir}: ${await response.text()}`);
    return (await response.json()) as LockState;
  },
};
