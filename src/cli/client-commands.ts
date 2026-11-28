// The CLI commands of the clients. A client file declares its
// commands in "commands" (src/gateway/agents/clients.ts); its cli.ts, from the static list COMMANDS of clients/index.ts,
// runs them with the tools of CliTools. gcontext checks the words and the options of a command first, as for its own
// commands, and lists the commands in gcontext --help (help.ts). gcontext load <name> --off asks the off of each client with a
// cli.ts. A client that does not load is left out: its command is unknown, and --off goes on without it.
import { COMMANDS } from "../../clients/index.js";
import { catalogue, type ClientCli, type ClientCommand, type CliTools } from "../gateway/agents/clients.js";
import { sendsClaudeCodeRecords, agentOf, AgentFile, ADD_PRESETS } from "../gateway/agents/presets.js";
import { writeJson } from "../gateway/load/state.js";
import { DOOR_READ_TOOL, DOOR_SERVER } from "../gateway/server/read-answer.js";
import { instancePaths, NAME } from "../gateway/state/paths.js";
import { priorStatusCommand, STATUS_INNER } from "../readers/claude-code/load/base-status.js";
import { claudeLoad } from "../readers/claude-code/load/index.js";
import { disabledHooks, plain, quote, same, settingsAt, withoutCommands } from "./project-settings.js";

export const cliTools: CliTools = {
  isName: (text) => NAME.test(text),
  stateFolder: (name) => instancePaths(name).root,
  writeJson,
  settings: { read: (file) => settingsAt(file), hooksOff: disabledHooks, withoutCommands, same, plain, quote },
  claudeCode: {
    events: claudeLoad.events,
    priorStatusCommand,
    statusInner: STATUS_INNER,
    agentFile: (value) => {
      const agent = agentOf(AgentFile.parse(value));
      if (!sendsClaudeCodeRecords(agent)) throw new Error(`the agent ${agent.id} of the client ${agent.client} has no reader of Claude Code records`);
      return { id: agent.id, label: agent.label, reader: agent.reader, load: agent.load, add: agent.add, records: ADD_PRESETS[agent.add].record };
    },
  },
  door: { server: DOOR_SERVER, readTool: DOOR_READ_TOOL },
};

// The commands of the catalogue, with their client.
export const clientCommands = (): Array<{ client: string; command: ClientCommand }> =>
  catalogue().clients.flatMap((client) => (client.commands ?? []).map((command) => ({ client: client.id, command })));

async function cliOf(client: string): Promise<ClientCli | undefined> {
  const load = Object.hasOwn(COMMANDS, client) ? COMMANDS[client] : undefined;
  if (!load) return undefined;
  try { return await load(); } catch (error) {
    process.stderr.write(`gcontext: the client ${client} is left out: its cli.ts throws when it loads: ${error instanceof Error ? error.message : String(error)}\n`);
    return undefined;
  }
}

// One command of a client, or undefined when no client adds it. check: the check of the words and the options of gcontext.
export async function runClientCommand(name: string, words: string[], options: Record<string, string>, check: (command: ClientCommand) => void): Promise<string | undefined> {
  const found = clientCommands().find((item) => item.command.name === name);
  if (!found) return undefined;
  check(found.command);
  const cli = await cliOf(found.client);
  if (!cli) throw new Error(`The client ${found.client} adds the command ${name}, and its cli.ts does not load (clients/index.ts).`);
  return cli.run(name, words, options, cliTools);
}

// The off of each client for one handbook: the texts of the clients that had something on, or undefined.
export async function clientsOff(name: string): Promise<string | undefined> {
  const texts: string[] = [];
  for (const client of catalogue().clients) {
    const cli = await cliOf(client.id);
    const text = cli?.off?.(name, cliTools);
    if (text !== undefined) texts.push(text);
  }
  return texts.length ? texts.join("\n") : undefined;
}
