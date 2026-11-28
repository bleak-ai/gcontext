// The catalogue of the folder visuals: the parts and their texts. This is the one source of the texts.
// The server sends the descriptions to Jev (visuals.ts). The viewer takes the topics and the prefixes for the caption
// (viewer/src/displays/visual-parts.ts). The drawings live on the viewer side only.
//
// A part is here only when it has a drawing: Jev never gets a part that the viewer cannot show. box is the fallback
// base; the code picks it, Jev does not get it. none is the empty addition.
//
// No Node import: the viewer bundles this file.

// Raise it when an id, a description, or the meaning of a part changes. Each saved visual keeps the version it was made with.
export const CATALOGUE_VERSION = 1;

export type BasePart = { id: string; description: string; topic: string };
// skip: the bases where the prefix reads badly ("securing security"). The caption then uses the previous addition, or the topic alone.
export type AdditionPart = { id: string; description: string; prefix: string; skip?: string[] };

export const FALLBACK_BASE: BasePart = { id: "box", description: "mixed or general material with no single theme", topic: "mixed topics" };
export const NO_ADDITION = { id: "none", description: "no single action or theme" } as const;

// The 13 drawn bases that Jev can pick. The order is the order of the options in the question.
export const BASES: BasePart[] = [
  { id: "ticket", description: "support requests, customer issues, help desk, complaints, problems that users report", topic: "support requests" },
  { id: "connector", description: "integrations, APIs, third-party services, webhooks, links to external systems", topic: "service connections" },
  { id: "terminal", description: "command line, shell commands, scripts, local development, running tools", topic: "the command line" },
  { id: "database", description: "databases, tables, queries, schemas, stored data, migrations", topic: "databases" },
  { id: "server", description: "servers, hosting, deployment, infrastructure, environments, uptime", topic: "servers" },
  { id: "calendar", description: "schedules, dates, deadlines, events, meetings, release dates", topic: "the schedule" },
  { id: "building", description: "the company, the organization, departments, offices, internal policies", topic: "the company" },
  { id: "envelope", description: "email, letters, newsletters, outreach messages", topic: "email" },
  { id: "chat-bubble", description: "conversations, chat, messaging, community replies", topic: "conversations" },
  { id: "toolbox", description: "tools, utilities, helper scripts, equipment, setup kits", topic: "tools" },
  { id: "coins", description: "money, finance, budgets, pricing, revenue, taxes", topic: "finances" },
  { id: "shield", description: "security, permissions, compliance, privacy, risks", topic: "security" },
  { id: "cloud", description: "cloud platforms, SaaS accounts, cloud storage, managed services", topic: "cloud services" },
];

// The 20 drawn additions. Jev gets them after none.
export const ADDITIONS: AdditionPart[] = [
  { id: "headset", description: "customer service, live support, helping users", prefix: "handling" },
  { id: "check", description: "inspecting, triage, diagnosing, finding the cause, reviewing", prefix: "checking" },
  { id: "fix", description: "fixing, repairing, resolving problems, troubleshooting", prefix: "fixing" },
  { id: "escalate", description: "escalation, handing over, getting more help", prefix: "escalating" },
  { id: "plug", description: "installing, setup, the first connection, adding a service", prefix: "setting up" },
  { id: "maintain", description: "maintenance, updates, upkeep, renewal, health checks", prefix: "maintaining" },
  { id: "secure", description: "protecting, restricting access, encryption", prefix: "securing", skip: ["shield"] },
  { id: "launch", description: "launching, deploying, releasing", prefix: "launching" },
  { id: "debug", description: "bugs, defects, debugging", prefix: "debugging" },
  { id: "notify", description: "notifications, reminders, alerts to people", prefix: "notifications for" },
  { id: "price", description: "prices, plans, discounts", prefix: "pricing of" },
  { id: "history", description: "history, past changes, logs, archive", prefix: "history of" },
  { id: "track", description: "measuring, tracking progress, growth", prefix: "tracking" },
  { id: "write", description: "writing, editing, content, drafting", prefix: "writing for" },
  { id: "plan", description: "planning, checklists, steps to prepare", prefix: "planning" },
  { id: "incident", description: "incidents, outages, errors, alerts", prefix: "incidents in" },
  { id: "automate", description: "automation, triggers, quick actions", prefix: "automating" },
  { id: "schedule", description: "scheduling, booking, deadlines", prefix: "scheduling", skip: ["calendar"] },
  { id: "pay", description: "costs, spending, money flows", prefix: "costs of", skip: ["coins"] },
  { id: "backup", description: "backups, saving, recovery", prefix: "backing up" },
];

// The selection rules of the catalogue. First values, to test.
export const BASE_MIN = 0.4; // below: box
export const ADDITION_MIN = 0.3; // below: none
export const NEXT_MIN = 0.2; // a sub-subfolder whose top pick is the addition of its parent takes the next one at this or more, else none

// The deepest folder that gets a visual of its own. Deeper folders show the plain folder sign.
export const VISUAL_DEPTH = 3;

const baseById = new Map([...BASES, FALLBACK_BASE].map((part) => [part.id, part]));
const additionById = new Map(ADDITIONS.map((part) => [part.id, part]));
export const baseOf = (id: string): BasePart | undefined => baseById.get(id);
export const additionOf = (id: string): AdditionPart | undefined => additionById.get(id);

// The caption of a composed visual: "<prefix of the newest addition> <base topic>", with a capital letter. An addition
// whose skip list names the base gives no prefix; the previous addition gives it, else the topic stands alone.
export function captionOf(visual: { base: string; a1?: string; a2?: string }): string {
  const base = baseOf(visual.base);
  if (!base) return "";
  const fits = (id?: string) => { const part = id ? additionOf(id) : undefined; return part && !(part.skip ?? []).includes(base.id) ? part : undefined; };
  const addition = fits(visual.a2) ?? fits(visual.a1);
  const text = addition ? `${addition.prefix} ${base.topic}` : base.topic;
  return text[0]!.toUpperCase() + text.slice(1);
}
