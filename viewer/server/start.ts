// The Start box of the Agents tab: the action handbook-start.
// Read only, no model call. The page asks it every 2 seconds while a check is open.
// A handbook of Start a handbook (start "empty" of settings.json) gets the prompt for its agent and the four checks, in
// this order. Any other handbook gets no prompt and no check, so a handbook of today never shows the box.
//   Rules saved                    the handbook has rules.md (PUT /rules/<name>).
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
import { additionLink } from "../../src/gateway/capture-flow.js";
import { captureFolders } from "./handbook-changes.js";
import { existingInstance, hasRules } from "../../src/gateway/state/paths.js";
import { readSettings } from "../../src/gateway/state/settings.js";
import { firstContent, RESERVED_IDS } from "../../src/gateway/state/start.js";
import { newestSend } from "./connection.js";
import type { StartView } from "./contract.js";

export const START_CHECKS = ["Rules saved", "Project connected", "Kickoff session arrived", "First content in the handbook"] as const;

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
  const { prompt, kickoffHint } = client.start({ name: request.instance, server: request.server, reserved: RESERVED_IDS, since: settings.since ?? new Date(0).toISOString() }, toolsFor(client.id));
  let session = false;
  for (const agent of agents) if (!session && await newestSend(request.instance, agent) !== undefined) session = true;
  const rules = hasRules(request.instance), connected = agents.length > 0, content = firstContent(request.instance);
  const done = [rules, connected, session, content];
  let firstContentStep: StartView["firstContentStep"];
  if (rules && connected && session && !content) {
    const proposals = captureFolders(request.instance).filter(dir => additionLink(dir)?.status === "proposed");
    firstContentStep = { traces: existingInstance(request.instance).traces, proposals: proposals.length, capture: proposals.length === 1 ? proposals[0] : undefined };
  }
  return { prompt, firstContentStep, kickoffHint: rules && connected && !session && !content ? kickoffHint : undefined, checks: START_CHECKS.map((label, index) => ({ label, done: done[index]! })) };
}
