// The Start box of the Agents tab: the action handbook-start.
// Read only, no model call. The page asks it every 2 seconds while a check is open.
// A handbook of Start a handbook (start "empty" of settings.json) gets the prompt for its agent and the five checks, in
// this order. Any other handbook gets no prompt and no check, so a handbook of today never shows the box.
//   Rules saved                    the handbook has rules.md (PUT /rules/<name>).
//   Plugin in the project folder   the client saw its agent ask from a folder that is not connected yet, since the
//                                  handbook was made (start of its server.ts), or the handbook has an agent of the client.
//   Project connected              the handbook has an agent of the client.
//   Kickoff session arrived        an agent of the client sent a session: a record of a Claude Code agent, else a text.
//   First content in the handbook  a capture of the handbook was accepted, or an agent changed its files directly.
// The client is the first client of settings.json (clients) whose server.ts exports start (ClientStart of
// src/gateway/agents/clients.ts). It fills the prompt: the core does not know its commands.
// server: the address that the Agents tab uses in its commands (GCONTEXT_CONNECT_ADDRESS, else the address of the page).
import { z } from "zod";
import { SERVERS } from "../../clients/index.js";
import type { ClientStart } from "../../src/gateway/agents/clients.js";
import { handbookAgents } from "../../src/gateway/agents/presets.js";
import { toolsFor } from "../../src/gateway/server/client-routes.js";
import { hasRules } from "../../src/gateway/state/paths.js";
import { readSettings } from "../../src/gateway/state/settings.js";
import { firstContent, RESERVED_IDS } from "../../src/gateway/state/start.js";
import { newestSend } from "./connection.js";
import type { StartView } from "./contract.js";

export const START_CHECKS = ["Rules saved", "Plugin in the project folder", "Project connected", "Kickoff session arrived", "First content in the handbook"] as const;

const Request = z.object({ instance: z.string().min(1), server: z.string().min(1).max(500) });

// The client of the start and its start, or undefined.
async function startOf(clients: readonly string[]): Promise<{ id: string; start: ClientStart } | undefined> {
  for (const id of clients) {
    const load = Object.hasOwn(SERVERS, id) ? SERVERS[id] : undefined;
    if (!load) continue;
    try { const server = await load(); if (typeof server.start === "function") return { id, start: server.start }; } catch { /* left out, as in the routes */ }
  }
  return undefined;
}

export async function handbookStart(body: unknown): Promise<StartView> {
  const request = Request.parse(body);
  const settings = readSettings(request.instance);
  if (settings.start !== "empty") return { prompt: null, checks: [] };
  const client = await startOf(settings.clients ?? []);
  if (!client) throw new Error("No client of this handbook gives a start. Its settings.json names no client with a start.");
  const agents = handbookAgents(request.instance).agents.filter((agent) => agent.client === client.id);
  const { prompt, plugin } = client.start({ name: request.instance, server: request.server, reserved: RESERVED_IDS, since: settings.since ?? new Date(0).toISOString() }, toolsFor(client.id));
  let session = false;
  for (const agent of agents) if (!session && await newestSend(request.instance, agent) !== undefined) session = true;
  const done = [hasRules(request.instance), plugin || agents.length > 0, agents.length > 0, session, firstContent(request.instance)];
  return { prompt, checks: START_CHECKS.map((label, index) => ({ label, done: done[index]! })) };
}
