import { exitTempRun, makeTempRun } from "./tmp-run.mjs";
// The proof of the displays of the Handbook page. Two fixture
// handbooks in a temporary data folder, the workspace route of the viewer on a free port, and the display code of the
// viewer loaded through its own Vite config. No browser, no model call, no network call outside 127.0.0.1.
//
// The ways it can fail, written before the code:
//   1. handbook-files gives a wrong date, title, lead, or count of sections: front matter, a code fence with "# " lines,
//      a file with no title, a list line as the first line, a long first line.
//   2. handbook-files gets slow on a large handbook, because it now reads each file.
//   3. display-save writes in the handbook folder, or under a name that the request chose.
//   4. displays of one handbook shows the displays of another handbook.
//   5. display-remove leaves the file, or accepts an id that leads out of the displays folder.
//   6. The display actions run in a worker (slow) instead of the server process.
//   7. The example of the guide does not compile, or compiles and does not render the files.
//   8. Code with no function Display gives an unclear error, or the import and export lines of a file break it.
//   9. A built-in display does not render the fixture files.
//  10. Branches is not the first tile of the menu, or not the default, or Map is gone from the menu.
//  11. Branches cuts a folder out of the first view, hides the guide row of index.md, shows a description line, or loses
//      its settings row (Files, Levels down, Names, Sizes, Sort) before it knows its size.
//  13. The copy button of Branches gives a reference without the handbook name or without the "/" of a folder, so
//      the agent cannot read it with one call.
//  12. Branches shows the folder sizes by default (the maintainer, 2026-11-15: "the kb don't have to be shown, maybe with an
//      option but not by default").
//
//   npm run e2e:displays   writes tests/e2e/artifacts/handbook-displays.md. Exit 0 only when every check passes.
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer as createVite } from "vite";

const repo = resolve(".");
const run = makeTempRun("gcontext-displays-");
const home = join(run, "home"), data = join(run, "data");
Object.assign(process.env, { HOME: home, GCONTEXT_DATA_DIR: data, CLAUDE_CONFIG_DIR: join(run, "claude-config"), GCONTEXT_MODEL_PROVIDER: "stub", GCONTEXT_STUB: join(run, "replies") });
const rules = "# Rules of the handbook\n\nPurpose: keep project knowledge.\n\n## Keep\n\n- decision: Decisions with reasons.\n\n## Drop\n\n- task-steps: How one task was done.\n";
const handbookOf = (name: string, files: Record<string, string>) => {
  const folder = join(home, "handbooks", name), state = join(data, name), project = join(home, "projects", name);
  for (const dir of [folder, state, project]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(state, "settings.json"), JSON.stringify({ handbook: folder, reader: { name: "claude-code", project }, since: "2026-01-01T00:00:00.000Z", grouped: false }));
  writeFileSync(join(state, "rules.md"), rules);
  for (const [path, text] of Object.entries(files)) { mkdirSync(join(folder, path, ".."), { recursive: true }); writeFileSync(join(folder, path), text); }
  return { folder, state };
};

// Failure 1: the fixture files.
const LONG = "This first line is long. ".repeat(12).trim();
const FIXTURE: Record<string, string> = {
  "index.md": "# Tides handbook\n\nWhat the tides project knows.\n\n## Folders\n\n- connections\n- modules\n",
  "connections/harborline/guide.md": "---\nkind: connection\n---\n\n# Harborline\n\n- The tide source for Europe.\n\n## Access\n\nA key.\n\n## Limits\n\n100 calls.\n\n```bash\n# not a title\n## not a section\n```\n",
  "modules/parser/notes.md": "No title here, only text.\n\n## One\n",
  "modules/parser/long.md": `# Long lead\n\n${LONG}\n`,
};
const alpha = handbookOf("alpha", FIXTURE);
const beta = handbookOf("beta", { "index.md": "# Beta\n\nThe other handbook.\n" });
utimesSync(join(alpha.folder, "modules/parser/notes.md"), new Date("2026-03-04T10:00:00"), new Date("2026-03-04T10:00:00"));

