import { join } from "node:path";
import { processGone } from "../gateway/state/lock.js";
import { json, local } from "./registry.js";

export const doorFile = () => join(local(), "door.json");
export const firstPort = () => Number(process.env.GCONTEXT_DOOR_PORT || 47800);
export const address = (port: number) => "http://127.0.0.1:" + port;
export function savedDoor() {
  try { return json<{ port: number; pid: number }>(doorFile()); } catch { return undefined; }
}
export function doorPort() {
  const door = savedDoor();
  if (door && door.pid > 0 && !processGone(door.pid)) return door.port;
}
export async function respondingDoor() {
  const port = doorPort();
  if (!port) return;
  try {
    const response = await fetch(address(port) + "/door", { signal: AbortSignal.timeout(1000) });
    if ((await response.json()).door === "gcontext") return port;
  } catch { /* The helper is unavailable. */ }
}
