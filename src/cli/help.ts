import { shared } from "../local/messages.js";
import { clientCommands } from "./client-commands.js";
import { loadHelp } from "./load.js";

const publicCommands = new Set(["setup", "log", "undo", "on", "off", "doctor", "uninstall", "viewer", "show", "remember", "version", "reset", "restore", "serve"]);

export function commandHelp(name: string): string | undefined {
  if (publicCommands.has(name)) return shared("help-" + name);
  if (name === "load") return loadHelp;
  const client = clientCommands().find(({ command }) => command.name === name)?.command;
  return client && [`Usage: gcontext ${client.usage}`, "", ...client.about, ...(client.optionsHelp ? ["", client.optionsHelp] : [])].join("\n");
}

export const mainHelp = () => shared("help-main");
