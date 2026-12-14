// The build of the package: npm run build:package, and npm pack by itself (prepack). It writes dist/:
//   dist/*.js                  the bundle: cli, hook (the Claude Code hooks), api-child, actions and command (the actions of
//                              the viewer), vite.config (the preview of the viewer), and the chunks that they share. All
//                              packages are in it, but vite.
//   dist/src, clients, viewer/server, templates, skills/gcontext-seed
//                              the files that the code reads, at the same place as in the repo.
//   dist/viewer/dist           the built viewer.
//   dist/package.json          the name and the version.
// import.meta.url of a source file becomes its place under dist/, so new URL("./prompt.md", import.meta.url) finds the copy.
// A failed build ends npm pack. Nothing is deleted: the dist/ of an earlier build moves to node_modules/.cache/, so no old
// file comes into a package.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = fileURLToPath(new URL("..", import.meta.url));
const dist = join(root, "dist");
const CODE = ["src", "clients", "viewer/server"];
const DATA = new Set([".md", ".json", ".html", ".py"]);
const posix = (file) => relative(root, file).split(sep).join("/");
const filesOf = (folder) => readdirSync(join(root, folder), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !entry.parentPath.includes("__pycache__")).map((entry) => join(entry.parentPath, entry.name)).sort();

const old = join(root, "node_modules", ".cache", "gcontext-dist", String(Date.now()));
if (existsSync(dist)) { mkdirSync(dirname(old), { recursive: true }); renameSync(dist, old); }

const { name, version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
mkdirSync(dist);
writeFileSync(join(dist, "package.json"), `${JSON.stringify({ name, version, type: "module" }, null, 2)}\n`);

// The files that the code reads. The plugin folder of Claude Code is for its marketplace: no code reads it.
for (const file of [...CODE, "templates", "skills/gcontext-seed", "skills/gcontext"].flatMap(filesOf)) {
  if (!DATA.has(extname(file)) || posix(file).startsWith("clients/claude-code/plugin/")) continue;
  cpSync(file, join(dist, posix(file)));
}

// The check tool (health/) and the session page (show-context/), at dist/health and dist/show-context. healthToolRoot
// (src/local/health-tool.ts) and showContext (src/local/show-tool.ts) look there first, so a new user needs no second
// install. Every file of their code goes, not only the data files: they run as they are, with no bundle.
const TOOLS = { health: ["bin", "src", "vendor", "LICENSE"], "show-context": ["bin", "src", "LICENSE"] };
const TOOL_SKIP = /(^|\/)(fixtures|test|docs|out|node_modules|e2e|hooks)(\/|$)|\.d\.ts$/;
for (const [tool, parts] of Object.entries(TOOLS)) {
  for (const part of parts) {
    const path = join(root, tool, part);
    const files = part === "LICENSE" ? [path] : filesOf(join(tool, part));
    for (const file of files) if (!TOOL_SKIP.test(posix(file)) && !file.includes("__pycache__")) cpSync(file, join(dist, posix(file)));
  }
}

// The version of the code, for the keys of the caches (src/readers/file-cache.ts).
const hash = createHash("sha256").update(version);
for (const file of CODE.flatMap(filesOf).filter((file) => extname(file) === ".ts")) hash.update(posix(file)).update(readFileSync(file));

const sources = {
  name: "sources",
  setup(plugin) {
    plugin.onLoad({ filter: /\.ts$/ }, ({ path }) => path.includes(`${sep}node_modules${sep}`) ? undefined
      : { loader: "ts", contents: readFileSync(path, "utf8").replaceAll(/\bimport\.meta\.url\b/g, `new URL(${JSON.stringify(`./${posix(path)}`)}, import.meta.url).href`) });
    // The plugins that build the viewer. The preview of the built files does not use them.
    plugin.onResolve({ filter: /^(@vitejs\/plugin-react|@tailwindcss\/vite)$/ }, ({ path }) => ({ path, namespace: "build-only" }));
    plugin.onLoad({ filter: /.*/, namespace: "build-only" }, () => ({ contents: "export default () => [];" }));
  },
};
await build({
  absWorkingDir: root, outdir: dist, bundle: true, splitting: true, format: "esm", platform: "node", target: "node22", minifySyntax: true, logLevel: "warning",
  entryPoints: { cli: "src/cli/gcontext.ts", hook: "src/readers/claude-code/load/run.ts", "api-child": "src/models/api-child.ts", actions: "viewer/server/actions.ts", command: "viewer/server/command.ts", "vite.config": "viewer/vite.config.ts", "health-tools": "src/local/health-tool.ts" },
  external: ["vite"], define: { GCONTEXT_BUILD: JSON.stringify(`${version}-${hash.digest("hex").slice(0, 16)}`) }, plugins: [sources],
  // The CommonJS packages in the bundle call require for the modules of Node.
  banner: { js: 'import { createRequire as packageRequire } from "node:module"; const require = packageRequire(import.meta.url);' },
});

const vite = join(dirname(createRequire(import.meta.url).resolve("vite/package.json")), "bin", "vite.js");
const viewer = spawnSync(process.execPath, [vite, "build", "--outDir", join(dist, "viewer", "dist"), "--emptyOutDir", "--logLevel", "warn"], { cwd: join(root, "viewer"), stdio: ["ignore", "inherit", "inherit"] });
if (viewer.status !== 0) { console.error("build-package: the build of the viewer failed."); process.exit(1); }
