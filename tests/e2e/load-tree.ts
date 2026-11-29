// Native CLI and hook proof. No model call. All state stays in a temporary folder.
import "./on-path.js";
import { legacyProject } from "./setup-fixture.js";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const run = mkdtempSync(join(tmpdir(), "gcontext-load-tree-"));
const project = join(run, "project");
const handbook = join(run, "handbook");
const data = join(run, "data");
const name = "tree-proof";
const config = join(data, name, "load", "config.json");
const artifact = join(repo, "tests/e2e/artifacts/load-tree.md");
const env = { ...process.env, CLAUDE_CONFIG_DIR: join(run, "claude-config"), GCONTEXT_DATA_DIR: data, GCONTEXT_MODEL_PROVIDER: "replay", GCONTEXT_ANSWERS: join(run, "no-answers") };
const checks: { name: string; ok: boolean }[] = [];
const samples: { title: string; text: string }[] = [];
let failure: string | undefined;

function check(title: string, ok: boolean) {
  checks.push({ name: title, ok });
  if (!ok) throw new Error(title);
}

function put(path: string, lines: string[]) {
  const file = join(handbook, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, lines.join("\n"));
}

function command(args: string[]): string {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), ...args], {
    cwd: project, env, encoding: "utf8", timeout: 20_000,
  });
  if (result.status !== 0) throw new Error(`gcontext ${args.join(" ")}: ${result.stderr || result.error || result.status}`);
  return result.stdout;
}

type HookResult = { systemMessage?: string; hookSpecificOutput?: { additionalContext?: string } };
function hook(event: string, extra: Record<string, unknown> = {}, session = "tree-session"): HookResult {
  const result = spawnSync(process.execPath, [join(repo, "bin/gcontext-load.js"), "--config", config], {
    cwd: project, env, encoding: "utf8", timeout: 20_000,
    input: JSON.stringify({ hook_event_name: event, session_id: session, cwd: project, ...extra }),
  });
  if (result.status !== 0) throw new Error(`${event}: ${result.stderr || result.error || result.status}`);
  return result.stdout.trim() ? JSON.parse(result.stdout) as HookResult : {};
}

function read(path: string, start = 1, count?: number): HookResult {
  const filePath = join(handbook, path);
  const lines = readFileSync(filePath, "utf8").split("\n");
  const content = lines.slice(start - 1, count === undefined ? undefined : start - 1 + count);
  return hook("PostToolUse", {
    tool_name: "Read", tool_input: { file_path: filePath, offset: start, ...(count === undefined ? {} : { limit: count }) },
    tool_response: { type: "text", file: { filePath, content: content.join("\n"), startLine: start, numLines: content.length, totalLines: lines.length } },
  });
}

function sample(title: string, result: HookResult) {
  samples.push({ title, text: result.systemMessage ?? "(no systemMessage)" });
}

