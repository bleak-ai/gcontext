// CLI and native hook proof. Failure cases precede code in the load-display decision.
import "./on-path.js";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import type { LoadRecord } from "../../src/gateway/load/contract.js";

const repo = resolve(".");
const run = realpathSync(mkdtempSync(join(tmpdir(), "gcontext-load-display-")));
const project = join(run, "project"), handbook = join(run, "handbook"), data = join(run, "data");
const state = join(data, "display", "load"), config = join(state, "config.json"), session = "display-proof";
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, "claude-config"), GCONTEXT_DATA_DIR: data, NO_COLOR: "1" };
const write = (path: string, text: string) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text); };
mkdirSync(project, { recursive: true });
write(join(data, "display", "settings.json"), JSON.stringify({ handbook, reader: { name: "claude-code", project } }));
write(join(handbook, "index.md"), "# Handbook\nReference files.\n");
const cloudflare = "# Cloudflare\n\nExample connection.\n";
write(join(handbook, "connections/cloudflare.md"), cloudflare);
write(join(handbook, "connections/windows.md"), "# Windows\r\n\r\nExample connection.\r\n");
write(join(handbook, "notes/procedure.md"), "One\nTwo\nThree\nFour\nFive\nSix");
write(join(handbook, "product/calibration.md"), Array.from({ length: 50 }, (_, i) => `Calibration step ${i + 1}.`).join("\n"));
const checks: string[] = [];
const events: { input: object; stdout: string }[] = [];
const snapshots: { label: string; text: string }[] = [];
const base = { session_id: session, cwd: project };
const check = (label: string, ok: unknown) => { if (!ok) throw new Error(label); checks.push(label); };
function command(script: string, args: string[], input?: object, overrides: NodeJS.ProcessEnv = {}): string {
  const result = spawnSync(process.execPath, [join(repo, script), ...args], {
    cwd: project, env: { ...env, ...overrides }, input: input ? JSON.stringify(input) : undefined, encoding: "utf8", timeout: 20000,
  });
  if (result.error || result.status !== 0) throw new Error(result.stderr || String(result.error));
  if (input) events.push({ input, stdout: result.stdout });
  return result.stdout.trimEnd();
}
const cli = (...args: string[]) => command("bin/gcontext.js", ["load", "display", ...args]);
const hook = (kind: string, extra: object = {}) => command("bin/gcontext-load.js", ["--config", config], { ...base, hook_event_name: kind, ...extra });
const status = (columns = 80, overrides: NodeJS.ProcessEnv = {}) => command("bin/gcontext-load.js", ["--config", config, "--status"], { ...base, terminal_width: columns }, overrides);
const currentPart = (text: string) => text.split("\n  Earlier")[0]!.split("\n  Before")[0]!;
const currentStatus = () => currentPart(status());
const details = () => cli("--details", "--session", session);
let turn = 0;
const prompt = (text = "Quasar nebula") => hook("UserPromptSubmit", { prompt: text, prompt_id: `turn-${++turn}` });
const records = (): LoadRecord[] => readdirSync(join(state, "sessions", session)).filter(path => path.endsWith(".json")).sort()
  .flatMap(path => JSON.parse(readFileSync(join(state, "sessions", session, path), "utf8")).records);
