// Observe file reads in the sandbox viewer. Let the proof send real hook signals during a slow read.
if (process.env.GCONTEXT_VIEWER && process.argv.includes("preview")) {
  const fs = require("node:fs");
  const { join } = require("node:path");
  const { syncBuiltinESMExports } = require("node:module");
  const home = process.env.HOME;
  const { large, rollouts } = JSON.parse(fs.readFileSync(join(home, "observed-chats.json"), "utf8"));
  const open = fs.openSync;
  fs.openSync = function (file, ...args) {
    if (rollouts.includes(file)) fs.appendFileSync(join(home, "headers-read"), file + "\n");
    return open.call(fs, file, ...args);
  };
  const read = fs.readFileSync;
  fs.readFileSync = function (file, ...args) {
    const bytes = read.call(fs, file, ...args);
    if (file === large && !fs.existsSync(join(home, "finish-read"))) {
      fs.writeFileSync(join(home, "reading-chat"), "");
      const until = Date.now() + 8000;
      while (!fs.existsSync(join(home, "finish-read")) && Date.now() < until) {
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      }
    }
    return bytes;
  };
  syncBuiltinESMExports();
}