try {
  mkdirSync(project, { recursive: true });
  put("index.md", ["# Tree proof", "Read product/index.md for the product."]);
  put("product/index.md", ["# Product", "See overview.md."]);
  put("product/overview.md", ["# Product overview", "The product has one handbook."]);
  put("product/ranges.md", ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"]);
  put("unsafe\u001b[31m\nname.md", ["# Filename proof"]);
  legacyProject(project, env, { name, handbook: handbook, load: false });
  command(["load", name, "--mode", "tree"]);
  check("The CLI installs tree mode in a temporary project", JSON.parse(readFileSync(config, "utf8")).mode === "tree");

  const start = hook("SessionStart", { source: "startup" });
  sample("Session start", start);
  check("Start supplies the root index and shows a folder tree", !!start.hookSpecificOutput?.additionalContext?.includes("# Tree proof")
    && !!start.systemMessage?.includes("index.md [full]") && start.systemMessage.includes("product/"));
  check("Unread files have no read claim", !!start.systemMessage?.includes("overview.md [unread]"));
  check("Filenames cannot add terminal controls or extra rows", !start.systemMessage?.includes("\u001b")
    && !!start.systemMessage?.includes("unsafe\\u001b[31m\\u000aname.md"));

  const prompt = hook("UserPromptSubmit", { prompt: "Continue." });
  check("An ordinary prompt adds no index and no repeated tree", !prompt.systemMessage && !prompt.hookSpecificOutput?.additionalContext);

  const partial = read("product/ranges.md", 2, 2);
  sample("Partial Read", partial);
  check("A partial Read stays partial", !!partial.systemMessage?.includes("ranges.md [partial]"));
  const gap = read("product/ranges.md", 6, 1);
  check("A gap in the recorded ranges stays partial", !!gap.systemMessage?.includes("ranges.md [partial]"));
  read("product/ranges.md", 1, 1);
  const covered = read("product/ranges.md", 4, 2);
  sample("Complete ranges", covered);
  check("Joined ranges cover the same file version", !!covered.systemMessage?.includes("ranges.md [full]"));
  const duplicate = read("product/ranges.md", 4, 2);
  check("A duplicate Read adds no repeated tree", !duplicate.systemMessage);

  put("product/ranges.md", ["Changed first", "Second", "Third", "Fourth", "Fifth", "Sixth"]);
  const changed = read("product/ranges.md", 1, 1);
  sample("Changed file version", changed);
  check("A changed file cannot use old ranges to claim full", !!changed.systemMessage?.includes("ranges.md [partial]"));
  const full = read("product/overview.md");
  check("A full native Read has full evidence", !!full.systemMessage?.includes("overview.md [full]"));

  const failed = hook("PostToolUse", { tool_name: "Read", tool_input: { file_path: join(handbook, "product/index.md") }, tool_response: { is_error: true, error: "Read failed" } });
  check("A failed Read adds no tree", !failed.systemMessage);

  const compact = hook("PreCompact", { trigger: "manual", custom_instructions: "" });
  sample("Before compaction", compact);
  check("Compaction changes current evidence to earlier", !!compact.systemMessage?.includes("overview.md [earlier]")
    && compact.systemMessage.includes("index.md [earlier]"));
  const restart = hook("SessionStart", { source: "compact" });
  sample("Start after compaction", restart);
  check("The start after compaction loads the index again", !!restart.hookSpecificOutput?.additionalContext?.includes("# Tree proof")
    && !!restart.systemMessage?.includes("index.md [full]") && restart.systemMessage.includes("overview.md [earlier]"));

  const shown = command(["load", name, "--show", "--session", "tree-session"]);
  check("The saved CLI report matches the last native tree", shown.includes(restart.systemMessage ?? "missing tree"));
  const fresh = hook("SessionStart", { source: "startup" }, "new-tree-session");
  check("A new session does not inherit another session's Reads", !!fresh.systemMessage?.includes("overview.md [unread]"));

  put("index.md", Array.from({ length: 200 }, (_, i) => `Index line ${i + 1}: ${"x".repeat(100)}`));
  for (let i = 0; i < 140; i++) put(`large/file-${String(i).padStart(3, "0")}.md`, ["# Large inventory"]);
  put("deep/a/b/c/d/e/leaf.md", ["# Deep file"]);
  const large = hook("SessionStart", { source: "startup" }, "large-tree-session");
  sample("Large handbook", large);
  const loaded = large.hookSpecificOutput?.additionalContext ?? "";
  check("A large root index supplies a bounded excerpt with partial evidence", loaded.includes("Index line 1:")
    && !loaded.includes("Index line 121:") && loaded.length < 14_000 && !!large.systemMessage?.includes("index.md [partial]"));
  check("A large inventory reports omitted files", /\b\d+ files omitted\./.test(large.systemMessage ?? "")
    && (large.systemMessage?.split("\n").length ?? Infinity) <= 165);
  check("A deep file keeps a safe relative path", !!large.systemMessage?.includes("deep/a/b/c/d/e/leaf.md [unread]"));

  const noIndex = join(run, "no-index");
  mkdirSync(noIndex, { recursive: true });
  writeFileSync(join(noIndex, "leaf.md"), "# Leaf");
  legacyProject(project, env, { name, handbook: noIndex, load: false });
  const installed = spawnSync(process.execPath, [join(repo, "bin/gcontext.js"), "load", name, "--mode", "tree"], {
    cwd: project, env, encoding: "utf8", timeout: 20_000,
  });
  check("Setup installs for a handbook without its root index, so the guard and the rules still apply", installed.status === 0);
  // Point the installed native hook at this fixture to test loss of the index after setup.
  // This avoids deleting any fixture file.
  writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, "utf8")), handbook: noIndex }));
  const missing = hook("SessionStart", { source: "startup" }, "missing-index-session");
  sample("No root index", missing);
  const missingText = missing.hookSpecificOutput?.additionalContext ?? "";
  check("A missing root index shows the inventory, and the start text gives the rules of use with no handbook text",
    missingText.includes("Do not write or change files in the handbook folder.") && !missingText.includes("### ")
    && !!missing.systemMessage?.includes("leaf.md [unread]"));
} catch (error) {
  failure = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  const passed = checks.filter((item) => item.ok).length;
  const clean = (text: string) => text.replaceAll(run, "<temporary run>");
  const output = [
    "# Tree mode E2E proof", "", `Result: ${failure ? "FAIL" : "PASS"}. ${passed}/${checks.length} checks pass.`, "",
    "Run: `node --import tsx tests/e2e/load-tree.ts`.", "",
    "This proof runs the real CLI and native hook runner with synthetic event input.",
    "It makes no model call. It uses a temporary project, handbook, and GCONTEXT_DATA_DIR.",
    "Browser checks were not run. Live Claude Code rendering was not tested.", "",
    ...(failure ? [`Failure: ${clean(failure)}`, ""] : []),
    ...checks.map((item) => `- ${item.ok ? "PASS" : "FAIL"}: ${item.name}.`), "",
    ...samples.flatMap((item) => [`## ${item.title}`, "", "```text", clean(item.text), "```", ""]),
  ].join("\n");
  writeFileSync(artifact, output);
  process.stdout.write(`${failure ? "FAIL" : "PASS"}: ${passed}/${checks.length}. Artifact: ${artifact}\n`);
  if (failure) process.stderr.write(`${clean(failure)}\n`);
}
