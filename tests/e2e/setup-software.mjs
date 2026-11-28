// Copy cached software into the proof home. No installer or model call runs here.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir, tmpdir } from "node:os";
export function software(env) {
  const sources = [
    [process.env.GCONTEXT_PROOF_MODEL || join(tmpdir(), "fastembed_cache"), env.FASTEMBED_CACHE_PATH],
    [process.env.UV_CACHE_DIR || join(homedir(), ".cache/uv"), env.UV_CACHE_DIR],
    [process.env.UV_PYTHON_INSTALL_DIR || join(homedir(), ".local/share/uv/python"), env.UV_PYTHON_INSTALL_DIR],
  ];
  for (const [from, to] of sources) if (existsSync(from)) execFileSync("cp", ["-Rc", from + "/.", to]);
  env.UV_PYTHON = "3.12";
  env.GCONTEXT_EMBED_THREADS = "2";
  env.PYTHONDONTWRITEBYTECODE = "1";
}
