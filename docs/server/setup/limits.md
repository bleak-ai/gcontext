# Limits of the server

- The record on the server holds everything that Claude Code wrote, also tool output, file contents, and secrets. The reader drops the secret files before any model call. The tailnet is the only gate of the main listener.
- The server takes a record of up to 256 MB and a package of up to 50 MB.
- The viewer route `/fs` reads only the data folder and the handbook folders.
- The status line of `connect` asks the server every second while a session is open.

Code: `src/gateway/server/`, `src/cli/gcontext.ts` (`serve`), `viewer/vite.config.ts`. Proof: `npm run e2e:server`.
