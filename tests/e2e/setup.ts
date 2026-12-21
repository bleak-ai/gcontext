// The helper and comparison programs in this project are fixtures.
import { strict as assert } from "node:assert";
import { chmodSync, existsSync, lstatSync, readdirSync, readFileSync, readlinkSync, renameSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { agents, fixture, proof, repo, rootGuide } from "./setup-fixture.js";
import { tree } from "../../src/local/registry.js";
const read = (p: string) => readFileSync(p, "utf8");
// Failure cases of shared instruction setup:
// - A direct link between the two root instruction files is refused.
// - The block is written twice, loses the original text, or lacks the Claude Code @ import.
// - The instruction link is replaced, or a temporary or aside file stays in the project.
// - Reset refuses the shared file, replaces the link, or leaves the setup block behind.
// - A link to any file outside the project is accepted.
await proof("flow", (scope) => {
  const { check, project, env, put } = scope;
  agents(scope);
  const run = (s: string) => {
    const out = scope.run(s);
    assert(out.length < 30000 && !out.includes(repo) && !out.includes(env.GCONTEXT_DATA_DIR!), out);
    return out;
  };
  put(join(project, ".gitignore"), "data/");
  for (let i = 0; i < 300; i++) put(join(project, "data", i + ".md"), "Ignored document.");
  for (let i = 0; i < 5; i++) put(join(project, "prompts", i + ".md"), "Write a draft for this campaign.");
  put(join(project, "app.mjs"), "import { readdirSync } from 'node:fs'; readdirSync('prompts')");
  const retention = "Delivery receipts expire after 12 hours.";
  const news = "The owner reviews each campaign before it goes live.";
  const doc = (path: string, text: string) => put(join(project, path), text);
  doc("docs/guide.md", "The campaign guide covers owner review.");
  doc("package.json", JSON.stringify({ files: ["docs/"] }));
  doc("src/index.md", "The source folder contains the review desk.");
  doc("src/app.mjs", "const codeFolder = 'src/';");
  doc("docs/v3.md", "- " + retention);
  doc("docs/v2.md", "The previous version published campaigns immediately.");
  doc("docs/research.md", "Three owners preferred the review desk.");
  doc("docs/index.md", news);
  doc("notes.txt", [
    "Marketing drafts live beside the review desk.",
    "The reviewer can open the proposed copy and its delivery schedule on the same page.",
    "A campaign stays private until the owner accepts both the wording and the publication date.",
    "If the owner asks for edits, the writer opens the same draft and sends it back for review.",
    "The desk shows which version the owner approved so the publisher can find the matching draft.",
    "Changing approved copy returns it to review before anyone can send it to a channel.",
    "Keep the signed receipt with the published version so the team can explain when it went live."
  ].join("\n"));
  doc("review.html", "<p>Review desk</p>");
  doc("old.html", "<p>Old desk</p>");
  doc("AGENTS.md", "Open the review desk before publishing a campaign.");
  const records = join(env.CLAUDE_CONFIG_DIR!, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"));
  put(join(records, "verified.jsonl"), JSON.stringify({ cwd: project }));
  for (let i = 0; i < 3; i++) put(join(records, "memory", i + ".md"), news);
  const before = tree(project, (k) => k === ".git");
  chmodSync(join(project, "README.md"), 0);
  try {
    const stopped = scope.run("setup", { fail: true });
    check("An unreadable document at Start gives INTERNAL_START and writes no log",
      stopped.includes("Nothing was installed and nothing changed.") && stopped.includes("`EACCES:") &&
      !stopped.includes("Done so far") && !readdirSync(env.GCONTEXT_DATA_DIR!).length);
    scope.output("Internal Start stop", stopped);
  } finally { chmodSync(join(project, "README.md"), before["README.md"]![0] as number); }
  const start = run("setup");
  assert(start.includes("Reply **yes**"));
  const installed = "I installed gcontext with `npm install -g @bleak-ai/gcontext`.";
  check("Start names the install only when the agent just made it",
    !start.includes(installed) && scope.run("setup", { env: { GCONTEXT_JUST_INSTALLED: "1" } }).includes(installed));
  check("Start says where it writes, where gcontext keeps its data, and how to remove it",
    ["I write only in `handbook/`.", "`~/.gcontext`", "`gcontext uninstall`"].every((text) => start.includes(text)));
  check("Start names the preset and its four folders",
    start.includes("The handbook starts with the folders of the code repo preset: product, architecture, connections, plans."));
  const setupGuide = read(join(repo, "src/cli/setup/guide.md"));
  check("The guide shows marked person text and answers questions without a secrecy rule",
    setupGuide.includes("Show each marked text") && setupGuide.includes("answer plainly") && !/never show/i.test(setupGuide));
  scope.output("gcontext setup", start);
  const declined = run("setup stop");
  scope.output("gcontext setup stop", declined);
  check(
    "The first command and declining leave the project and data folder untouched",
    JSON.stringify(before) === JSON.stringify(tree(project, (k) => k === ".git")) && !readdirSync(env.GCONTEXT_DATA_DIR!).length,
  );
  doc(".claude/settings.local.json", '{"permissions":{"allow":["Bash(gcontext setup:*)"]}}');
  const accepted = tree(project, (k) => k === ".git");
  const yes = run("setup yes");
  scope.output("gcontext setup yes", yes);
  check("After yes the handbook holds only index.md, rules.md and references/. The brief lists the folders of the preset",
    readdirSync(join(project, "handbook")).sort().join() === "index.md,references,rules.md" &&
    yes.includes("The folders of the code repo preset:\n  - product/: ") && yes.includes("  - plans/: future plans."));
  // Handbook setup delivers the check as basic setup does: the status line in settings.json, owned by the receipt so
  // uninstall removes only its own, a first report with no model call, and the check after each session on.
  const claudeSettings = JSON.parse(read(join(env.CLAUDE_CONFIG_DIR!, "settings.json")));
  const receipt = JSON.parse(read(join(env.GCONTEXT_DATA_DIR!, ".local", "install.json")));
  const settingsEntry = receipt.files?.find((f: { path: string }) => f.path === join(env.CLAUDE_CONFIG_DIR!, "settings.json"));
  const healthHome = env.CONTEXT_HEALTH_HOME!;
  const reportsMade = existsSync(healthHome) ? readdirSync(healthHome).filter((name) => name.startsWith("marketing-agent-")) : [];
  const autoSaved = existsSync(join(healthHome, ".auto.json")) ? JSON.parse(read(join(healthHome, ".auto.json"))) : {};
  check("Handbook setup adds the status line of the check, owned by the receipt, makes the first report and turns the check on",
    typeof claudeSettings.statusLine?.command === "string" && claudeSettings.statusLine.command.endsWith("line.mjs'") &&
      settingsEntry?.statusLine === claudeSettings.statusLine.command && reportsMade.length === 1 &&
      existsSync(join(healthHome, reportsMade[0]!, "settings.json")) && autoSaved[reportsMade[0]!]?.on === true);
  check("Allowing setup between Start and yes passes. Only code hints at documents in a document-only folder",
    yes.includes("Step 3 of 5") && !/docs\/guide\.md +mentioned|src\/index\.md +mentioned/.test(yes));
  check("The memory folder appears once above the list", yes.split(join(records, "memory")).length === 2 &&
    yes.includes("Memory notes are in: ") && yes.includes("  memory: 0.md\n"));
  check(
    "Git excludes the ignored files. All five prompt paths carry a program hint",
    !yes.includes("data/") &&
      Array.from({ length: 5 }, (_, i) => yes.includes("prompts/" + i + ".md   mentioned in app.mjs:1")).every(Boolean),
  );
  const book = join(project, "handbook"), report = join(book, "references/setup-report.md"), product = join(book, "product");
  const overview = join(product, "overview.md"), retentionPage = join(product, "retention.md");
  const installTable = read(report);
  const rows = [...installTable.matchAll(/^\| (.*?) \| \| \| \|$/gm)].map((m) => m[1]!);
  const current: string[] = [];
  const table = installTable.replace(/^\| (.*?) \| \| \| \|$/gm, (_, path: string) => {
    const kind = path.endsWith(".html") || path.startsWith("prompts/")
      ? "stays"
      : path.endsWith("v2.md")
      ? "old"
      : path.endsWith("research.md")
      ? "raw"
      : "current";
    if (kind === "current" && path !== "docs/v3.md") current.push(path.startsWith("memory: ") ? news : read(join(project, path)));
    return "| " + path + " | " + kind + " | " +
      (kind === "stays" ? "" : path === "docs/v3.md" ? "product/retention.md" : "product/overview.md") + " | " +
      ({
        current: "Current campaign guidance.",
        old: "The review desk replaced this design.",
        raw: "Research for the review desk.",
        stays: "The application reads this file.",
      }[kind]) + " |";
  }) + "None.\n";
  put(join(book, "index.md"), rootGuide(book, "Campaign review"));
  const guide = "[Overview](overview.md): Campaign review.\n[Retention](retention.md): Receipt lifetime.\n";
  put(join(product, "index.md"), guide);
  const overviewText = "# Campaign review\n\n" + [...new Set(current)].join("\n") +
    "\nThree owners preferred the review desk. [Research](../references/originals/docs/research.md)";
  put(overview, overviewText);
  const paraphrase = "The team keeps delivery receipts for 12 hours.";
  env.GCONTEXT_SETUP_SCORES = join(scope.root,"scores.json");
  put(env.GCONTEXT_SETUP_SCORES,JSON.stringify({[retention]:{[paraphrase]:0.92}}));
  put(retentionPage, "* " + paraphrase);
  const resumed = run("setup");
  check(
    "An interrupted chat receives the brief and its existing pages",
    ["You are continuing a setup that was interrupted.", "Pages already written:\n`product/overview.md`"].every((s) => resumed.includes(s)),
  );
  check("Stopping leaves written pages in place and the setup sentence resumes the brief",
    run("setup stop").includes("The pages written so far are in handbook/") && run("setup").includes("Pages already written:"));
  const originalRules = read(join(book, "rules.md"));
  put(join(book, "rules.md"), originalRules + "Edit");
  put(report, table.replace(/^\| README.md.*\n/m, "").replace("| AGENTS.md | current", "| AGENTS.md | banana"));
  put(join(product, "index.md"), "[Missing](absent.md)");
  put(overview, "{{missing}} " + "ghp_" + "123456789abcdef");
  const linked = read(join(book, "index.md"));
  put(join(book, "index.md"), linked.replace("- [product/](product/index.md):", "- product/ (no pages yet):"));
  const broken = run("setup check");
  scope.output("Structure findings", broken);
  put(join(book, "index.md"), linked);
  check("A folder that exists while its root line keeps the mark (no pages yet) is a finding",
    broken.includes("index.md: The folder product/ exists now. Make its name in this line a link to product/index.md"));
  check(
    "The structure response names each fix and restores the original rules automatically",
    !broken.includes("--- show") &&
      [
        "missing row",
        "Use current",
        "The link to product/absent.md does not work.",
        "Add a line with a link to this page in product/index.md.",
        "Replace the placeholder",
        "Remove the value and say where it is stored.",
      ].every((s) => broken.includes(s)) && read(join(book, "rules.md")) === originalRules,
  );
  put(join(product, "index.md"), guide);
  put(
    overview,
    "A short page of twenty words cannot describe the research and the decisions that shaped the design for this project.",
  );
  put(report, table.replace(/\| (?:current|raw|stays) \|[^|]*\|/g, "| old | product/overview.md |"));
  check("Marking everything old and pointing to a short page fails", run("setup check").includes("has under 100 words"));
  put(report, table);
  put(overview, overviewText);
  const now = new Date().toISOString();
  put(
    join(records, "organizer.jsonl"),
    JSON.stringify({
      type: "assistant",
      cwd: project,
      sessionId: "organizer",
      timestamp: now,
      message: {
        id: "a",
        usage: { input_tokens: 10000, cache_creation_input_tokens: 100, cache_read_input_tokens: 500, output_tokens: 123 },
      },
    }),
  );
  renameSync(env.GCONTEXT_SETUP_SCORES, env.GCONTEXT_SETUP_SCORES + ".aside");
  const compareStop = run("setup check");
  scope.output("Comparison stop", compareStop);
  assert(compareStop.includes("stopped at step 5") && compareStop.includes("I could not compare"));
  renameSync(env.GCONTEXT_SETUP_SCORES + ".aside", env.GCONTEXT_SETUP_SCORES);
  const good = run("setup");
  scope.output("gcontext setup after comparison retry", good);
  check("Retry after COMPARE runs the check and prints Ready", good.includes("Your handbook is ready") && !good.includes("Do steps 3"));
  check(
    "Ready gives the four steps, zero flags, measured tokens, elapsed time and both old-document messages",
    [
      "**Connect**",
      "**Read**",
      "**Write**",
      "**Check**",
      "0 passages",
      "10,120 input and 131 output",
      "Setup took",
      "Keep the old documents of this repo.",
      "Remove the old documents listed",
    ].every((s) => good.includes(s)) && good.trimEnd().endsWith("Then: end your turn."),
  );
  for (const path of rows) {
    const copy = join(book, "references/originals", path);
    if (path.startsWith("memory: ") || path.endsWith(".html") || path.startsWith("prompts/")) assert(!existsSync(copy));
    else assert(readFileSync(copy).equals(readFileSync(join(project, path))));
  }
  check(
    "Every expected document has an exact copy and all files outside the handbook have their original bytes",
    JSON.stringify(accepted) === JSON.stringify(tree(project, (k) => k === ".git" || k === "handbook")),
  );
  const guideAfter = read(join(book, "index.md"));
  check("After Ready the folders without pages do not exist and the root guide keeps their plain lines",
    ["architecture", "connections", "plans"].every((name) =>
      !existsSync(join(book, name)) && guideAfter.includes("- " + name + "/ (no pages yet): ")));
  check("Checking after the finish tests again and shows status", run("setup check").includes("Capture is on."));
  check("Stopping after Ready keeps capture on", run("setup stop").includes("Capture is on."));
  // An independent first setup compares the same documents against an incomplete set of pages.
  const second = fixture();
  agents(second);
  for (const path of Object.keys(before)) {
    const p = join(project, path);
    if (statSync(p).isFile()) second.put(join(second.project, path), read(p));
  }
  const records2 = join(second.env.CLAUDE_CONFIG_DIR!, "projects", second.project.replace(/[^a-zA-Z0-9]/g, "-"));
  second.put(join(records2, "verified.jsonl"), JSON.stringify({ cwd: second.project }));
  for (let i = 0; i < 3; i++) second.put(join(records2, "memory", i + ".md"), news);
  second.run("setup yes");
  const book2 = join(second.project, "handbook");
  for (const name of ["index.md", "product/index.md", "product/overview.md"]) second.put(join(book2, name), read(join(book, name)));
  second.put(join(book2, "references/setup-report.md"), table);
  second.put(join(book2, "product/retention.md"), "");
  second.put(join(book2, "overview.md"), "# Review desk");
  second.put(join(book2, "index.md"), read(join(book2, "index.md")) + "\n[Review](overview.md): The review desk.");
  second.env.GCONTEXT_SETUP_SCORES = join(second.root, "scores.json");
  const wrong = retention.replace("12", "24");
  second.put(second.env.GCONTEXT_SETUP_SCORES, JSON.stringify({ [retention]: { [wrong]: 0.98 } }));
  const hidden = "The test credential is ghp_" + "0123456789abcdef";
  second.put(join(second.project, "docs/guide.md"), hidden);
  renameSync(join(second.project, "src/index.md"), join(second.root, "gone.md"));
  renameSync(join(records2, "memory/0.md"), join(second.root, "gone-note.md"));
  second.put(join(second.project, ".codex/config.toml"), "# test");
  const firstRound = second.run("setup check");
  scope.output("Repair round", firstRound);
  assert(!read(join(book2, "references/setup-report.md")).includes("## Check result"));
  assert(existsSync(join(book2, "references/originals/docs/v3.md")));
  second.put(join(book2, "product/retention.md"), wrong);
  const secondRound = second.run("setup check");
  second.put(join(second.project, "app.mjs"), "readFolder('prompts');\n");
  const finished = second.run("setup check");
  check(
    "An empty page and a changed number stay flagged despite an exact reference copy. Two rounds end with the honest count",
    firstRound.includes(retention) && firstRound.includes("Round 1 of 2") && secondRound.includes(retention) &&
      secondRound.includes("Round 2 of 2") && finished.includes("2 passages have no clear match") &&
      finished.includes("These files changed while setup ran: `app.mjs`"),
  );
  const finalReport = read(join(book2, "references/setup-report.md"));
  check("Changed bytes are checked, vanished documents are listed, and gone notes and hidden credentials stay out",
    [firstRound, finalReport].every((s) => s.includes("(not shown: this sentence holds a key or a password)") && !s.includes(hidden)) &&
    finalReport.includes("src/index.md: Deleted while setup ran. Not copied.") && !finalReport.includes("memory: 0.md") &&
    !finished.includes(".codex/") && finished.includes("handbook/ (1)") && !existsSync(join(book2, "references/originals/src/index.md")));
  const third = fixture();
  agents(third);
  const existing = join(third.project, "handbook");
  third.put(join(existing, "index.md"), "# Our handbook");
  const foreign = third.run("setup");
  scope.output("Foreign handbook stop", foreign);
  third.put(join(existing, "rules.md"), originalRules);
  const bytes = tree(existing);
  check(
    "A foreign handbook stops setup. An existing gcontext handbook connects without changing its bytes",
    foreign.includes("Rename that folder.") && third.run("setup").includes("This repo already has") &&
      third.run("setup yes").includes("This computer is connected") && JSON.stringify(bytes) === JSON.stringify(tree(existing)),
  );
  const shared = fixture();
  agents(shared);
  const agentsFile = join(shared.project, "AGENTS.md"), claudeFile = join(shared.project, "CLAUDE.md");
  const originalInstruction = "Keep the release checklist current.\n";
  shared.put(agentsFile, originalInstruction);
  symlinkSync("AGENTS.md", claudeFile);
  const linkedStart = shared.run("setup");
  const linkedYes = shared.run("setup yes");
  const linkedBook = join(shared.project, "handbook");
  shared.put(
    join(linkedBook, "references/setup-report.md"),
    read(join(linkedBook, "references/setup-report.md"))
      .replace("| README.md | | | |", "| README.md | current | product/overview.md | Project overview. |")
      .replace("| AGENTS.md | | | |", "| AGENTS.md | stays | | Agent instructions. |") + "None.\n",
  );
  shared.put(join(linkedBook, "index.md"), rootGuide(linkedBook, "Release checklist"));
  shared.put(join(linkedBook, "product/index.md"), "[Overview](overview.md): Project overview.\n");
  shared.put(join(linkedBook, "product/overview.md"), read(join(shared.project, "README.md")));
  const linkedReady = shared.run("setup check");
  const instruction = read(agentsFile);
  const projectFiles = Object.keys(tree(shared.project, (key) => key === ".git"));
  check(
    "A shared instruction file reaches Ready with one Claude Code block, keeps its text and link, and leaves no temporary file",
    !linkedStart.includes("Move the link aside first") && linkedYes.includes("Step 3 of 5") &&
      linkedReady.includes("Your handbook is ready") && instruction.startsWith(originalInstruction) &&
      instruction.split("<!-- gcontext:begin -->").length === 2 &&
      instruction.includes("This project has a handbook: @handbook/index.md") &&
      lstatSync(claudeFile).isSymbolicLink() && readlinkSync(claudeFile) === "AGENTS.md" &&
      !projectFiles.some((path) => /\.(?:next|aside)$/.test(path)),
  );
  shared.run(["reset", "--project", shared.project]);
  check("Reset removes the shared setup block and keeps CLAUDE.md as the same link",
    read(agentsFile) === originalInstruction && lstatSync(claudeFile).isSymbolicLink() && readlinkSync(claudeFile) === "AGENTS.md");
  const outsideLink = fixture();
  agents(outsideLink);
  const outsideFile = join(outsideLink.root, "outside-instructions.md");
  outsideLink.put(outsideFile, "Outside instructions.\n");
  symlinkSync(outsideFile, join(outsideLink.project, "CLAUDE.md"));
  const outsideStop = outsideLink.run("setup", { fail: true });
  check("A CLAUDE.md link outside the project still gives the move-the-link-aside refusal",
    outsideStop.includes("Move the link aside first: " + join(outsideLink.project, "CLAUDE.md")));
  const many = fixture();
  agents(many);
  for (let i = 0; i < 100; i++) many.put(join(many.project, "campaign".repeat(26) + i + ".md"), "Review this campaign.");
  const longList = many.run("setup yes"), structure = many.run("setup check");
  check("Long lists use the report table, and the check shows 40 findings and the count left",
    longList.includes("This repository has 101 files to look at.") && !longList.includes("campaigncampaign") &&
    structure.split("\n").filter((line) => line.includes(": ")).length === 41 &&
    /And [\d,]+ more of the same kinds/.test(structure) && [longList, structure].every((s) => s.length <= 30000));
  const forbidden =
    /\b(?:instances?|engines?|adapters?|hooks?|seeds?|blocks?|inventor(?:y|ies)|maps?|drafts?|sources?|queues?|registr(?:y|ies)|probes?)\b/i;
  const texts = read(join(repo, "src/cli/setup/texts.md")).replaceAll("/hooks", "").replaceAll("hooks.json", "").replaceAll("{{setting}}", "");
  check(
    "Fixed texts use the approved words. Person messages ask for no file choices",
    !forbidden.test(texts) && ![yes, good, foreign, finished].some((s) => /\?/.test(s.split("--- end ---")[0]!)),
  );
});
