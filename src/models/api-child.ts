// The child process of runSync of an API runner (api.ts): it reads { provider, request } as JSON on standard input,
// makes the one call, and writes { reply } or { refused } as JSON on standard output.
import { text } from "node:stream/consumers";
import { ApiRefusal, type ApiProvider } from "./api.js";
import { anthropicCall } from "./anthropic.js";
import { openrouterCall } from "./openrouter.js";
import type { ModelRequest } from "./runner.js";

const { provider, request } = JSON.parse(await text(process.stdin)) as { provider: ApiProvider; request: ModelRequest };
let out: object;
try { out = { reply: await (provider === "anthropic" ? anthropicCall : openrouterCall)(request) }; }
catch (error) { if (!(error instanceof ApiRefusal)) throw error; out = { refused: error.message }; }
process.stdout.write(JSON.stringify(out), () => process.exit(0));
