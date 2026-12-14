import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HomeChangeDetail } from "../../viewer/server/home.js";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, renameSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { get as httpGet } from "node:http";
import type { Server } from "node:net";
import { createServer } from "vite";
import { dailyProject, proof, repo } from "./setup-fixture.js";
import { ViewFixture, closeServer, freeRange, occupy, read, until } from "./view-fixture.js";
import type { HomeView, RecordItem } from "../../viewer/server/contract.js";

await proof("view", async scope => {
  // Without context-health the shortcut can lose the project behind an empty list.
  // With or without the helper's address, the saved handbook changes must still open.
  scope.env.GCONTEXT_HEALTH_TOOL = join(scope.root, "optional-health-tool");
  const v = new ViewFixture(scope), { env, run, put, project, check, output } = scope;
  const first = await freeRange(), base = (port: number) => "http://127.0.0.1:" + port;
  env.GCONTEXT_DOOR_PORT = String(first);
  env.GCONTEXT_RETRY_MS = "30";
  const held: Server[] = [];
  try {
    // An installed CLI can find the external health tool but lose its session reader.
    // The first scan then counts no older sessions and the owner cannot check them.
    const olderRoot = join(scope.root, "older-project");
    const olderData = join(scope.root, "older-reports");
    const olderKey = "older-project-" + createHash("sha256").update(olderRoot).digest("hex").slice(0, 6);
    put(join(olderRoot, "README.md"), "# Older project\n");
    put(join(olderData, olderKey, "settings.json"), JSON.stringify({ root: olderRoot }));
    const olderFile = join(env.CLAUDE_CONFIG_DIR!, "projects", olderRoot.replace(/[^A-Za-z0-9]/g, "-"), "before-setup.jsonl");
    put(olderFile, ["Use a second reviewer.", "Record who approved the release."].map(content =>
      JSON.stringify({ type: "user", message: { role: "user", content } })).join("\n"));
    run("local-sweep", { env: { GCONTEXT_HEALTH_TOOL: join(repo, "health"), CONTEXT_HEALTH_HOME: olderData,
      GCONTEXT_DATA_DIR: join(scope.root, "older-data") } });
    check("The installed CLI counts an older session for checking with the configured health tool",
      read(join(olderData, olderKey, "check-queue.json")).older?.["before-setup"]?.check === true);
    const h = dailyProject(scope);
    const event = (kind: string, session: string, host = "claude") => run(["local-event", host, kind], {
      input: JSON.stringify({ cwd: project, session_id: session, hook_event_name: kind }),
    });
    const start = (session: string) => JSON.parse(event("SessionStart", session)).systemMessage as string;
    const added = "aa000000-0000-4000-8000-000000000001", empty = "bb000000-0000-4000-8000-000000000002", missing = "missing-chat-for-proof";
    for (const session of [added, empty, missing]) start(session);
    function chat(session: string, title: string, sentence: string, at = new Date().toISOString()) {
      const file = join(env.CLAUDE_CONFIG_DIR!, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"), session + ".jsonl");
      put(file, [title, sentence].map((content, i) => JSON.stringify({
        type: "user", uuid: session + i, cwd: project, sessionId: session, timestamp: at, message: { role: "user", content },
      })).join("\n"));
      put(join(env.HOME!, "sentence"), sentence);
    }
    event("SessionEnd", missing);
    chat(empty, "Delivery receipts", "The delivery receipt was sent.");
    put(join(env.HOME!, "claude-mode"), "drop");
    event("SessionEnd", empty);
    run("local-worker --once");
    const sentence = "A person approves each draft before publication.";
    chat(added, "Approval for drafts", sentence);
    put(join(env.HOME!, "claude-mode"), "");
    event("SessionEnd", added);
    run("local-worker --once");
    const receipts = readdirSync(join(h.dir, "results")).map(f => read(join(h.dir, "results", f)));
    const receipt = receipts.find(r => r.session === added);
    assert(receipt?.change);
    const queue = join(h.dir, "queue"), queueFile = readdirSync(queue).map(f => join(queue, f)).find(f => read(f).session === missing)!;
    let worker = v.start(["local-worker"]);
    const doorAt = async (pid: number, port: number) => until(() => existsSync(v.doorFile) && read(v.doorFile).pid === pid && read(v.doorFile).port === port, "Missing door " + port);
    await doorAt(worker, first);
    const origin = base(first);
    const post = (action: string, values: Record<string, string> = {}) => fetch(origin + "/workspace/" + action, {
      method: "POST", headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({ instance: h.p.name, ...values }),
    });
    const rows = async (session?: string): Promise<RecordItem[]> => {
      const reply = await post("records", session ? { session } : {});
      assert.equal(reply.status, 200);
      return reply.json();
    };
    const failedId = read(queueFile).id;
    assert.equal((await fetch(origin + "/door")).status, 200);
    assert(!existsSync(v.viewerFile));
    const address = origin + "/c/" + receipt.id.slice(0, 8);
    const location = (await fetch(address, { redirect: "manual" })).headers.get("location")!;
    assert.equal(location, "/#/home/" + h.p.name + "?change=" + receipt.change);
    assert.equal((await fetch(address, { redirect: "manual" })).status, 302);
    const foreign = await new Promise<number | undefined>((resolve, reject) => {
      httpGet(origin + "/door", { headers: { Host: "evil.example" } }, res => { res.resume(); resolve(res.statusCode); }).on("error", reject);
    });
    assert.equal(foreign, 403);
    const captures = run("captures");
    output("gcontext captures", captures);
    assert(captures.includes("Your project in gcontext: " + origin + "/p/" + h.p.name));
    const handbookPage = "/#/home/" + h.p.name;
    assert.equal((await fetch(origin + "/p/" + h.p.name, { redirect: "manual" })).headers.get("location"), handbookPage);
    const { traces } = await (await post("home")).json() as HomeView;
    const legacy = join(traces, "older-session", "capture-1");
    put(join(legacy, "addition/status.json"), JSON.stringify({ status: "accepted", written: ["index.md"] }));
    put(join(legacy, "addition/after/index.md"), "# Earlier handbook\n");
    const handbook: HomeView = await (await post("home")).json();
    check("The shortcut opens the registered handbook with the finished session's changed file",
      handbook.name === h.p.name && handbook.changes.some((change: { id: string; files: { path: string }[] }) =>
        change.id === receipt.change && change.files.some(file => file.path === receipt.file)));
    assert.equal((await fetch(origin + "/c/00000000", { redirect: "manual" })).headers.get("location"), "/");
    for (const segment of ["unregistered", "%ZZ", h.p.name + "%26session%3Dother"]) {
      assert.equal((await fetch(origin + "/p/" + segment, { redirect: "manual" })).headers.get("location"), "/");
    }
    await until(() => read(queueFile).attempts === 8, "Missing chat did not finish its automatic retries");
    const nothing = receipts.find(r => r.session === empty)!;
    const ordinary = await rows();
    assert.equal(ordinary.filter(row => row.name === failedId).length, 1);
    const written = ordinary.find(row => row.name === receipt.id)!;
    assert(written.previous?.dir.endsWith(receipt.capture));
    const failed = (await rows(failedId)).find(row => row.name === failedId)!;
    const failure = "gcontext could not find the session record.";
    assert.equal(failed.status, "failed");
    assert.equal(failed.agent?.label, "Claude Code");
    const unavailable = await post("preview", { input: failed.input, path: failed.path });
    assert.equal(unavailable.status, 200);
    assert.equal(await unavailable.json(), null);
    const failLink = origin + "/c/" + failedId.slice(0, 8);
    const failedRoute = (await fetch(failLink, { redirect: "manual" })).headers.get("location")!;
    assert.equal(failedRoute, "/#/instance?instance=" + h.p.name + "&session=" + failedId);
    const emptyLink = origin + "/c/" + nothing.id.slice(0, 8);
    const emptyRoute = (await fetch(emptyLink, { redirect: "manual" })).headers.get("location")!;
    assert.equal(emptyRoute, handbookPage + "?receipt=" + nothing.id);
    const startList = start("all-three");
    output("Session start", startList);
    assert.deepEqual(startList.split("\n"), [
      "Added to your handbook since your last session:",
      "1. Approval for drafts: added to product/decisions.md: “" + sentence + "” " + address,
      "2. Delivery receipts: nothing added (1 left out) " + emptyLink,
      "3. " + failed.title + ": not captured. " + failure + " " + failLink,
      "See each capture and why: /gcontext",
    ]);
    assert.match(failed.title!, /^Session of \d{1,2} [A-Z][a-z]{2}, \d{2}:\d{2}$/);
    assert(!startList.includes(missing) && !startList.includes(failedId));
    check("The three session start links open the right capture or session", true);
    const timer = performance.now();
    for (let i = 0; i < 30; i++) {
      const reply = await fetch(origin + "/workspace/alive");
      assert(reply.ok && (await reply.json()).data === env.GCONTEXT_DATA_DIR);
    }
    const elapsed = Math.round(performance.now() - timer);
    check("30 requests through the running door and viewer in " + elapsed + " ms (under 2000 ms)", elapsed < 2000);
    v.trackViewer();
    await v.stop(read(v.viewerFile).pid);
    const page = await fetch(address);
    assert(page.ok && (await page.text()).includes("/assets/"));
    const awake = await fetch(origin + "/workspace/alive");
    assert(awake.ok && (await awake.json()).data === env.GCONTEXT_DATA_DIR);
    v.trackViewer();
    check("The same link wakes a stopped viewer and loads its page, and a foreign Host gets 403", true);

    const log = run(["log", "--capture", receipt.capture]);
    output("gcontext log --capture", log);
    for (const value of [log, run("log")]) assert.doesNotMatch(value, /\b(jev|instance|piece|unit|trace|addition|shortlist|ledger|inbox|package)s?\b/i);
    assert(run("log").includes(failure));
    assert.match(log, /^Approval for drafts\n\d{1,2} [A-Z][a-z]{2}, \d{2}:\d{2}\nAdded\n\nproduct\/decisions\.md\n/);
    assert(log.includes(sentence) && log.includes("Saved because:"));
    const renderer = await createServer({ root: repo, configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
      server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: "automatic" }, cacheDir: join(scope.root, "vite") });
    try {
      const { parseRoute, routeHash } = await renderer.ssrLoadModule("/viewer/src/common.tsx");
      const { sessionScreen, isCurrentSession } = await renderer.ssrLoadModule("/viewer/src/inspection-workspace.tsx");
      const { SessionInspection } = await renderer.ssrLoadModule("/viewer/src/session-inspection.tsx");
      const { SessionChangePage } = await renderer.ssrLoadModule("/viewer/src/session-change.tsx");
      const { ChangeList } = await renderer.ssrLoadModule("/viewer/src/home.tsx");
      const { ProjectScreenView } = await renderer.ssrLoadModule("/viewer/src/screen/index.tsx");
      assert.equal(routeHash(parseRoute("#/captures/" + h.p.name)), "#/instance?instance=" + h.p.name);
      const failedPlace = parseRoute(failedRoute.slice(1));
      assert(isCurrentSession(failedPlace, failed));
      assert.equal(sessionScreen({ route: failedPlace, row: failed, instance: { name: h.p.name }, rows: [failed] }).type, SessionInspection);
      const changeRoute = parseRoute(location.slice(1));
      assert.deepEqual(changeRoute, { screen: "home", name: h.p.name, change: receipt.change });
      const history = renderToStaticMarkup(createElement(ChangeList, { view: handbook }));
      assert(history.includes('href="' + routeHash(changeRoute) + '"'));
      const old = handbook.changes.find(row => row.dir === legacy);
      assert.equal(old?.id, "accepted:older-session/capture-1");
      const oldRoute = routeHash({ screen: "capture", instance: traces, dir: legacy, piece: null, step: null });
      assert(history.includes('href="' + oldRoute.replaceAll("&", "&amp;") + '"'));
      assert(!(await post("home-change", { id: old!.id })).ok);
      const readChange = async (): Promise<HomeChangeDetail> => {
        const response = await post("home-change", { id: changeRoute.change });
        assert(response.ok, await response.clone().text());
        return response.json();
      };
      const detail = await readChange();
      const quote = receipt.items.find((item: { file: string }) => item.file === receipt.file);
      const html = renderToStaticMarkup(createElement(SessionChangePage, { view: detail, onUndo() {} }));
      assert(html.includes(receipt.title) && html.includes("+ " + sentence) && html.includes("<blockquote>" + quote.quote) && html.includes(quote.reason), html);
      assert(html.includes("Undo this change") && !html.includes("Problems from this session") && !detail.problemError);
      assert.equal(detail.captureDir, written.previous?.dir);
      assert(!(await post("home-change", { id: "../" + receipt.change })).ok);
      assert(!(await post("home-change", { id: receipt.change, instance: "unregistered" })).ok);
      const current = join(h.book, receipt.file), previous = readFileSync(current, "utf8");
      put(current, "The publication process changed later.\n");
      assert.deepEqual((await readChange()).files, detail.files);
      put(current, "A later decision must survive Undo.\n");
      const refused = await post("home-undo", { id: receipt.change, scope: "selected" });
      assert(!refused.ok && (await refused.text()).includes(receipt.file));
      assert.equal(readFileSync(current, "utf8"), "A later decision must survive Undo.\n");
      put(current, previous);
      check("The notice and Handbook history open the same saved edits, quote and Keep rule after a later edit", true);
      output("Finished session in the viewer", [detail.title, ...detail.files.map(file => file.path + "\n" + file.patch),
        "From the session: " + quote.quote, "Why this changed: " + quote.reason].join("\n\n"));

      // Make the optional companions available in this scratch installation.
      symlinkSync(join(repo, "health"), env.GCONTEXT_HEALTH_TOOL!);
      symlinkSync(join(repo, "show-context/bin/show-context.mjs"), join(scope.bin, "show-context"));
      const bookRules = "# Review\n\n- Approve each draft.\n- Check the delivery address.\n";
      put(join(project, "CLAUDE.md"), bookRules);
      const dir = join(env.CONTEXT_HEALTH_HOME!, detail.project!);
      put(join(dir, "settings.json"), JSON.stringify({ root: project }));
      for (const [id, line, rule, title, sharper] of [
        [added, 3, "Approve each draft.", "Draft published before approval", "Get written approval before publishing each draft."],
        [empty, 4, "Check the delivery address.", "Delivery address unchecked", "Verify the delivery address before shipping."],
      ] as const) {
        put(join(dir, "rule-check", id + ".json"), JSON.stringify({ sessionId: id, startedAt: receipt.time, at: receipt.time, key: "proof", ok: true, rules: [
          { file: "CLAUDE.md", line, rule, title, verdict: "broken", times: 1, evidence: [{ step: "S1", quote: title }], why: title, sharper, text: "- " + rule },
        ] }));
      }
      const linked = await readChange();
      assert.equal(linked.problems.length, 1, JSON.stringify(linked));
      const problem = linked.problems[0]!;
      const review = renderToStaticMarkup(createElement(SessionChangePage, { view: linked }));
      const link = review.match(/href="([^"]+)"[^>]*>[^<]*Review fix/)?.[1];
      assert(link, review);
      const place = parseRoute(link.replaceAll("&amp;", "&"));
      assert.deepEqual(place, { screen: "project", key: detail.project, tab: "problems", open: problem.id, fix: problem.id });
      const screen = await (await post("screen", { project: detail.project! })).json();
      const draw = (route: unknown) => renderToStaticMarkup(createElement(ProjectScreenView, { project: detail.project, initial: screen, route }));
      assert(draw({ screen: "project", key: detail.project }).includes('href="' + routeHash(changeRoute) + '"'));
      assert(draw(place).includes("Where it happened") && draw(place).includes("Close"));
      const viewSession = async (id: string) => (await post("session-view", { project: detail.project!, session: id })).json();
      const session = await viewSession(added), unchanged = await viewSession(empty);
      assert.equal(session.handbookResults?.[0]?.change, receipt.change, JSON.stringify(session));
      assert.equal(session.related.problems[0].id, problem.id);
      assert.equal(unchanged.handbookResults?.[0]?.receipt, nothing.id);
      const noEditRoute = parseRoute(emptyRoute.slice(1));
      assert.equal(routeHash(noEditRoute), emptyRoute.slice(1));
      const noEdit = await (await post("home-change", { receipt: noEditRoute.receipt })).json();
      const quietPage = renderToStaticMarkup(createElement(SessionChangePage, { view: noEdit, onUndo() {} }));
      assert(quietPage.includes("Nothing added to the handbook") && quietPage.includes(nothing.left[0]) && !quietPage.includes("Undo this change"));
      assert(unchanged.related.problems.length === 1 && noEdit.problems[0].id === unchanged.related.problems[0].id && noEdit.problems[0].id !== problem.id);
      check("A session with no handbook edit opens its saved reason and its own problem from the next session notice", true);
      check("The project overview and session link to the change, and each session shows only its own checked problem", true);
      const fix = screen.problems.list.find((row: { id: string }) => row.id === problem.id).fix;
      const apply = await post("screen-problem-apply", { project: detail.project!, id: place.fix, new: fix.new });
      assert(apply.ok, await apply.text());
      assert(readFileSync(join(project, fix.file), "utf8").includes(fix.new));
      assert.equal((await readChange()).problems[0]?.reviewFix, false);
      const undo = await post("screen-problem-undo", { project: detail.project!, id: place.fix });
      assert(undo.ok, await undo.text());
      assert.equal(readFileSync(join(project, fix.file), "utf8"), bookRules);
      check("The session link opens its evidence and fix, Apply changes the intended line and Undo restores it", true);
      output("Problem reviewed from the session", [problem.title, link, fix.file, "-" + fix.now, "+" + fix.new,
        "Apply wrote the reviewed line. Undo restored the original wording."].join("\n"));
      const reverted = await post("home-undo", { id: receipt.change, scope: "selected" });
      assert(reverted.ok, await reverted.clone().text());
      assert(!existsSync(current));
      assert((await post("home-undo", { id: receipt.change, scope: "selected" })).ok);
      const archived = await readChange();
      const undonePage = renderToStaticMarkup(createElement(SessionChangePage, { view: archived, onUndo() {} }));
      assert(archived.undone && undonePage.includes("Undone") && !undonePage.includes("Undo this change"));
      assert.deepEqual(archived.files, detail.files);
      check("Undo on the change page protects a later edit and keeps the original comparison readable after Undo", true);
      renameSync(env.GCONTEXT_HEALTH_TOOL!, join(scope.root, "checked-companion"));
    } finally { await renderer.close(); }
    chat(missing, "Reddit flair checks", "Reddit posts require a flair.", read(queueFile).start);
    put(join(env.HOME!, "claude-mode"), "drop");
    await v.stop(worker);
    held.push(await occupy(first));
    worker = v.start(["local-worker"]);
    await doorAt(worker, first + 1);
    await until(() => read(queueFile).done, "The helper did not retry the missing chat after restart", 30000);
    const recovered = read(join(h.dir, "results", failedId + ".json"));
    assert.equal(recovered.title, "Reddit flair checks");
    check("Restart retries the failed session after its chat becomes available", true);
    put(join(env.HOME!, "claude-mode"), "");
    assert(start("after-retry").includes(base(first + 1) + "/c/" + failedId.slice(0, 8)));
    check("The next free port appears in the start list", true);
    await v.stop(worker);
    await closeServer(held.pop()!);
    worker = v.start(["local-worker"]);
    await doorAt(worker, first + 1);
    check("The saved port stays in use when the first port becomes free", true);
    await v.stop(worker);
    held.push(await occupy(first));
    for (let i = 1; i < 10; i++) held.push(await occupy(first + i));
    worker = v.start(["local-worker"]);
    const extra = "after-ports-fill";
    start(extra);
    chat(extra, "Campaign tracking", "The second campaign records its publishing date.");
    event("SessionEnd", extra);
    await until(() => readdirSync(join(h.dir, "results")).some(f => read(join(h.dir, "results", f)).session === extra), "The worker stopped capturing without a door");
    const codex = JSON.parse(event("SessionStart", "codex-news", "codex"));
    assert(codex.hookSpecificOutput.additionalContext.includes("See each capture and why: $gcontext"));
    event("SessionEnd", "codex-news", "codex");
    const noLink = start("without-door");
    assert(noLink.includes("Campaign tracking") && !noLink.includes("http://"));
    const fallback = run("captures").match(/Your project in gcontext: (\S+)/)![1]!;
    assert(fallback.endsWith(handbookPage) && (await fetch(fallback)).ok);
    check("All ten ports taken leaves working captures and a reachable fallback page", true);
  } finally {
    try { await v.finish(); check("All worker and viewer PIDs stopped: " + [...v.pids].join(", "), true); }
    finally { await Promise.all(held.map(closeServer)); }
  }
});
