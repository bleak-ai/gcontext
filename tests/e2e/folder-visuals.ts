// The proof of the folder visuals of the Branches display. A fixture
// handbook with nested folders in a temporary data folder, the workspace route of the viewer on a free port, the Jev
// stub of src/models/jev.ts with fixed probabilities, and the drawing code of the viewer loaded through its Vite config.
// No browser, no model call, no Jev call: the keys are taken out of the environment first.
//
// The ways it can fail, written before the code (the failures of the route are in viewer/server/visuals.ts):
//   1. Opening the handbook (the read) makes a Jev call.
//   2. A subfolder gets a visual before its parent has one, or a generate of a parent makes the visuals of its children.
//   3. The saved data misses the part, the top 3, the time, the usage, the text hash, or the catalogue version, or it
//      lands in the handbook folder.
//   4. The selection rules: a low base is not box, a low addition is not none, a sub-subfolder repeats the addition of
//      its parent, or takes a next one below 0.2.
//   5. An empty folder, a folder with no text, a folder deeper than level 3, a path out of the handbook, or an excluded
//      folder reaches Jev.
//   6. A missing key falls back in silence, or a failed call removes the last saved visual.
//   7. Jev gets a part with no drawing, or without its description.
//   8. The folder text passes the budget, leaves a subfolder out, or misses index.md, a docstring, or a manifest.
//   9. A broken file of the visuals is written over.
//  10. Branches loses its look: the Visuals setting is missing, or the drawings and captions do not compose.
//
//   npm run e2e:visuals   writes tests/e2e/artifacts/folder-visuals.md. Exit 0 only when every check passes.
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as createVite } from "vite";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-visuals-")));
const home = join(run, "home"), data = join(run, "data");
delete process.env.JEV_API_KEY; delete process.env.TYPESAFE_API_KEY;
const stubFile = join(run, "jev-stub.json"), requestsFile = join(run, "jev-requests.jsonl");
Object.assign(process.env, { HOME: home, GCONTEXT_DATA_DIR: data, CLAUDE_CONFIG_DIR: join(run, "claude-config"), GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "replies"),
  GCONTEXT_JEV_PROVIDER: "stub", GCONTEXT_JEV_STUB: stubFile });

const folder = join(home, "handbooks", "alpha"), state = join(data, "alpha");
for (const dir of [folder, state, join(home, "projects", "alpha")]) mkdirSync(dir, { recursive: true });
writeFileSync(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "claude-code", project: join(home, "projects", "alpha") }, since: "2026-01-01T00:00:00.000Z", exclude: ["private/", "connections/hidden/"] }));
writeFileSync(join(state, "rules.md"), "# Rules of the handbook\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: Decisions with reasons.\n\n## Drop\n\n- task-steps: How one task was done.\n");
const FILES: Record<string, string> = {
  "index.md": "# Alpha\n\nThe handbook.\n",
  "connections/index.md": "# Connections\n\nHow to reach each service.\n",
  "connections/cloudflare/guide.md": "# Cloudflare\n\nThe DNS and the tunnel.\n\n## Access\n\nA token.\n",
  "connections/cloudflare/verify.py": "\"\"\"Check that the Cloudflare token works.\"\"\"\nprint('ok')\n",
  "connections/cloudflare/manifest.json": JSON.stringify({ description: "Cloudflare connection files" }),
  "connections/cloudflare/dns/records.md": "# DNS records\n\nThe records of the domain.\n",
  "connections/cloudflare/dns/deep/note.md": "# Deep note\n\nA fourth level.\n",
  "playbooks/index.md": "# Playbooks\n\nHow to do things.\n",
  "playbooks/release/playbook.md": "# Release\n\nThe steps of a release.\n",
  "assets/logo.png": "not text",
  "private/secret.md": "# Private\n",
  "connections/hidden/kept-out.md": "# Kept out\n",
};
for (const [path, text] of Object.entries(FILES)) { mkdirSync(join(folder, path, ".."), { recursive: true }); writeFileSync(join(folder, path), text); }
mkdirSync(join(folder, "blank"), { recursive: true });
// A large folder for the budget: 12 subfolders of 30 files with long text, and an index.md that must come first.
writeFileSync(join(folder, "index.md"), FILES["index.md"]!);
mkdirSync(join(folder, "large"), { recursive: true });
writeFileSync(join(folder, "large/zz-last.md"), "# Last file\n\nAt the end of the names.\n");
writeFileSync(join(folder, "large/index.md"), "# Large guide\n\nThe guide of the large folder.\n");
for (let area = 0; area < 12; area++) for (let n = 0; n < 30; n++) {
  mkdirSync(join(folder, `large/area-${area}`), { recursive: true });
  writeFileSync(join(folder, `large/area-${area}/topic-${n}.md`), `# Topic ${area}.${n}\n\n${"Words about this topic. ".repeat(20)}\n\n## Part one\n\n## Part two\n`);
}

