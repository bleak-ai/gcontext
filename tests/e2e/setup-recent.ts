import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { get as httpGet } from "node:http";
import type { Server } from "node:net";
import { createServer } from "vite";
import { dailyProject, proof, repo } from "./setup-fixture.js";
import { ViewFixture, closeServer, freeRange, occupy, read, until } from "./view-fixture.js";
import type { RecordItem } from "../../viewer/server/contract.js";

await proof("view", async scope => {
  // This proof runs with no context analysis on the machine. A project of a local viewer still opens on its Dashboard,
  // which then says that the tool is missing and gives the sentence that installs it. The pages of the Dashboard have
  // their own proof (e2e:dashboard).
  scope.env.GCONTEXT_HEALTH_TOOL = "/no-context-health-here";
  const v = new ViewFixture(scope), { env, run, put, project, check, output } = scope;
  const first = await freeRange(), base = (port: number) => "http://127.0.0.1:" + port;
  env.GCONTEXT_DOOR_PORT = String(first);
  env.GCONTEXT_RETRY_MS = "30";
  const held: Server[] = [];
  try {
    const h = dailyProject(scope);
    const event = (kind: string, session: string, host = "claude") => run(["local-event", host, kind], {
      input: JSON.stringify({ cwd: project, session_id: session, hook_event_name: kind }),
    });
    const start = (session: string) => JSON.parse(event("SessionStart", session)).systemMessage as string;
    const added = "draft-review", empty = "delivery", missing = "missing-chat-for-proof";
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
    const target = new URLSearchParams(location.split("?")[1]);
    assert(location.startsWith("/#/capture?") && target.get("instance") === h.p.name && target.get("dir")!.endsWith(receipt.capture));
    assert.equal((await fetch(address, { redirect: "manual" })).status, 302);
    const foreign = await new Promise<number | undefined>((resolve, reject) => {
      httpGet(origin + "/door", { headers: { Host: "evil.example" } }, res => { res.resume(); resolve(res.statusCode); }).on("error", reject);
    });
    assert.equal(foreign, 403);
    const captures = run("captures");
    output("gcontext captures", captures);
    assert(captures.includes("Your project in gcontext: " + origin + "/p/" + h.p.name));
    assert.equal((await fetch(origin + "/p/" + h.p.name, { redirect: "manual" })).headers.get("location"), "/#/home/" + h.p.name + "/dashboard");
    assert.equal((await fetch(origin + "/c/00000000", { redirect: "manual" })).headers.get("location"), "/");
    for (const segment of ["unregistered", "%ZZ", h.p.name + "%26session%3Dother"]) {
      assert.equal((await fetch(origin + "/p/" + segment, { redirect: "manual" })).headers.get("location"), "/");
    }
    await until(() => read(queueFile).attempts === 8, "Missing chat did not finish its automatic retries");
    const nothing = receipts.find(r => r.session === empty)!;
    const ordinary = await rows();
    assert.equal(ordinary.filter(row => row.name === failedId).length, 1);
    const written = ordinary.find(row => row.name === receipt.id)!;
    assert.equal(written.previous?.dir, target.get("dir"));
    const failed = (await rows(failedId)).find(row => row.name === failedId)!;
    const failure = "gcontext could not find the saved chat of this session.";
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
    assert.equal(new URLSearchParams(emptyRoute.split("?")[1]).get("dir"), ordinary.find(row => row.name === nothing.id)?.previous?.dir);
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
      const { SessionInspection, CaptureInspectionView } = await renderer.ssrLoadModule("/viewer/src/session-inspection.tsx");
      assert.equal(routeHash(parseRoute("#/captures/" + h.p.name)), "#/instance?instance=" + h.p.name);
      for (const [row, link, component] of [[written, location, CaptureInspectionView], [failed, failedRoute, SessionInspection]] as const) {
        const route = parseRoute(link.slice(1));
        assert(isCurrentSession(route, row));
        const detail = sessionScreen({ route, row, instance: { name: h.p.name }, rows: [row] });
        assert.equal(detail.type, component);
        assert.equal(detail.props.row.name, row.name);
      }
      check("The shortcuts and old address lead to Sessions. Written and missing-chat links select the existing detail screens.", true);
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
    assert(fallback.endsWith("/#/home/" + h.p.name + "/dashboard") && (await fetch(fallback)).ok);
    check("All ten ports taken leaves working captures and a reachable fallback page", true);
  } finally {
    try { await v.finish(); check("All worker and viewer PIDs stopped: " + [...v.pids].join(", "), true); }
    finally { await Promise.all(held.map(closeServer)); }
  }
});
