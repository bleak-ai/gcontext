// A changed chat can be missing, shown twice, given the wrong title or sorted by its start.
// The end can lose the last message, include work from before setup or spend calls on a command.
// A live page can miss a change. A closed page can leave a sync timer, helper or viewer running.
// Ends before discovery or after a cutoff change can be lost. Changing folders can hide a chat.
// A slow scan can block a hook or overwrite its end. A missed start can hide a resumed period.
// A command with work to do can skip capture, and repeated rollout checks can reread other projects.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, existsSync, readdirSync, readFileSync, statSync, utimesSync } from "node:fs";
import { get, type ClientRequest } from "node:http";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { pendingRow, type RecordItem, type Workspace } from "../../viewer/server/contract.js";
import { sha } from "../../src/local/registry.js";
import { dailyProject, proof, repo } from "./setup-fixture.js";
import { ViewFixture, freeRange, read, until } from "./view-fixture.js";

await proof("sessions", async scope => {
  const { project, env, put, run, check, output } = scope;
  const view = new ViewFixture(scope);
  const ui = await createServer({ root: repo, configFile: false, cacheDir: join(scope.root, "vite"),
    optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, ws: false }, esbuild: { jsx: "automatic" } });
  let stream: ClientRequest | undefined;
  try {
    const { SessionList, sessionTitle, sessionStatus } = await ui.ssrLoadModule("/viewer/src/inspection-workspace.tsx");
    const port = await freeRange(), origin = "http://127.0.0.1:" + port;
    env.GCONTEXT_DOOR_PORT = String(port);
    env.GCONTEXT_RETRY_MS = "8";
    const scratch = (name: string) => join(env.HOME!, name);
    const calls = () => existsSync(scratch("calls")) ? readFileSync(scratch("calls"), "utf8").trim().split("\n").length : 0;
    const event = (kind: "SessionStart" | "SessionEnd", id: string, host = "claude", hint?: string) =>
      run(["local-event", host, kind], { input: JSON.stringify({ cwd: project, session_id: id, hook_event_name: kind, transcript_path: hint }) });
    const claudeFile = (id: string) => join(env.CLAUDE_CONFIG_DIR!, "projects", project.replace(/[^a-zA-Z0-9]/g, "-"), id + ".jsonl");
    function message(id: string, content: string, at = new Date().toISOString(), cwd = project) {
      const path = claudeFile(id);
      if (!existsSync(path)) put(path, "");
      appendFileSync(path, JSON.stringify({ type: "user", uuid: randomUUID(), sessionId: id,
        cwd, timestamp: at, message: { role: "user", content } }) + "\n");
    }
    const old = randomUUID(), unchanged = randomUUID(), fresh = randomUUID(), codex = randomUUID();
    const captured = randomUUID(), command = randomUUID(), missing = randomUUID();
    const earlyEnd = randomUUID(), stale = randomUUID(), large = randomUUID();
    const cleared = randomUUID(), pasted = randomUUID(), skill = randomUUID();
    const before = new Date(Date.now() - 3 * 86400000);
    before.setHours((before.getHours() + 12) % 24);
    const privateText = "The old budget was twelve buttons.";
    message(old, privateText, before.toISOString());
    message(unchanged, "Untouched old chat", before.toISOString());
    message(earlyEnd, privateText, before.toISOString());
    for (const id of [old, unchanged, earlyEnd]) utimesSync(claudeFile(id), before, before);

    const h = dailyProject(scope), setup: string = h.p.session;
    assert(setup && Date.parse(h.p.since) > before.getTime());
    const setupProcess = spawn(process.execPath, ["-e", "setInterval(() => {}, 1e9)"], { env, cwd: project, stdio: "ignore" });
    const setupPid = setupProcess.pid!;
    view.pids.add(setupPid);
    const processFile = join(env.CLAUDE_CONFIG_DIR!, "sessions", setupPid + ".json");
    put(processFile, JSON.stringify({ pid: setupPid, sessionId: setup, cwd: project }));
    const oldText = "The new schedule needs a review.";
    const setupText = "Finish the handbook setup.";
    const freshText = "Prepare the release notes";
    const newDecision = "The second campaign requires a delivery receipt.";
    const firstDecision = "Product decisions need an owner.";
    const receipt = h.end("claude", captured, firstDecision);
    assert.equal(receipt.file, "product/decisions.md");
    const startFolder = join(h.dir, "starts");
    const startFile = (id: string) => readdirSync(startFolder).map(f => join(startFolder, f)).find(f => read(f).session === id);
    event("SessionStart", stale);
    const staleFile = startFile(stale)!;
    const staleStart = read(staleFile);
    put(staleFile, JSON.stringify({ ...staleStart, start: before.toISOString() }));
    put(scratch("claude-mode"), "drop");
    assert(!startFile(earlyEnd));
    for (const [id, sentence] of [[earlyEnd, "The review date is Thursday."], [stale, "Delivery takes two days."]] as const) {
      message(id, sentence);
      put(scratch("sentence"), sentence);
      event("SessionEnd", id, "claude", claudeFile(id));
      event("SessionEnd", id, "claude", claudeFile(id));
      run("local-worker --once");
      const saved = read(startFile(id)!);
      assert.equal(saved.start, h.p.since);
      assert(saved.ended && Number.isFinite(Date.parse(saved.endedAt)));
      if (id === stale) assert.equal(saved.id, staleStart.id);
      else assert.equal(saved.found, true);
      const end = read(join(h.dir, "queue", saved.id + ".json"));
      assert(end.done && end.time === saved.endedAt);
      const receiptPath = join(h.dir, "results", saved.id + ".json");
      const result = read(receiptPath);
      assert.equal(result.session, id);
      if (id === earlyEnd) {
        // An identical-text update keeps its source even though acceptance writes no file.
        assert(!result.change);
        put(receiptPath, JSON.stringify({ ...result, file: receipt.file, sentence,
          items: [{ file: receipt.file, sentence, quote: sentence, reason: "Keep the review date." }] }));
      }
      assert.deepEqual(read(join(h.dir, "inputs", saved.id + ".json")).parts.map((p: { text: string }) => p.text), [sentence]);
    }
    message(old, oldText);
    const beforeSetup = "Review the setup";
    message(setup, beforeSetup, before.toISOString());
    message(setup, "Check the project guide.");
    message(setup, setupText, new Date().toISOString(), scope.root);
    event("SessionStart", fresh);
    message(fresh, freshText);
    event("SessionStart", codex, "codex");
    const rollout = join(env.CODEX_HOME!, "sessions/2026/rollout-example.jsonl");
    const codexTurn = (text: string) => JSON.stringify({ type: "response_item", timestamp: new Date().toISOString(),
      payload: { type: "message", role: "user", content: [{ type: "input_text", text }] } }) + "\n";
    put(rollout, JSON.stringify({ type: "session_meta", payload: { source: "cli", cwd: join(project, "handbook"), id: codex } }) + "\n" +
      codexTurn("# AGENTS.md instructions for " + project + "\n\n<INSTRUCTIONS>\nRules.\n</INSTRUCTIONS>") + codexTurn("Check the release date"));
    const foreign = join(dirname(rollout), "rollout-other-project.jsonl");
    put(foreign, JSON.stringify({ type: "session_meta", payload: { source: "cli", cwd: scope.root, id: randomUUID() } }) + "\n" + codexTurn("A different project"));
    put(scratch("observed-chats.json"), JSON.stringify({ large: claudeFile(large), rollouts: [rollout, foreign] }));
    env.NODE_OPTIONS = "--require " + JSON.stringify(join(repo, "tests/e2e/fixture/session-reads.cjs"));
    message(command, "<command-message>gcontext</command-message>\n<command-name>/gcontext</command-name>");
    message(cleared, "<command-name>/clear</command-name>\n<command-message>clear</command-message>\n<command-args></command-args>");
    message(cleared, "We are doing this, here is the plan.");
    message(pasted, '\n\n<pasted_content id="1f9f">\nSet up gcontext in this repo.\n</pasted_content>');
    message(skill, "<command-message>clean-mac</command-message>\n<command-name>/clean-mac</command-name>");

    const exec = randomUUID(), guardian = exec.slice(0, 8) + randomUUID().slice(8), stuck = randomUUID();
    const rolloutSecond = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
    function backgroundFile(id: string, meta: object) {
      const file = join(dirname(rollout), "rollout-" + rolloutSecond + "-" + id + ".jsonl");
      put(file, JSON.stringify({ type: "session_meta", payload: { id, cwd: project, ...meta } }) + "\n" +
        codexTurn("# Work order: prepare the release notes."));
      return file;
    }
    const execMeta = { source: "exec", originator: "codex_exec" };
    const execFile = backgroundFile(exec, { ...execMeta, session_id: exec });
    const guardianFile = backgroundFile(guardian, { source: { subagent: { other: "guardian" } }, session_id: exec, parent_thread_id: exec });
    const queueFiles = (session: string) => readdirSync(join(h.dir, "queue"))
      .filter(name => read(join(h.dir, "queue", name)).session === session);
    for (const [id, file] of [[exec, execFile], [exec, guardianFile], [guardian, guardianFile]] as const) {
      for (const kind of ["SessionStart", "SessionEnd"] as const) event(kind, id, "codex", file);
      assert(!startFile(id));
      assert.deepEqual(queueFiles(id), []);
      assert(!existsSync(join(h.dir, "news", sha("codex:" + id) + ".json")));
    }
    const stuckKey = randomUUID();
    const stuckStart = join(startFolder, sha("codex\0" + stuck) + ".json");
    const stuckQueue = join(h.dir, "queue", stuckKey + ".json");
    put(stuckStart, JSON.stringify({ id: stuckKey, session: stuck, start: h.p.since, ended: true }));
    put(stuckQueue, JSON.stringify({ id: stuckKey, session: stuck, start: h.p.since, time: h.p.since, host: "codex",
      hint: backgroundFile(stuck, execMeta), code: "no-record", error: "Waiting for the chat.", attempts: 8, retry: Date.now() + 86400000 }));
    const beforeDrain = calls();

    const worker = view.start(["local-worker"]);
    await until(() => existsSync(view.doorFile) && read(view.doorFile).pid === worker && read(view.doorFile).port === port, "The sandbox door did not start");
    await until(() => read(stuckQueue).done, "The helper left a background run in the queue");
    async function post<T>(action: string, body: Record<string, string> = {}): Promise<T> {
      const res = await fetch(origin + "/workspace/" + action, { method: "POST",
        headers: { Origin: origin, "Content-Type": "application/json" },
        body: JSON.stringify({ instance: h.p.name, ...body }), signal: AbortSignal.timeout(30000) });
      assert(res.ok, action + " " + res.status + " " + (!res.ok ? await res.text() : ""));
      return res.json();
    }
    const keys = new Map<string, string>();
    const expected = new Map([[old, "Not ended yet"], [setup, "Not ended yet"], [fresh, "Not ended yet"], [codex, "Not ended yet"],
      [captured, "Added to product/decisions.md"], [command, "Not ended yet"], [earlyEnd, "Nothing added"], [stale, "Nothing added"],
      [cleared, "Not ended yet"], [pasted, "Not ended yet"], [skill, "Not ended yet"]]);
    async function printRows(stage: string, list: RecordItem[]) {
      const todo = list.filter(pendingRow).length;
      assert.equal(todo, list.filter(row => sessionStatus(row) === "Not captured").length);
      const catalog = await post<Workspace>("catalog");
      assert.equal(catalog.instances.find(item => item.name === h.p.name)?.todo, todo);
      assert.equal(todo, expected.get(missing) === "Not captured" ? 1 : 0);
      const html = renderToStaticMarkup(createElement(SessionList, {
        rows: list, total: list.length, todo, filter: "all", query: "", maps: [], route: { screen: "instance", instance: h.p.name },
      }));
      const buttons = [...html.matchAll(/<section><h2>([^<]+)<\/h2>([\s\S]*?)<\/section>/g)].flatMap(group =>
        [...group[2]!.matchAll(/<button[^>]+class="session-item"[^>]*>([\s\S]*?)<\/button>/g)].map(button => ({ day: group[1], body: button[1]! })));
      assert.equal(buttons.length, list.length);
      const ids = [...expected.keys(), ...list.map(row => row.name)];
      assert(buttons.every(button => ids.every(id => !button.body.includes(id))), "The sidebar printed a session ID");
      const lines = list.map(row => {
        const title: string = sessionTitle(row), word: string = sessionStatus(row);
        assert(title.trim() && !title.includes("<") && !title.startsWith("# AGENTS.md"), "Unexpected title: " + title);
        const when = new Date(row.time);
        const day = when.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });
        const time = when.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        const index = buttons.findIndex(button => button.day === day && button.body.includes("<time>" + time + "<") &&
          button.body.includes(">" + title + "<") && button.body.includes(">" + word + "<"));
        assert(index >= 0, "Missing row for " + title + " at " + time + " on " + day);
        buttons.splice(index, 1);
        return [title, word, row.parts === 1 ? "1 part" : (row.parts ?? 0) + " parts"].join(" | ");
      });
      output(stage, [...lines, "To do: " + todo].join("\n"));
    }
    async function rows(stage: string) {
      const list = await post<RecordItem[]>("records");
      const starts = readdirSync(join(h.dir, "starts")).map(f => read(join(h.dir, "starts", f)));
      assert(!starts.some(s => s.session === unchanged), "The unchanged old chat got a start record");
      const byChat = new Map<string, RecordItem>();
      for (const row of list) {
        const chat = starts.find(s => s.id === row.name)?.session;
        assert(expected.has(chat), "Unexpected row " + JSON.stringify(row));
        assert(!byChat.has(chat), "Duplicate row for " + chat);
        byChat.set(chat, row);
        if (!keys.has(chat)) keys.set(chat, row.name);
        assert.equal(row.name, keys.get(chat), "The row identity changed");
      }
      await printRows(stage, list);
      assert.equal(list.length, expected.size);
      for (const [chat, word] of expected) {
        const row = byChat.get(chat);
        assert(row && sessionStatus(row) === word, stage + ": expected " + word + " for " + chat);
        if (word === "Not ended yet") assert((row.parts ?? 0) > 0);
      }
      return byChat;
    }
    let list = await rows("First read");
    const recovered = read(stuckQueue);
    assert(recovered.done && recovered.background && !recovered.code && !recovered.error && read(stuckStart).background);
    assert(!existsSync(join(h.dir, "results", stuckKey + ".json")));
    assert.equal(calls(), beforeDrain);
    check("The exec run and its guardian made no row, queue entry or claim. The helper cleared the old failed run without a call.", true);
    const initial = list.get(fresh)!;
    assert.equal(list.get(command)!.title, "/gcontext");
    assert.equal(list.get(cleared)!.title, "We are doing this, here is the plan.");
    assert.equal(list.get(pasted)!.title, "Set up gcontext in this repo.");
    assert.equal(list.get(skill)!.title, "/clean-mac");
    assert.equal(list.get(codex)!.title, "Check the release date");
    assert.equal(list.get(old)!.started, before.toISOString());
    assert(Date.parse(list.get(old)!.time) >= Date.parse(h.p.since));
    const preview = (row: RecordItem) => post<{ source: { paragraphs: { text: string }[] } } | null>("preview", { input: row.input, path: row.path });
    assert((await preview(initial))?.source.paragraphs.some(part => part.text === freshText));
    assert.equal(list.get(setup)!.parts, 3);
    assert((await preview(list.get(setup)!))?.source.paragraphs.some(part => part.text === setupText));
    check("The first read showed results for both early ends. Each used the setup cutoff and kept one identity.", true);
    const link = await fetch(origin + "/c/" + initial.name.slice(0, 8), { redirect: "manual" });
    assert.equal(link.status, 302);
    assert.equal(link.headers.get("location"), "/#/instance?instance=" + h.p.name + "&session=" + initial.name);
    check("The first read found each chat in scope once. The open link returned 302 to its session page.", true);

    // Let the real 30 second write limit expire before measuring how fast a live page sees an edit.
    await sleep(30500);
    let frames = 0, changedAt = 0, buffer = "", streamError: Error | undefined;
    stream = get(origin + "/workspace/events?instance=" + encodeURIComponent(h.p.name), res => {
      if (res.statusCode !== 200) { streamError = Error("Stream returned " + res.statusCode); res.resume(); return; }
      res.setEncoding("utf8");
      res.on("data", chunk => {
        buffer += chunk;
        for (let end; (end = buffer.indexOf("\n\n")) >= 0;) {
          const frame = buffer.slice(0, end);
          buffer = buffer.slice(end + 2);
          if (!frame.startsWith("data:")) continue;
          frames++;
          if (!changedAt && read(initial.path).parts.length > initial.parts!) changedAt = Date.now();
        }
      });
      res.on("error", err => { streamError = err; });
    });
    stream.on("error", err => { streamError = err; });
    await until(() => { if (streamError) throw streamError; return frames > 0; }, "No first stream event");
    const appendAt = Date.now();
    message(fresh, newDecision);
    await until(() => { if (streamError) throw streamError; return changedAt; }, "No event with the new part in 20 seconds", 20000);
    assert(changedAt - appendAt <= 20000);
    list = await rows("New message");
    assert((list.get(fresh)!.parts ?? 0) > initial.parts!);
    assert.equal([...list.keys()][0], fresh);
    check("The live event arrived in " + (changedAt - appendAt) + " ms. The edited session moved to the top.", true);

    put(scratch("sentence"), newDecision);
    put(scratch("claude-mode"), "wait-for-setup");
    const finalMessage = "Keep the receipt with the release notes.";
    message(fresh, finalMessage);
    event("SessionEnd", fresh);
    expected.set(fresh, "Capturing");
    await until(() => existsSync(scratch("capture-waiting")), "The fake agent did not receive the session");
    list = await rows("Fake agent held");
    assert((await preview(list.get(fresh)!))?.source.paragraphs.some(part => part.text === finalMessage));
    put(scratch("setup-finished"), "");
    const result = (chat: string) => join(h.dir, "results", keys.get(chat) + ".json");
    async function finished(chat: string, timeout = 25000) {
      await until(() => existsSync(result(chat)), "No result for " + chat, timeout);
      return read(result(chat));
    }
    const added = await finished(fresh);
    assert.equal(added.file, "product/decisions-second.md");
    expected.set(fresh, "Added to " + added.file);
    list = await rows("New session captured");
    assert.equal(list.get(fresh)!.path, initial.path);
    const packages = readdirSync(dirname(initial.path)).filter(f => f.endsWith(".json") && read(join(dirname(initial.path), f)).session === initial.name);
    assert.deepEqual(packages, [initial.name + ".json"]);
    assert.equal(read(initial.path).ended, true);
    check("The final message reached Source and the final package replaced the open one.", true);

    put(scratch("claude-mode"), "drop");
    put(scratch("record-prompts"), "");
    put(scratch("sentence"), oldText);
    event("SessionEnd", old);
    await finished(old);
    expected.set(old, "Nothing added");
    await rows("Old session captured");

    put(scratch("sentence"), setupText);
    put(scratch("claude-mode"), "wait-and-drop");
    const stoppedAt = Date.now(), deadline = stoppedAt + 10000;
    await view.stop(setupPid);
    assert(existsSync(processFile));
    await until(() => existsSync(scratch("setup-capture-waiting")), "The setup process exited but capture did not start", deadline - Date.now());
    expected.set(setup, "Capturing");
    await rows("Setup process exited");
    put(scratch("release-setup-capture"), "");
    const setupResult = await finished(setup, deadline - Date.now());
    expected.set(setup, "Nothing added");
    list = await rows("Setup session captured");
    const elapsed = Date.now() - stoppedAt;
    assert(elapsed <= 10000);
    check("The setup row showed Capturing and its result within " + elapsed + " ms of stopping its process.", true);
    put(scratch("claude-mode"), "drop");
    const setupKey = keys.get(setup)!;
    const inbox = dirname(list.get(setup)!.path);
    const setupPackages = () => readdirSync(inbox).filter(f => f.endsWith(".json") && read(join(inbox, f)).session === setupKey);
    const checkSetup = () => {
      assert.deepEqual(queueFiles(setup), [setupKey + ".json"]);
      assert.deepEqual(setupPackages(), [setupKey + ".json"]);
      assert.deepEqual(read(result(setup)), setupResult);
    };
    checkSetup();
    const afterExit = calls();
    event("SessionEnd", setup);
    await rows("Setup end signal after exit");
    checkSetup();
    assert.equal(calls(), afterExit);
    const sent: string[] = readFileSync(scratch("prompts.jsonl"), "utf8").trim().split("\n").map(s => JSON.parse(s));
    assert(sent.some(prompt => prompt.includes(oldText)) && sent.some(prompt => prompt.includes(setupText)));
    assert(sent.every(prompt => !prompt.includes(privateText) && !prompt.includes(beforeSetup)));
    check("The fake agent received work from after setup for both sessions.", true);
    check("The third message came from outside the project. It appeared in the open chat and reached the fake agent at its end.", true);

    const paid = calls();
    event("SessionEnd", command);
    await finished(command);
    expected.set(command, "Nothing added");
    list = await rows("Command finished");
    assert.equal(list.get(command)!.title, "/gcontext");
    assert.equal(calls(), paid);
    check("The command added nothing and made zero agent calls.", true);

    assert(!startFile(missing));
    event("SessionEnd", missing);
    expected.set(missing, "Capturing");
    list = await rows("Missing chat retrying");
    assert.equal(await preview(list.get(missing)!), null);
    await until(() => read(join(h.dir, "queue", keys.get(missing) + ".json")).attempts === 8, "The missing chat did not reach eight tries", 20000);
    expected.set(missing, "Not captured");
    list = await rows("Missing chat after eight tries");
    assert.match(list.get(missing)!.title!, /^Session of \d{1,2} [A-Z][a-z]{2}, \d{2}:\d{2}$/);

    run(["undo", "--change", receipt.change]);
    expected.set(captured, "Undone");
    await rows("Earlier change undone");
    check("Every stage kept one row for each session with the same identity.", true);

    const closed = new Promise<void>(resolve => stream!.once("close", resolve));
    stream.destroy();
    await closed;
    const codexFile = list.get(codex)!.path, stamp = statSync(codexFile).mtimeMs;
    appendFileSync(rollout, codexTurn("A new message while the page is closed."));
    await sleep(20100);
    assert.equal(statSync(codexFile).mtimeMs, stamp);
    check("The changed rollout stayed unread for 20 seconds with no stream open.", true);

    put(scratch("sentence"), "A new message while the page is closed.");
    put(scratch("codex-mode"), "drop");
    event("SessionEnd", codex, "codex", rollout);
    const codexResult = await finished(codex);
    assert.equal(codexResult.session, codex);
    assert(readFileSync(scratch("prompts.jsonl"), "utf8").split("\n").some(line => line.includes("A new message while the page is closed.")));
    expected.set(codex, "Nothing added");
    await rows("Interactive Codex captured");

    const task = randomUUID(), taskText = "/gtask continue the import";
    for (const [id, content, sample] of [
      [task, taskText, taskText],
      [randomUUID(), "<command-name>/model</command-name><command-args>check this setting</command-args>", "check this setting"],
      [randomUUID(), "/code-review", "/code-review"],
    ] as const) {
      const count = calls();
      message(id, content);
      put(scratch("sentence"), sample);
      event("SessionEnd", id);
      const saved = read(startFile(id)!);
      await until(() => existsSync(join(h.dir, "results", saved.id + ".json")), "No result for " + sample);
      const newCalls = calls() - count;
      assert(newCalls > 0);
      const prompts = readFileSync(scratch("prompts.jsonl"), "utf8").trim().split("\n").slice(-newCalls);
      assert(prompts.some(prompt => JSON.parse(prompt).includes(sample)));
    }
    check("The fake agent received /gtask continue the import, /code-review and a settings command with words after its name.", true);

    const earlyId = keys.get(earlyEnd)!;
    const ended = read(startFile(earlyEnd)!);
    assert(Date.now() > Date.parse(ended.endedAt) + 10000);
    message(earlyEnd, "The review date moved to Friday.");
    let reviewed = await post<RecordItem[]>("records");
    const reopened = read(startFile(earlyEnd)!);
    assert(reopened.found && !reopened.ended && reopened.id !== earlyId);
    assert.equal(sessionStatus(reviewed.find(row => row.name === earlyId)), "Nothing added");
    assert.equal(sessionStatus(reviewed.find(row => row.name === reopened.id)), "Not ended yet");
    const resumed = await preview(reviewed.find(row => row.name === reopened.id)!);
    assert(resumed?.source.paragraphs.some(part => part.text === "The review date moved to Friday."));
    assert.equal(reviewed.filter(row => row.name === earlyId || row.name === reopened.id).length, 2);
    await printRows("Resumed without a start signal", reviewed);
    check("A later append created a second period. The first result and the new open text both have a row.", true);

    const broken = randomUUID();
    put(claudeFile(broken), "{");
    reviewed = await post<RecordItem[]>("records");
    const placeholder = read(startFile(broken)!);
    const pending = reviewed.find(row => row.name === placeholder.id)!;
    assert.equal(sessionStatus(pending), "Not ended yet");
    assert.equal(await preview(pending), null);
    put(claudeFile(broken), JSON.stringify({ type: "file-history-snapshot", cwd: project, sessionId: broken }) + "\n");
    await post("records");
    message(broken, "Finish the partial message.");
    reviewed = await post<RecordItem[]>("records");
    assert.equal(reviewed.find(row => row.name === placeholder.id)?.parts, 1);
    check("The same open row survived a partial line and an empty chat, then showed the first message on the next read.", true);

    message(large, "/help");
    appendFileSync(claudeFile(large), JSON.stringify({ type: "file-history-snapshot", padding: "x".repeat(30 * 1024 * 1024) }) + "\n");
    const [afterScan] = await Promise.all([post<RecordItem[]>("records"), (async () => {
      try {
        await until(() => existsSync(scratch("reading-chat")), "The viewer did not read the 30 MB fixture");
        assert(startFile(large), "The scan did not register the new period before reading its chat");
        const at = performance.now();
        event("SessionStart", large);
        const elapsed = Math.round(performance.now() - at);
        check("A start signal answered in " + elapsed + " ms during the 30 MB chat read (limit 2000 ms).", elapsed < 2000);
        event("SessionEnd", large, "claude", claudeFile(large));
      } finally { put(scratch("finish-read"), ""); }
    })()]);
    const largeStart = read(startFile(large)!);
    const concurrent = afterScan.find(row => row.name === largeStart.id)!;
    assert(largeStart.ended && read(concurrent.path).ended);
    check("The end accepted during the read kept its final package when the scan finished.", true);
    const opened = readFileSync(scratch("headers-read"), "utf8").trim().split("\n");
    assert.deepEqual(opened.sort(), [rollout, foreign].sort());
    check("Repeated scans opened each rollout header once, including the rollout of another project.", true);
  } finally {
    put(join(env.HOME!, "release-setup-capture"), "");
    put(join(env.HOME!, "finish-read"), "");
    put(join(env.HOME!, "setup-finished"), "");
    stream?.destroy();
    try { await view.finish(); } finally { await ui.close(); }
    check("All helper and viewer processes stopped (" + [...view.pids].join(", ") + ").", true);
  }
});