const stub = (rule: object) => writeFileSync(stubFile, JSON.stringify({ rules: [rule], requests: requestsFile }));
const requests = (): Array<{ state: string; questions: Record<string, { instructions: string; criteria: Record<string, string | null> }> }> =>
  existsSync(requestsFile) ? readFileSync(requestsFile, "utf8").trim().split("\n").filter(Boolean).map((line) => JSON.parse(line)) : [];

const { workspaceRoute } = await import("../../viewer/server/route.js");
const { folderText, FOLDER_TEXT_BUDGET } = await import("../../viewer/server/folder-text.js");
const { readSetup } = await import("../../src/gateway/state/handbook.js");
const catalogue = await import("../../viewer/server/visual-catalogue.js");
const { decide } = await import("../../src/models/jev.js");
const traces: Array<{ action: string; where: string }> = [];
const route = (workspaceRoute as (root: string, options: object) => ReturnType<typeof workspaceRoute>)(repo, { trace: (action: string, where: string) => traces.push({ action, where }) });
const server = createServer((req, res) => { void route(req, res); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/workspace/`;
const post = async (action: string, body: object): Promise<{ status: number; body: any }> => {
  const response = await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const generate = (path: string) => post("folder-visual-generate", { instance: "alpha", path });
const saved = () => JSON.parse(readFileSync(join(state, "folder-visuals.json"), "utf8")).visuals;
const vite = await createVite({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true }, appType: "custom", logLevel: "error" });

const checks: Array<{ group: string; text: string; pass: boolean; saw: string }> = [];
let group = "";
const check = (text: string, pass: unknown, saw: string) => { checks.push({ group, text, pass: !!pass, saw }); process.stdout.write(`${pass ? "PASS" : "FAIL"} ${text} (${saw})\n`); };
const shown = (value: unknown) => JSON.stringify(value);
const handbookBefore = readdirSync(folder).sort().join(",");
let crash: string | undefined;
try {
  group = "Read: opening the handbook makes no call";
  const first = await post("folder-visuals", { instance: "alpha" });
  check("folder-visuals answers no visual at first", first.status === 200 && shown(first.body) === shown({ visuals: {} }), shown(first.body));
  check("The read makes no Jev call", requests().length === 0, `${requests().length} requests`);

  group = "Order: a subfolder waits for its parent";
  stub({ choice: "connector", confidence: 0.9 });
  const early = await generate("connections/cloudflare");
  check("A subfolder of a top folder with no visual is refused with the parent name", early.status === 400 && early.body.error.startsWith("Generate the visual of connections first"), `${early.status}: ${early.body.error}`);
  const earlier = await generate("connections/cloudflare/dns");
  check("A sub-subfolder names the highest folder with no visual", earlier.status === 400 && earlier.body.error.startsWith("Generate the visual of connections first"), `${earlier.status}: ${earlier.body.error}`);
  check("No call for a refused generate", requests().length === 0, `${requests().length} requests`);

  group = "A top folder: the base";
  const top = await generate("connections");
  const visual = top.body.visuals?.connections;
  check("Generate on a top folder saves its base", top.status === 200 && top.body.saved === "connections" && visual?.slot === "base" && visual?.part === "connector" && visual?.depth === 1, shown(visual && { slot: visual.slot, part: visual.part }));
  check("The saved visual has the top 3, the time, the usage, the text hash, and the catalogue version",
    visual?.options?.length === 3 && visual.options[0].id === "connector" && visual.options[0].p === 0.9 && !Number.isNaN(Date.parse(visual.time)) && visual.usage?.input_tokens > 0
    && /^[0-9a-f]{16}$/.test(visual.textHash) && visual.catalogue === catalogue.CATALOGUE_VERSION && visual.textChars > 0, shown(visual?.options) + ` ${visual?.textHash} v${visual?.catalogue}`);
  check("Only the folder of the request gets a visual: no child", shown(Object.keys(top.body.visuals)) === shown(["connections"]), Object.keys(top.body.visuals).join(", "));
  check("The visual is saved in <state folder>/folder-visuals.json, and the handbook folder does not change", existsSync(join(state, "folder-visuals.json")) && readdirSync(folder).sort().join(",") === handbookBefore, `${readdirSync(state).join(", ")}`);
  const [baseRequest] = requests();
  const baseQuestion = baseRequest?.questions.base;
  const baseOptions = Object.keys(baseQuestion?.criteria ?? {});
  check("One call with one question: base", requests().length === 1 && shown(Object.keys(baseRequest?.questions ?? {})) === shown(["base"]), `${requests().length} calls`);
  check("The base question sends the 13 drawn bases, not box, each with its catalogue description", shown(baseOptions) === shown(catalogue.BASES.map((part: any) => part.id)) && !baseOptions.includes("box")
    && catalogue.BASES.every((part: any) => baseQuestion!.criteria[part.id] === part.description), `${baseOptions.length} options: ${baseOptions.join(", ")}`);
  check("The question text comes from visual-base.md", baseQuestion?.instructions === readFileSync(join(repo, "viewer/server/visual-base.md"), "utf8").trim(), String(baseQuestion?.instructions));
  check("The state is the folder text, within the budget", typeof baseRequest?.state === "string" && baseRequest.state.startsWith("Folder: connections\n") && baseRequest.state.length <= FOLDER_TEXT_BUDGET, `${baseRequest?.state.length} characters`);

  group = "A subfolder: the first addition";
  stub({ choice: "plug", probabilities: { plug: 0.6, configure: 0 } });
  const badStub = await generate("connections/cloudflare");
  check("A stub rule with an option that the question does not have throws, and nothing is saved", badStub.status === 400 && !saved()["connections/cloudflare"], `${badStub.status}: ${badStub.body.error}`);
  stub({ choice: "plug", probabilities: { plug: 0.6, check: 0.2 } });
  const sub = await generate("connections/cloudflare");
  const subVisual = sub.body.visuals?.["connections/cloudflare"];
  check("Generate on a subfolder saves its first addition", sub.status === 200 && subVisual?.slot === "a1" && subVisual?.part === "plug" && subVisual?.depth === 2, shown(subVisual && { slot: subVisual.slot, part: subVisual.part, options: subVisual.options }));
  const addRequest = requests().at(-1)!;
  const addOptions = Object.keys(addRequest.questions.addition?.criteria ?? {});
  check("The addition question sends none and the 20 drawn additions, each with its description", shown(addOptions) === shown(["none", ...catalogue.ADDITIONS.map((part: any) => part.id)])
    && addRequest.questions.addition!.criteria.none === catalogue.NO_ADDITION.description && catalogue.ADDITIONS.every((part: any) => addRequest.questions.addition!.criteria[part.id] === part.description), `${addOptions.length} options`);
  check("The question text comes from visual-addition.md", addRequest.questions.addition?.instructions === readFileSync(join(repo, "viewer/server/visual-addition.md"), "utf8").trim(), String(addRequest.questions.addition?.instructions));

  group = "Selection rules";
  stub({ choice: "secure", probabilities: { plug: 0.5, secure: 0.25 } });
  const dup = await generate("connections/cloudflare/dns");
  const dupVisual = dup.body.visuals?.["connections/cloudflare/dns"];
  check("A sub-subfolder whose top pick is the addition of its parent takes the next one at 0.2 or more", dup.status === 200 && dupVisual?.slot === "a2" && dupVisual?.part === "secure" && /plug is on the parent/.test(dupVisual.note), `${dupVisual?.part}: ${dupVisual?.note}`);
  const firstTime = dupVisual?.time;
  stub({ choice: "plug", probabilities: { plug: 0.7, secure: 0.1 } });
  const dupNone = await generate("connections/cloudflare/dns");
  const noneVisual = dupNone.body.visuals?.["connections/cloudflare/dns"];
  check("With no next one at 0.2, the sub-subfolder gets none", dupNone.status === 200 && noneVisual?.part === "none" && /no next one/.test(noneVisual.note), `${noneVisual?.part}: ${noneVisual?.note}`);
  check("Generate again writes over the saved visual of that folder only", saved()["connections/cloudflare/dns"].part === "none" && saved()["connections/cloudflare/dns"].time >= firstTime && saved()["connections/cloudflare"].part === "plug", `time ${saved()["connections/cloudflare/dns"].time}`);
  stub({ choice: "toolbox", probabilities: { toolbox: 0.35, terminal: 0.3 } });
  const low = await generate("playbooks");
  check("A base below 0.4 gives box", low.status === 200 && low.body.visuals.playbooks.part === "box" && /below 0.4/.test(low.body.visuals.playbooks.note), `${low.body.visuals?.playbooks?.part}: ${low.body.visuals?.playbooks?.note}`);
  stub({ choice: "plan", probabilities: { plan: 0.25 } });
  const lowAdd = await generate("playbooks/release");
  check("An addition below 0.3 gives none", lowAdd.status === 200 && lowAdd.body.visuals["playbooks/release"].part === "none" && /below 0.3/.test(lowAdd.body.visuals["playbooks/release"].note), `${lowAdd.body.visuals?.["playbooks/release"]?.part}: ${lowAdd.body.visuals?.["playbooks/release"]?.note}`);

  group = "Refusals with no call";
  const calls = requests().length;
  stub({ choice: "connector", confidence: 0.9 });
  const deep = await generate("connections/cloudflare/dns/deep");
  check("A folder deeper than level 3 is refused", deep.status === 400 && /deeper than level 3/.test(deep.body.error), `${deep.status}: ${deep.body.error}`);
  const blank = await generate("blank");
  check("An empty folder is refused", blank.status === 400 && /empty/.test(blank.body.error), `${blank.status}: ${blank.body.error}`);
  const assets = await generate("assets");
  check("A folder with no file that gives text is refused", assets.status === 400 && /no file of this folder has text/i.test(assets.body.error), `${assets.status}: ${assets.body.error}`);
  const outside = await Promise.all(["../alpha", "/etc", ".git", "connections/../playbooks", "nothing-here", "index.md", ""].map((path) => generate(path)));
  check("A path out of the handbook, a dot folder, a file, an unknown folder, or no path is refused", outside.every((reply) => reply.status === 400), outside.map((reply) => reply.body.error).join(" | "));
  const excludedReply = await generate("private");
  check("A folder that settings.json excludes is refused", excludedReply.status === 400 && /excludes/.test(excludedReply.body.error), `${excludedReply.status}: ${excludedReply.body.error}`);
  check("None of these refusals made a call", requests().length === calls, `${requests().length - calls} new requests`);

  group = "No key, no silent fallback";
  const before = shown(saved().connections);
  delete process.env.GCONTEXT_JEV_PROVIDER;
  process.env.GCONTEXT_MODEL_PROVIDER = "claude";
  const noKey = await generate("connections");
  check("With no Jev key, Generate gives a plain error that names the key", noKey.status === 400 && /Jev key is missing/.test(noKey.body.error) && /JEV_API_KEY/.test(noKey.body.error), `${noKey.status}: ${noKey.body.error}`);
  process.env.GCONTEXT_MODEL_PROVIDER = "stub";
  const testRunner = await generate("connections");
  check("With the stub model runner and no Jev provider, Generate refuses the network", testRunner.status === 400 && /makes no call here/.test(testRunner.body.error), `${testRunner.status}: ${testRunner.body.error}`);
  process.env.GCONTEXT_JEV_PROVIDER = "stub";
  check("A failed generate keeps the last saved visual", shown(saved().connections) === before, saved().connections.part);

  group = "A broken file of the visuals";
  const good = readFileSync(join(state, "folder-visuals.json"), "utf8");
  writeFileSync(join(state, "folder-visuals.json"), "{ broken");
  const brokenRead = await post("folder-visuals", { instance: "alpha" });
  const brokenWrite = await generate("connections");
  check("The read answers the error, and a generate does not write over the file", brokenRead.status === 400 && brokenWrite.status === 400 && readFileSync(join(state, "folder-visuals.json"), "utf8") === "{ broken", `${brokenRead.body.error}`);
  writeFileSync(join(state, "folder-visuals.json"), good);
  const all = await post("folder-visuals", { instance: "alpha" });
  check("The read gives every saved visual of the handbook", all.status === 200 && shown(Object.keys(all.body.visuals).sort()) === shown(["connections", "connections/cloudflare", "connections/cloudflare/dns", "playbooks", "playbooks/release"]), Object.keys(all.body.visuals).sort().join(", "));
  const where = (action: string) => [...new Set(traces.filter((item) => item.action === action).map((item) => item.where))];
  for (const action of ["folder-visuals", "folder-visual-generate"]) check(`${action} runs in the server process`, shown(where(action)) === shown(["process"]), shown(where(action)));

  group = "The folder text";
  const setup = readSetup("alpha");
  const large = folderText(setup, "large");
  const lines = large.text.split("\n");
  check("The text of a large folder stays within 8,000 characters", large.text.length <= FOLDER_TEXT_BUDGET && large.files === 362, `${large.text.length} characters from ${large.files} files`);
  check("index.md comes first, and each subfolder gets its turn (breadth first)", lines[3] === "- index.md: Large guide" && Array.from({ length: 12 }, (_, area) => large.text.includes(`- area-${area}/topic-0.md`)).every(Boolean),
    lines.slice(0, 6).join(" / "));
  const cloud = folderText(setup, "connections/cloudflare");
  check("A .py docstring and a manifest.json description are read", cloud.text.includes("verify.py: Check that the Cloudflare token works.") && cloud.text.includes("manifest.json: Cloudflare connection files"), cloud.text.replace(/\n/g, " / "));
  const connectionsText = folderText(setup, "connections").text;
  check("An excluded subfolder is not walked", !connectionsText.includes("hidden") && !connectionsText.includes("Kept out") && connectionsText.includes("cloudflare"), connectionsText.split("\n").slice(0, 3).join(" / "));

  group = "The Jev client: option descriptions";
  let sent = "";
  const answer = { model: "jev-x", usage: { input_tokens: 5 }, answers: { q: { type: "choice", choice: "a", probabilities: { a: 0.8, b: 0.2 }, confidence: 0.8 } } };
  const fakeFetch = (async (_url: string, init: { body: string }) => { sent = init.body; return new Response(JSON.stringify(answer), { status: 200 }); }) as unknown as typeof fetch;
  const result = await decide({ state: "x", questions: [{ id: "q", question: "Which?", options: ["a", "b"], descriptions: { a: "the first" } }] }, { apiKey: "not-a-key", fetch: fakeFetch });
  check("A described option sends its text as criteria, and a plain option sends null", shown(JSON.parse(sent).questions.q.criteria) === shown({ a: "the first", b: null }) && result.answers[0]!.choice === "a", shown(JSON.parse(sent).questions.q.criteria));
  sent = "";
  const bad = await decide({ state: "x", questions: [{ id: "q", question: "Which?", options: ["a", "b"], descriptions: { c: "not an option" } }] }, { apiKey: "not-a-key", fetch: fakeFetch }).then(() => "sent", (error: Error) => error.message);
  check("A description of no option is refused before the network", bad !== "sent" && sent === "", bad);

  group = "The viewer: drawings, captions, Branches";
  const parts = await vite.ssrLoadModule("/src/displays/visual-parts.ts");
  check("Every part of the catalogue has its drawing", parts.drawsEveryPart() && [...baseOptions, ...addOptions.filter((id) => id !== "none")].every((id) => parts.hasBase(id) || parts.hasAddition(id)), `${baseOptions.length} bases, ${addOptions.length - 1} additions`);
  const palette = parts.PALETTES[0];
  const big = parts.bigVisual({ base: "connector", a1: "plug", a2: "secure" }, palette);
  check("The large visual composes the base, the face disc, and the corner badge", big.startsWith("<svg") && (big.match(/<circle /g) ?? []).length >= 2 && big.includes(palette.ink), `${big.length} characters`);
  const tile = parts.ownPart("a1", "plug", palette, 40), dark = parts.ownPart("a2", "plug", palette, 40), baseSvg = parts.ownPart("base", "connector", palette, 40);
  check("The own part: a base, a light tile for a subfolder, a dark tile for a sub-subfolder, at the size asked", baseSvg.includes('width="40"') && tile.includes(`fill="${palette.pale}"`) && dark.includes(`fill="${palette.ink}"`) && parts.ownPart("a1", "unknown", palette, 40) === "",
    `${baseSvg.length}, ${tile.length}, ${dark.length} characters`);
  const caption = catalogue.captionOf;
  check("The caption: the prefix of the newest addition and the base topic, with the skip lists", caption({ base: "connector" }) === "Service connections" && caption({ base: "connector", a1: "plug" }) === "Setting up service connections"
    && caption({ base: "shield", a1: "secure" }) === "Security" && caption({ base: "coins", a1: "track", a2: "pay" }) === "Tracking finances",
    [caption({ base: "connector", a1: "plug" }), caption({ base: "shield", a1: "secure" }), caption({ base: "coins", a1: "track", a2: "pay" })].join(" | "));
  const registry = await vite.ssrLoadModule("/src/displays/index.ts");
  const listing = await post("handbook-files", { instance: "alpha" });
  const props = { files: listing.body.files, all: listing.body.files, filter: "", clearFilter: () => {}, shown: null, openFile: () => {}, name: "alpha" };
  const html = renderToStaticMarkup(React.createElement(registry.builtIn("branches").Component, props));
  check("Branches renders with the Visuals setting on by default, and the folders keep their buttons", html.includes('data-branches-setting="Visuals"') && /data-branches-setting="Visuals"[\s\S]*?aria-pressed="true">Show</.test(html)
    && html.includes('data-branches-folder="connections/cloudflare"'), `${html.length} characters`);
} catch (error) { crash = error instanceof Error ? error.stack ?? error.message : String(error); check("The proof ran to its end", false, crash); }
server.close();
await vite.close();

const passed = checks.filter((item) => item.pass).length;
const groups = [...new Set(checks.map((item) => item.group))];
const lines = ["# Folder visuals proof", "", "Repeat:", "", "```text", "npm run e2e:visuals", "```", "",
  "A fixture handbook with nested folders in a temporary data folder, the workspace route of the viewer, the Jev stub with fixed probabilities, and the drawing code of the viewer loaded through its Vite config. No browser, no model call, no Jev call.", "",
  `## Latest run: ${passed} of ${checks.length} checks pass`, "",
  ...groups.flatMap((name) => [`### ${name}`, "", ...checks.filter((item) => item.group === name).map((item) => `- ${item.pass ? "PASS" : "FAIL"}: ${item.text}. Saw: ${item.saw}`), ""]),
  `Temporary run: ${run}`, ""];
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/folder-visuals.md"), lines.join("\n"));
process.stdout.write(`${passed} of ${checks.length} checks pass. Artifact: tests/e2e/artifacts/folder-visuals.md\n`);
process.exit(passed === checks.length ? 0 : 1);