// Failure 2: a large handbook, 3000 files of about 3 KB in 60 folders.
const LARGE = 3000;
handbookOf("large", Object.fromEntries(Array.from({ length: LARGE }, (_, n) => [`area-${n % 60}/topic-${n}.md`,
  `# Topic ${n}\n\nThe first line of topic ${n}.\n\n${Array.from({ length: 12 }, (_, s) => `## Part ${s}\n\nSome words of part ${s} of topic ${n}, to read and to count.\n`).join("\n")}${"x".repeat(1500)}\n`])));

const { workspaceRoute } = await import("../../viewer/server/route.js");
const traces: Array<{ action: string; where: string }> = [];
const route = (workspaceRoute as (root: string, options: object) => ReturnType<typeof workspaceRoute>)(repo, { trace: (action: string, where: string) => traces.push({ action, where }) });
const server = createServer((req, res) => { void route(req, res); });
await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/workspace/`;
const post = async (action: string, body: object): Promise<{ status: number; body: any }> => {
  const response = await fetch(base + action, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
};
const vite = await createVite({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { middlewareMode: true }, appType: "custom", logLevel: "error" });

const checks: Array<{ group: string; text: string; pass: boolean; saw: string }> = [];
let group = "";
const check = (text: string, pass: unknown, saw: string) => { checks.push({ group, text, pass: !!pass, saw }); process.stdout.write(`${pass ? "PASS" : "FAIL"} ${text} (${saw})\n`); };
const timing: Record<string, string> = {};
const shown = (value: unknown) => JSON.stringify(value);
let crash: string | undefined;
try {
  group = "The data of every display: handbook-files";
  const listing = await post("handbook-files", { instance: "alpha" });
  const byPath = new Map<string, any>((listing.body.files ?? []).map((file: any) => [file.path, file]));
  const one = (path: string) => byPath.get(path) ?? {};
  check("handbook-files lists the 4 fixture files", listing.status === 200 && byPath.size === 4, `${listing.status}, ${[...byPath.keys()].join(", ")}`);
  check("Every file has path, size, date, title, lead, sections, and pending", [...byPath.values()].every((file) => typeof file.size === "number" && /^\d{4}-\d{2}-\d{2}$/.test(file.date)
    && typeof file.title === "string" && typeof file.lead === "string" && typeof file.sections === "number" && Array.isArray(file.pending)), shown(one("index.md")));
  check("index.md: title, the first line under it, 1 section", one("index.md").title === "Tides handbook" && one("index.md").lead === "What the tides project knows." && one("index.md").sections === 1,
    `${one("index.md").title} | ${one("index.md").lead} | ${one("index.md").sections}`);
  const guide = one("connections/harborline/guide.md");
  check("Front matter is skipped, the list mark is dropped from the lead, a code fence counts no title or section", guide.title === "Harborline" && guide.lead === "The tide source for Europe." && guide.sections === 2,
    `${guide.title} | ${guide.lead} | ${guide.sections}`);
  const notes = one("modules/parser/notes.md");
  check("A file with no title: title \"\", the lead is its first line, the date is its last change", notes.title === "" && notes.lead === "No title here, only text." && notes.sections === 1 && notes.date === "2026-03-04",
    `${shown(notes.title)} | ${notes.lead} | ${notes.sections} | ${notes.date}`);
  const long = one("modules/parser/long.md");
  check("A long first line is cut at 200 characters", long.lead.length === 200 && long.lead.endsWith("…") && LONG.startsWith(long.lead.slice(0, -1)), `${long.lead.length} characters`);
  check("A file that changed today has the date of today", one("index.md").date === new Date().toLocaleDateString("sv-SE"), `${one("index.md").date}`);

  group = "Speed on a large handbook";
  await post("handbook-files", { instance: "large" });
  const times: number[] = [];
  let largeCount = 0;
  for (let n = 0; n < 3; n++) { const start = performance.now(); const reply = await post("handbook-files", { instance: "large" }); times.push(Math.round(performance.now() - start)); largeCount = reply.body.files?.length ?? 0; }
  const best = Math.min(...times);
  timing["handbook-files, 3000 files of about 3 KB, best of 3, ms"] = String(best);
  timing["handbook-files, the 3 runs, ms"] = times.join(", ");
  check("The large handbook lists every file with its summary", largeCount === LARGE, `${largeCount} files`);
  check("handbook-files of 3000 files answers in under 1500 ms", best < 1500, `${best} ms`);

  group = "Your displays: displays, display-save, display-remove";
  const empty = await post("displays", { instance: "alpha" });
  check("A handbook starts with no display of its own", empty.status === 200 && shown(empty.body) === shown({ displays: [] }), shown(empty.body));
  const saved = await post("display-save", { instance: "alpha", name: "  Chips  ", code: "function Display() { return null; }", id: "../../rules" });
  const id: string = saved.body.saved?.id ?? "";
  const file = join(alpha.state, "displays", `${id}.json`);
  check("display-save makes a safe id itself and trims the name", saved.status === 200 && /^my-[a-z0-9]{6,40}$/.test(id) && saved.body.saved?.name === "Chips", `${saved.status} ${id} ${saved.body.saved?.name ?? saved.body.error}`);
  check("The display is one file in the state folder: <state folder>/displays/<id>.json with id, name, code, created", existsSync(file)
    && shown(Object.keys(JSON.parse(readFileSync(file, "utf8"))).sort()) === shown(["code", "created", "id", "name"]), file.replace(run, "<run>"));
  check("The handbook folder does not change", shown(readdirSync(alpha.folder).sort()) === shown(["connections", "index.md", "modules"]), readdirSync(alpha.folder).sort().join(", "));
  const listed = await post("displays", { instance: "alpha" });
  check("displays lists the saved display", listed.body.displays?.length === 1 && listed.body.displays[0].id === id && listed.body.displays[0].code === "function Display() { return null; }", `${listed.body.displays?.map((item: any) => item.name).join(", ")}`);
  const other = await post("displays", { instance: "beta" });
  check("The second handbook does not see it", other.status === 200 && other.body.displays?.length === 0 && !existsSync(join(beta.state, "displays")), shown(other.body));
  const noName = await post("display-save", { instance: "alpha", name: " ", code: "function Display() {}" });
  const noCode = await post("display-save", { instance: "alpha", name: "Empty", code: "   " });
  check("A save with no name or no code is refused", noName.status === 400 && noCode.status === 400, `${noName.status}: ${String(noName.body.error).slice(0, 80)}; ${noCode.status}: ${String(noCode.body.error).slice(0, 80)}`);
  const bad = await post("display-remove", { instance: "alpha", id: "../rules" });
  const unknown = await post("display-remove", { instance: "alpha", id: "my-zzzzzzzz" });
  check("A bad id is refused, and rules.md stays", bad.status === 400 && existsSync(join(alpha.state, "rules.md")), `${bad.status}: ${String(bad.body.error).slice(0, 90)}`);
  check("An id with no display is refused", unknown.status === 400 && /no display/.test(unknown.body.error), `${unknown.status}: ${unknown.body.error}`);
  const removed = await post("display-remove", { instance: "alpha", id });
  check("display-remove removes the file, and displays is empty again", removed.status === 200 && removed.body.displays?.length === 0 && !existsSync(file) && (await post("displays", { instance: "alpha" })).body.displays.length === 0, shown(removed.body));
  const where = (action: string) => [...new Set(traces.filter((item) => item.action === action).map((item) => item.where))];
  for (const action of ["handbook-files", "displays", "display-save", "display-remove"]) check(`${action} runs in the server process`, shown(where(action)) === shown(["process"]), shown(where(action)));

  group = "Compile in the browser: the function of the viewer";
  const compile = await vite.ssrLoadModule("/src/displays/compile.ts");
  const guideText = readFileSync(join(repo, "viewer/src/displays/guide.md"), "utf8");
  const example: string = compile.exampleOf(guideText);
  const files = listing.body.files;
  check("The guide has one example, the function Display", example.startsWith("function Display({ files, openFile })"), example.split("\n")[0]!);
  const Example = await compile.compileDisplay(example, React);
  const html = renderToStaticMarkup(React.createElement(Example, { files, openFile: () => {} }));
  check("The example compiles and renders the file titles", html.includes("Tides handbook") && html.includes("Harborline") && html.includes("connections"), `${html.length} characters of HTML, ${(html.match(/<button/g) ?? []).length} buttons`);
  const noDisplay = await compile.compileDisplay("function Other() { return null; }", React).then(() => "compiled", (error: Error) => error.message);
  check("Code with no function Display gives the clear error", noDisplay.startsWith("No function named Display."), noDisplay);
  const broken = await compile.compileDisplay("function Display( { return <div>", React).then(() => "compiled", (error: Error) => error.message);
  check("A syntax error gives the error of the transform", broken !== "compiled" && broken.length > 0, broken.split("\n")[0]!);
  const asFile = await compile.compileDisplay(`import React, { useState } from "react";\nimport "./style.css";\n\nexport default function Board({ files }: { files: { path: string }[] }) {\n  return <ul>{files.map((f) => <li key={f.path}>{f.path}</li>)}</ul>;\n}\n`, React);
  const fileHtml = renderToStaticMarkup(React.createElement(asFile, { files, openFile: () => {} }));
  check("Import lines, export default, another name, and type marks still compile", fileHtml.includes("<li>index.md</li>"), fileHtml.slice(0, 90));

  group = "The built-in displays render the files";
  const registry = await vite.ssrLoadModule("/src/displays/index.ts");
  check("The menu order is Branches, Map, Tree, Columns, Recent, Folders, and Branches is the default", shown(registry.BUILT_IN.map((item: any) => item.name)) === shown(["Branches", "Map", "Tree", "Columns", "Recent", "Folders"]) && registry.DEFAULT_DISPLAY === "branches",
    `${registry.BUILT_IN.map((item: any) => item.name).join(", ")}; default ${registry.DEFAULT_DISPLAY}`);
  const props = { files, all: files, filter: "", clearFilter: () => {}, shown: null, openFile: () => {} };
  const render = (id: string) => renderToStaticMarkup(React.createElement(registry.builtIn(id).Component, props));
  const branches = renderToStaticMarkup(React.createElement(registry.builtIn("branches").Component, { ...props, name: "alpha" }));
  const folderRows = (branches.match(/data-branches-folder="[^"]*"/g) ?? []).map((item) => item.slice(22, -1));
  const fileRows = (branches.match(/data-display-file="[^"]*"/g) ?? []).map((item) => item.slice(19, -1));
  check("Branches shows every folder in the first view: the top, connections, harborline, modules, parser", shown(folderRows.sort()) === shown(["", "connections", "connections/harborline", "modules", "modules/parser"]) && branches.includes(">alpha<"),
    folderRows.map((item) => item || "(top)").join(", "));
  check("Branches shows each file as its own row, and the root index.md as a row marked guide", shown(fileRows.sort()) === shown(["connections/harborline/guide.md", "index.md", "modules/parser/long.md", "modules/parser/notes.md"]) && branches.includes('data-branches-mark="guide"'),
    fileRows.join(", "));
  check("Branches shows no description line of a file", !branches.includes("The tide source for Europe.") && !branches.includes("No title here, only text.") && !branches.includes("What the tides project knows."), `${branches.length} characters`);
  check("Branches has a copy button with \"<handbook>: <path>\" for each folder and file, with a / after a folder", branches.includes(`data-branches-copy="alpha: modules/parser/"`) && branches.includes(`data-branches-copy="alpha: modules/parser/notes.md"`),
    (branches.match(/data-branches-copy="[^"]*"/g) ?? []).slice(0, 3).join(", "));
  check("Branches has a short settings row: Files, Levels down, Visuals, and a More button; Names, Sizes, and Sort wait behind More", ["Files", "Levels down", "Visuals"].every((name) => branches.includes(`data-branches-setting="${name}"`))
    && ["Names", "Sizes", "Sort"].every((name) => !branches.includes(`data-branches-setting="${name}"`)) && branches.includes('aria-expanded="false">More<')
    && ["Show", "All"].every((text) => branches.includes(`aria-pressed="true">${text}<`)) && !branches.includes("display-branches-size"), (branches.match(/aria-pressed="true">[^<]*</g) ?? []).map((item) => item.slice(20, -1)).join(", "));
  const tree = render("tree"), recent = render("recent"), folders = render("folders"), map = render("map"), columns = render("columns");
  check("Tree keeps its rows and data attributes", tree.includes("data-handbook-tree") && tree.includes('data-handbook-folder="connections"') && tree.includes('data-handbook-file="index.md"'), `${(tree.match(/data-handbook-(file|folder)=/g) ?? []).length} rows`);
  check("Recent shows each file by its day, with its title", recent.includes("Harborline") && recent.includes("Long lead") && (recent.match(/data-display-file=/g) ?? []).length === 4, `${(recent.match(/<section/g) ?? []).length} days`);
  check("Folders shows the top index line and a shelf for each top folder", folders.includes("What the tides project knows.") && folders.includes("Connections") && folders.includes("Modules") && folders.includes("Harborline"), `${(folders.match(/class="display-card"/g) ?? []).length} cards`);
  check("Map renders its frame and legend before it knows its size", map.includes("data-display-map") && map.includes("connections") && map.includes("Area: file size."), `${map.length} characters`);
  check("Columns renders the first column", columns.includes("data-display-columns") && columns.includes("Connections") && columns.includes("Pick a file to see its first line."), `${(columns.match(/display-column-row/g) ?? []).length} rows`);
  const filtered = registry.matchFiles(files, "harbor");
  check("Find a file matches the title as well as the path", registry.matchFiles(files, "tides").some((item: any) => item.path === "index.md") && filtered.length === 1, `harbor: ${filtered.map((item: any) => item.path).join(", ")}`);
} catch (error) { crash = error instanceof Error ? error.stack ?? error.message : String(error); check("The proof ran to its end", false, crash); }
server.close();
await vite.close();

const passed = checks.filter((item) => item.pass).length;
const groups = [...new Set(checks.map((item) => item.group))];
const lines = ["# Handbook displays proof", "", "Repeat:", "", "```text", "npm run e2e:displays", "```", "",
  "Two fixture handbooks and a large one (3000 files) in a temporary data folder, the workspace route of the viewer, and the display code of the viewer loaded through its Vite config. No browser and no model call.", "",
  `## Latest run: ${passed} of ${checks.length} checks pass`, "",
  ...groups.flatMap((name) => [`### ${name}`, "", ...checks.filter((item) => item.group === name).map((item) => `- ${item.pass ? "PASS" : "FAIL"}: ${item.text}. Saw: ${item.saw}`), ""]),
  "## Timing on this machine", "", "| Measure | Value |", "| --- | --- |", ...Object.entries(timing).map(([key, value]) => `| ${key} | ${value} |`), "",
  `Temporary run: ${run}`, ""];
mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
writeFileSync(join(repo, "tests/e2e/artifacts/handbook-displays.md"), lines.join("\n"));
process.stdout.write(`${passed} of ${checks.length} checks pass. Artifact: tests/e2e/artifacts/handbook-displays.md\n`);
await exitTempRun(passed === checks.length ? 0 : 1);
