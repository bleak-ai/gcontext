import { existsSync } from "node:fs";
import { open, readFile, rename } from "node:fs/promises";
import { randomUUID } from "node:crypto";

function dead(text: string) {
  const value = JSON.parse(text) as { pid?: number };
  if (!Number.isInteger(value.pid) || value.pid! <= 0) throw new Error("The lock has no valid worker ID. Check it before retrying.");
  try { process.kill(value.pid!, 0); return false; }
  catch (error) { return (error as NodeJS.ErrnoException).code === "ESRCH"; }
}
// Only an explicit review retry can move a dead worker's lock. A claim serializes
// recovery between retry workers. Every moved file stays available for inspection.
export async function recoverReviewLock(file: string) {
  if (!existsSync(file)) return;
  const prior = await readFile(file, "utf8");
  if (!dead(prior)) throw new Error("A handbook worker still runs. Wait before retrying.");
  const claim = `${file}.review-recovery`;
  if (existsSync(claim)) throw new Error("A recovery lock already exists. If its worker stopped, inspect and move that recovery lock before retrying.");
  const handle = await open(claim, "wx");
  const identity = JSON.stringify({ pid: process.pid, id: randomUUID() });
  await handle.writeFile(identity);
  await handle.close();
  try {
    if (!existsSync(file)) return;
    const current = await readFile(file, "utf8");
    if (current !== prior || !dead(current)) throw new Error("The handbook lock changed. Retry after its worker ends.");
    await rename(file, `${file}.${randomUUID()}.interrupted`);
  } finally {
    if (await readFile(claim, "utf8") === identity) await rename(claim, `${claim}.${randomUUID()}.released`);
  }
}
