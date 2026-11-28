import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const repo = fileURLToPath(new URL("..", import.meta.url)), scratch = mkdtempSync(join(tmpdir(), "gcontext-pack-"));
const result = spawnSync("npm", ["pack", "--json", "--pack-destination", scratch], {
  cwd: repo,
  encoding: "utf8",
  maxBuffer: 32 * 1024 * 1024,
});
if (result.status !== 0) throw Error(result.stderr || result.stdout);
const [{ filename }] = JSON.parse(result.stdout);
const bytes = readFileSync(join(scratch, filename));
const name = "gcontext-setup-v3.tgz", release = join(repo, "work/release");
mkdirSync(release, { recursive: true });
writeFileSync(join(release, name + ".next"), bytes);
renameSync(join(release, name + ".next"), join(release, name));
const install = "npm install -g '" + join(release, name).replaceAll("'", "'\\''") + "'";
const guide = readFileSync(join(repo, "src/cli/setup/guide.md"), "utf8");
writeFileSync(join(release, "gcontext-setup.md"), guide.replace("npm install -g @bleak-ai/gcontext", () => install));
console.log(join(release, name));
