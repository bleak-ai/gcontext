// The static list of the code of each client, by client ID.
//   SERVERS   the server.ts of each client with a prefix in its client.json (src/gateway/server/client-routes.ts).
//   COMMANDS  the cli.ts of each client with commands in its client.json (src/cli/client-commands.ts).
// The loaders of the core load each entry, and leave out one that throws, with its reason. A static import keeps the code
// in the bundle of the Vite config, and npm run check follows it. A later outside client changes this list into a real
// loader.
import type { ClientCli, ClientServer } from "../src/gateway/agents/clients.js";

export const SERVERS: Readonly<Record<string, () => Promise<ClientServer>>> = {
  "chat-copy": () => import("./chat-copy/server.js"),
  "claude-code": () => import("./claude-code/server.js"),
};

export const COMMANDS: Readonly<Record<string, () => Promise<ClientCli>>> = {
  "claude-code": () => import("./claude-code/cli.js"),
};
