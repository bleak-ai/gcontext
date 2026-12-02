import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, renameSync } from "node:fs";
import { dailyProject, proof } from "./setup-fixture.js";
import { alive, freeRange, read, until, ViewFixture } from "./view-fixture.js";

await proof("view-idle", async scope => {
  const v = new ViewFixture(scope), { env, check } = scope;
  const port = await freeRange(), data = env.GCONTEXT_DATA_DIR!;
  env.GCONTEXT_VIEWER_IDLE_MS = "1500";
  env.GCONTEXT_DOOR_PORT = String(port);
  const stream = new AbortController();
  try {
    const h = dailyProject(scope);
    const home = scope.run("captures").match(/Your project in gcontext: (\S+)/)![1]!;
    const pid = v.trackViewer()!;
    assert.equal(new URL(home).hash, "#/instance?instance=" + h.p.name);
    const response = await fetch(new URL("/workspace/events?instance=" + h.p.name, home), { signal: stream.signal });
    assert(response.ok && response.headers.get("content-type")?.includes("text/event-stream"));
    await until(() => !alive(pid), "An open stream kept the viewer alive", 10000);
    check("An idle viewer exits with its event stream open", true);
    stream.abort();

    const front = v.start(["viewer", "--port", String(port)]);
    await until(() => read(v.viewerFile).port === port, "Foreground viewer did not register");
    const moved = v.trackViewer()!;
    renameSync(data, data + ".aside");
    try {
      await until(() => !alive(moved) && !alive(front), "Viewer kept running after its data folder moved", 20000);
      check("Moving the data folder stops a foreground viewer within 20 seconds", true);
    } finally { renameSync(data + ".aside", data); }

    const starter = spawn(process.execPath, ["-e", `
      const child = require("node:child_process").spawn(process.execPath, process.argv.slice(1), { stdio: "ignore" });
      process.stdout.write(String(child.pid) + "\\n");
      child.unref();
      process.stdin.resume();
    `, env.GCONTEXT_PROOF_CLI!, "viewer", "--port", String(port + 1)], { env, cwd: scope.project, stdio: ["pipe", "pipe", "pipe"] });
    v.pids.add(starter.pid!);
    const cli = await new Promise<number>((resolve, reject) => {
      starter.once("error", reject);
      starter.stdout.once("data", value => resolve(Number(value.toString().trim())));
    });
    v.pids.add(cli);
    await until(() => existsSync(v.viewerFile) && read(v.viewerFile).port === port + 1, "Orphan fixture did not start");
    const orphan = v.trackViewer()!;
    await v.stop(starter.pid!);
    await until(() => !alive(cli) && !alive(orphan), "Orphaned foreground viewer stayed alive", 10000);
    check("A foreground viewer exits after its starter dies and it becomes idle", true);
  } finally {
    stream.abort();
    await v.finish();
    check("All starter and viewer PIDs stopped: " + [...v.pids].join(", "), true);
  }
});
