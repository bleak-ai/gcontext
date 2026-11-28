// Create of New handbook: a handbook with no project. It writes the
// state folder (settings.json, rules.md, and the empty package inbox) and the handbook folder under
// GCONTEXT_HANDBOOKS_DIR, by default ~/gcontext-handbooks/<name>. Nothing goes into a project folder. No model call.
// The reader of settings.json is package, so the Sessions tab has a source before the first agent. A Claude Code agent
// that registers later brings its records, and a curl agent its texts (src/readers/inputs.ts). The picked clients go
// into settings.json as clients, and the Connection tab shows them as waiting.
// How the handbook starts is a separate choice from the client:
//   empty   Start a handbook of the viewer: one index.md
//           (templates/root-index.md) and no rules.md. Its agent asks the purpose and saves the rules (PUT /rules/<name>).
//           settings.json gets start "empty", the mark of the Start box and of the kickoff text. The page asks only the
//           name: it replaced the New handbook form of the viewer review, item 7 (the maintainer, 2026-11-16).
//   coding  templates/rules.md and the starter folders of templates/handbook/, as gcontext init makes them.
//   copy    a copy of rules.md of another handbook, and one index.md (templates/root-index.md).
// The viewer offers only empty. coding and copy stay for other code. purpose: one sentence for coding and copy; it
// becomes the Purpose line of rules.md. With none, the start keeps its own. Rules with no keep line are valid.
// No {{...}} blank stays in a file of the new handbook: {{name}} becomes the name, and any other blank, such as
// {{one sentence: what the project is}}, goes with the spaces before it. The agent gets the root index.md as its start
// text, so a blank would reach it as text. Every check runs before the first write.
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { emptyFolder, starterHandbook, starterRules, write, writeHandbookFiles } from "../../src/cli/init.js";
import { readClients } from "../../src/gateway/agents/clients.js";
import { NAME, dataDirectory, existingInstance, handbooksDirectory, instancePaths } from "../../src/gateway/state/paths.js";
import { parseRules } from "../../src/gateway/state/rules.js";
import { setPurpose } from "../../src/gateway/state/rules-text.js";
import { DEFAULT_MODEL, writeSettings } from "../../src/gateway/state/settings.js";
import type { CreateReply } from "./contract.js";

const REPO = fileURLToPath(new URL("../../", import.meta.url));
const ROOT_INDEX = join(REPO, "templates", "root-index.md");

// A blank {{...}} of a template, with the spaces before it on its line.
const BLANK = /[ \t]*\{\{[^{}\n]*\}\}/g;
const withoutBlanks = (text: string, name: string) => text.replaceAll("{{name}}", name).replace(BLANK, "");

const plain = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

export function createHandbook(body: unknown): CreateReply {
  if (!plain(body)) throw new Error("Give the name, what the handbook is for, and the clients.");
  const { name, start, from, purpose: wanted } = body;
  let { clients } = body;
  if (wanted !== undefined && (typeof wanted !== "string" || wanted.length > 500)) throw new Error("What is it for? is one sentence of at most 500 characters.");
  // One line, with no dot at the end: the page reads it after the name.
  const purpose = typeof wanted === "string" ? wanted.replace(/\s+/g, " ").trim().replace(/\.$/, "") : "";
  if (typeof name !== "string" || !NAME.test(name) || name.length > 64) {
    throw new Error("The name uses letters, digits, \".\", \"_\", and \"-\", starts with a letter or a digit, and has at most 64 characters.");
  }
  const paths = instancePaths(name);
  if (existsSync(paths.root)) throw new Error(`The name ${name} is taken: ${paths.root} exists. Nothing is written. Pick another name.`);
  const handbook = join(handbooksDirectory(), name);
  if (existsSync(handbook) && !statSync(handbook).isDirectory()) throw new Error(`${handbook} is a file. Nothing is written. Pick another name.`);
  if (!emptyFolder(handbook)) throw new Error(`The folder ${handbook} exists and holds files. Nothing is written. Pick another name, or move that folder.`);
  const { clients: catalogue } = readClients();
  // The empty start takes the client of the catalogue that declares start; the page names no client.
  if (start === "empty") {
    const starter = catalogue.find((client) => client.start);
    if (!starter) throw new Error("No client of this server declares start in its client.json, so Start a handbook has no agent to set up.");
    clients = [starter.id];
  }
  if (!Array.isArray(clients) || !clients.length) throw new Error("Pick one or more clients.");
  for (const id of clients) {
    if (typeof id !== "string" || !catalogue.some((client) => client.id === id && client.pick)) throw new Error(`${String(id)} is not a client that a new handbook can pick.`);
  }
  let rules: string | null;
  let files: Map<string, string>;
  if (start === "empty") {
    rules = null;
    files = new Map([["index.md", readFileSync(ROOT_INDEX, "utf8")]]);
  } else if (start === "coding") {
    rules = starterRules(REPO, name);
    files = starterHandbook(REPO, name);
  } else if (start === "copy") {
    if (typeof from !== "string" || !NAME.test(from)) throw new Error("Pick the handbook whose rules the new handbook copies.");
    let source: string;
    try { source = readFileSync(existingInstance(from).rules, "utf8"); } catch { throw new Error(`No handbook ${from} with a rules.md in the data folder.`); }
    rules = source;
    files = new Map([["index.md", readFileSync(ROOT_INDEX, "utf8")]]);
  } else throw new Error("Pick how the handbook starts: empty, the coding project rules, or the rules of a handbook.");
  rules = rules === null ? null : withoutBlanks(rules, name);
  if (rules !== null && purpose) rules = setPurpose(rules, purpose);
  files = new Map([...files].map(([path, text]) => [path, withoutBlanks(text, name)]));
  if ([rules ?? "", ...files.values()].some((text) => text.includes("{{"))) throw new Error("A starter file has a blank that is not closed. Nothing is written.");
  // Rules with no keep line are valid (the maintainer, 2026-11-16: "Purpose is enough").
  if (rules !== null) {
    try { parseRules(rules); } catch (error) { throw new Error(`The rules do not read: ${error instanceof Error ? error.message : String(error)}`); }
  }

  // The writes. The state folder is made without recursive, so a second Create of the same name at the same moment fails.
  mkdirSync(dataDirectory(), { recursive: true });
  try { mkdirSync(paths.root); } catch { throw new Error(`The name ${name} is taken: ${paths.root} exists. Nothing is written. Pick another name.`); }
  writeSettings(name, { handbook, reader: { name: "package" }, since: new Date().toISOString(), model: DEFAULT_MODEL, grouped: true, exclude: [], protect: [],
    clients: [...new Set(clients as string[])], ...(start === "empty" && { start: "empty" as const }) });
  if (rules !== null) write(paths.rules, rules.endsWith("\n") ? rules : `${rules}\n`);
  mkdirSync(join(paths.root, "inbox"), { recursive: true, mode: 0o700 });
  writeHandbookFiles(handbook, files);
  return { name, traces: paths.traces, handbook, files: [...files.keys()] };
}
