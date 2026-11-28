// Does a proposal add a line that looks like a secret? Light imports only: the start line of a session reads it.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const SECRET = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|\b(?:sk-ant-|sk-|ghp_|gho_|github_pat_|xox[abprs]-|AKIA|AIza|glpat-)[A-Za-z0-9_\-]{8,}|\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/;
// Only lines added by the proposal count. Existing private text does not stop an unrelated automatic Accept.
export function proposalLooksSecret(dir: string): boolean {
  const status = JSON.parse(readFileSync(join(dir, "status.json"), "utf8")) as { changed: string[] };
  for (const path of status.changed) {
    const beforeFile = join(dir, "before", path), afterFile = join(dir, "after", path);
    if (!existsSync(afterFile)) continue;
    const left = new Map<string, number>();
    if (existsSync(beforeFile)) for (const line of readFileSync(beforeFile, "utf8").split(/\r?\n/)) left.set(line, (left.get(line) ?? 0) + 1);
    for (const line of readFileSync(afterFile, "utf8").split(/\r?\n/)) {
      const count = left.get(line) ?? 0;
      if (count) left.set(line, count - 1);
      else if (SECRET.test(line)) return true;
    }
  }
  return false;
}
