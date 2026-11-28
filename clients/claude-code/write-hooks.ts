// npm run plugin:hooks: writes plugin/hooks/hooks.json again from pluginHooks of cli.ts, with the hook events of the
// load of the Claude Code reader and the read tool of the door in the plugin. Run it after a change of a script of
// cli.ts; npm run e2e:plugin fails while hooks.json is not its output. It writes only that one file. No model call.
import { writeFileSync } from "node:fs";
import { claudeLoad } from "../../src/readers/claude-code/load/index.js";
import { PLUGIN_READ_TOOL } from "../../src/gateway/server/read-answer.js";
import { pluginHooks } from "./cli.js";

const file = new URL("plugin/hooks/hooks.json", import.meta.url);
writeFileSync(file, `${JSON.stringify(pluginHooks(claudeLoad.events, PLUGIN_READ_TOOL), null, 2)}\n`);
console.log(`Wrote ${file.pathname}.`);
