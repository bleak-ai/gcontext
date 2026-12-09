import { makeTempRun } from "./tmp-run.mjs";
// Run a proof with only scratch configuration and explicitly selected programs.
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

export function sandbox() {
  const root = makeTempRun("gcontext-proof-");
  const env = {
    ...(process.env.GCONTEXT_E2E_KEEP === "1" && { GCONTEXT_E2E_KEEP: "1" }),
    GCONTEXT_PROOF_BIN_ROOT: root,
    GIT_CONFIG_NOSYSTEM:"1",
    GIT_CONFIG_GLOBAL:join(root,"git-config"),
    LC_ALL: "en_US.UTF-8",
    TZ: "UTC",
    PATH: join(root, "bin") + ":/usr/bin:/bin:/usr/sbin",
    GCONTEXT_NO_OPEN: "1",
    GCONTEXT_MODEL_PROVIDER: "stub",
    UV_OFFLINE: "1",
    HF_HUB_OFFLINE: "1",
    npm_config_offline: "true",
    npm_config_audit: "false",
    npm_config_fund: "false",
    npm_config_update_notifier: "false",
  };
  for (
    const key of [
      "HOME",
      "TMPDIR",
      "GCONTEXT_DATA_DIR",
      "GCONTEXT_HANDBOOKS_DIR",
      "CONTEXT_HEALTH_HOME",
      "CLAUDE_CONFIG_DIR",
      "CODEX_HOME",
      "XDG_CONFIG_HOME",
      "XDG_DATA_HOME",
      "XDG_CACHE_HOME",
      "npm_config_prefix",
      "npm_config_cache",
      "UV_CACHE_DIR",
      "UV_PYTHON_INSTALL_DIR",
      "FASTEMBED_CACHE_PATH",
      "HF_HOME",
      "GCONTEXT_STUB",
    ]
  ) {
    env[key] = join(root, key);
    mkdirSync(env[key], { mode: 0o700 });
  }
  const bin = join(root, "bin");
  mkdirSync(bin);
  symlinkSync(process.execPath, join(bin, "node"));
  const npm = realpathSync(join(dirname(process.execPath), "npm"));
  writeFileSync(
    join(bin, "npm"),
    "#!" + process.execPath + "\nprocess.env.npm_config_offline='true';process.argv[1]=" + JSON.stringify(npm) +
      ";require(process.argv[1]);\n",
    { mode: 0o755 },
  );
  for (const tool of ["claude", "codex", "launchctl", "open", "xdg-open", "osascript"]) {
    const metadata = ["claude", "codex"].includes(tool)
      ? "if(process.argv[2]==='--version'){console.log(require('path').basename(process.argv[1])==='claude'?'1.0.0 (Claude Code)':'codex-cli 1.0.0');process.exit(0)}if(process.argv.slice(2).join(' ')==='auth status'){console.log(JSON.stringify({loggedIn:true}));process.exit(0)}"
      : "";
    writeFileSync(
      join(bin, tool),
      "#!" + process.execPath + "\n" + metadata +
        "process.stderr.write('Denied by isolated proof\\n');process.exit(99)\n",
      { mode: 0o755 },
    );
  }
  try {
    symlinkSync(execFileSync("/usr/bin/which", ["uv"], { encoding: "utf8" }).trim(), join(bin, "uv"));
  } catch {}
  return { root, env, bin };
}
if (process.argv[1] && pathToFileURL(realpathSync(process.argv[1])).href === import.meta.url) {
  const { env } = sandbox();
  const node = process.argv[2] === "node";
  const run = spawnSync(node ? process.execPath : "npm", process.argv.slice(node ? 3 : 2), { env, stdio: "inherit" });
  process.exitCode = run.status ?? 1;
}