function read(path: string, content: string, numLines: number, totalLines: number, startLine = 1): void {
  const filePath = join(handbook, path);
  hook("PostToolUse", { prompt_id: `turn-${turn}`, tool_name: "Read", tool_input: { file_path: filePath },
    tool_response: { type: "text", file: { filePath, content, startLine, numLines, totalLines } } });
}
const strip = (text: string) => text.replace(/\u001b\[[0-9;]*m/g, "");
const snapshot = (label: string) => snapshots.push({ label, text: status() });
let failure: string | undefined;
try {
  cli("--mode", "focus");
  hook("SessionStart", { source: "startup" });
  prompt();
  check("An empty turn uses one clear row", status() === "display: no handbook reads this turn");
  read("connections/cloudflare.md", cloudflare, 4, 4);
  snapshot("Cloudflare read with its final empty line");
  const recorded = records().at(-1)!;
  check("The screenshot Read shape updates the current status", status().includes("connections/cloudflare.md") && !status().includes("no handbook reads") && !currentStatus().includes("partial"));
  check("A counted final empty line keeps its exact text and file version", recorded.endLine === 4 && recorded.text === cloudflare
    && recorded.hash === createHash("sha256").update(cloudflare).digest("hex"));
  prompt();
  read("connections/cloudflare.md", cloudflare, 3, 3);
  read("connections/windows.md", readFileSync(join(handbook, "connections/windows.md"), "utf8"), 4, 4);
  check("Transport newlines and Windows newlines both record full files", details().includes("connections/cloudflare.md: read 1-3")
    && details().includes("connections/windows.md: read 1-4") && !currentStatus().includes("partial"));
  const count = records().length;
  read("connections/cloudflare.md", cloudflare, 5, 5);
  check("An inconsistent line count adds no false record", records().length === count);
  prompt();
  read("notes/procedure.md", "Two\nThree", 2, 6, 2);
  check("A partial read has a visible partial label", status().includes("procedure.md (partial)"));
  read("notes/procedure.md", "One", 1, 6);
  read("notes/procedure.md", "Four\nFive\nSix", 3, 6, 4);
  check("Separate reads of the same version can complete a file", !currentStatus().includes("partial") && details().includes("notes/procedure.md: read 1-6"));
  write(join(handbook, "notes/procedure.md"), "Changed\nTwo\nThree\nFour\nFive\nSix");
  read("notes/procedure.md", "Two\nThree", 2, 6, 2);
  check("An older full version cannot complete a new partial version", status().includes("procedure.md (partial)"));
  prompt("Explain calibration");
  check("A matching prompt cannot add a file before a native Read", !status().includes("calibration.md") && !details().includes("calibration.md"));
  read("product/calibration.md", readFileSync(join(handbook, "product/calibration.md"), "utf8").split("\n").slice(40).join("\n"), 10, 50, 41);
  check("Only returned lines count toward native Read coverage", status().includes("calibration.md (partial)") && details().includes("read 41-50") && !details().includes("1-40"));
  snapshot("Only the returned lines count");
  prompt();
  const first = "product/decisions.md", second = "product/gear-finder.md";
  write(join(handbook, first), "Decision"); read(first, "Decision", 1, 1);
  write(join(handbook, second), "Gear\nDetails"); read(second, "Gear", 1, 2);
  read("connections/cloudflare.md", cloudflare, 4, 4);
  snapshot("Current and earlier files with partial reads");
  const grouped = status();
  check("Relative paths appear once and current files keep their read order", grouped.split("product/decisions.md").length === 2 && grouped.split("product/gear-finder.md").length === 2
    && grouped.indexOf("decisions.md") < grouped.indexOf("gear-finder.md") && grouped.indexOf("gear-finder.md") < grouped.indexOf("connections/cloudflare.md"));
  check("The compact view omits line ranges and repeated source labels", !/loaded|read \d|\d+-\d+/.test(grouped) && grouped.includes("gear-finder.md (partial)"));
  const styled = status(80, { TERM: "xterm-256color", NO_COLOR: undefined });
  write(join(run, "status.ansi"), styled + "\n");
  check("Color preserves all text and honors plain output settings", styled.includes("\u001b[36m") && styled.includes("\u001b[1m") && strip(styled) === grouped
    && !status(80, { TERM: "dumb", NO_COLOR: undefined }).includes("\u001b") && !grouped.includes("\u001b"));
  const deep = "archive/older/reports/report-7.md";
  for (let i = 0; i < 8; i++) {
    const path = `archive/older/reports/report-${i}.md`;
    write(join(handbook, path), "Report"); read(path, "Report", 1, 1);
  }
  const limited = status();
  check("The row limit keeps both current and earlier reads with omitted counts", /\+\d+ more files/.test(limited) && limited.includes("Earlier") && limited.includes("decisions.md") && limited.split("\n").length <= 10);
  check("Details include files omitted from the compact view", details().includes(`${deep}: read 1-1`) && !limited.includes("report-7.md"));
  snapshot("Current and earlier reads at the row limit");
  prompt();
  const unsafe = "notes/unsafe\u001b[31m\nname.md";
  write(join(handbook, unsafe), "First\nSecond"); read(unsafe, "First", 1, 2);
  const safe = strip(status(48, { TERM: "xterm", NO_COLOR: undefined }));
  check("Styled file names cannot add terminal controls or rows", safe.includes("unsafe?[31m?name.md") && !/[\u0000-\u0009\u000b-\u001f\u007f]/.test(safe) && safe.split("\n").length <= 10);
  const narrow = strip(status(28, { TERM: "xterm", NO_COLOR: undefined }));
  check("A clipped filename keeps its partial label when space permits", narrow.includes(" (partial)") && narrow.split("\n").every(line => line.length <= 28));
  check("Very narrow output keeps its column limit with color enabled", strip(status(2, { TERM: "xterm", NO_COLOR: undefined })).split("\n").every(line => line.length <= 2));
  prompt();
  check("A new turn moves files to Earlier while the full tree keeps all reads", status().includes("This turn: no reads") && status().includes("Earlier")
    && cli("--show", "--session", session).includes("cloudflare.md"));
} catch (error) { failure = String(error); process.exitCode = 1; }
write(join(run, "native-events.json"), JSON.stringify(events, null, 2));
const artifact = ["# Focus display and Read proof", "", "Repeat: `node --import tsx tests/e2e/load-display.ts`.", "",
  "Real CLI and native hook processes in temporary folders. No browser checks or live model calls.", "",
  ...checks.map(label => `- PASS: ${label}.`), ...(failure ? [`- FAIL: ${failure}`] : []), "",
  ...snapshots.flatMap(({ label, text }) => [`## ${label}`, "", "```text", text, "```", ""]),
  `Run files: ${run}`, "", "The run keeps native-events.json, status.ansi, the test project, the handbook, and all saved records.", ""].join("\n");
write(join(repo, "tests/e2e/artifacts/load-display.md"), artifact);
console.log(artifact);
