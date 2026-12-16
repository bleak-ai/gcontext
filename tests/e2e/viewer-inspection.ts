// Read the real HTTP endpoints of a completed isolated quickstart run. Render the production React components of each
// step of a session (New, Capturing, Review, Locked) to a repeatable artifact. No browser and no model call run.
// The failures to check are those of the viewer focus. Each check names its failure number.
// Phase 2 adds the review: the change stepper, the selection hint, the Why column, and the selection offsets.
// Phase 3 adds the other states: the Preanalyse block, a failed capture, an open session, a rerun, replaced and
// removed text, changes that could not be written, All done, a discarded session, and the hover link of the quotes.
// The Rules page (phase 2) adds its failures 6 to 15 and 20: the page in the Flow layout, the
// line edits, and the actions rules-view, rules-examples, and rules-save, on copies of the handbook outside the run home.
// Phase 3 of that plan adds its failures 16 to 19: Markdown in a file of the handbook, in the rule texts, and in the
// prompts, and the tab How it works with its steps, its blanks, and the files that the calls read.
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { createServer } from "vite";
import { createElement as h, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { AdditionReview, CaptureInspection, HandbookText, Preview, RecordItem, ReviewComparison, ReviewContext, RulesExamples, RulesView, TextsView, Workspace } from "../../viewer/server/contract.js";
import { BUILT_IN, LINE_NAME, addLine, addWriting, nameProblem, readRules, removeLine, removeWriting, setLine, setWriting } from "../../src/gateway/state/rules-text.js";
import { GCONTEXT_IDS, GCONTEXT_LINES, GCONTEXT_SENTENCES } from "../../src/gateway/extraction/gcontext-rules.js";
import { NO_KEEP_LINE } from "../../src/gateway/extraction/capture.js";
import { takeLock } from "../../src/gateway/state/lock.js";
import { CAPTURE_RUNNING, CHANGED_ELSEWHERE } from "../../viewer/server/rules.js";
import { looseAnswer, type RecordMap } from "../../src/gateway/preanalyse/contract.js";
import { opensWhen } from "../../viewer/server/contract.js";
import type { Settings } from "../../src/gateway/state/settings.js";
import type { CaptureView, InstanceSummary, Reader, SessionSummary } from "../../viewer/src/loader.js";

const repo = resolve("."), runs = join(repo, "tests/e2e/runs");
// The artifacts name no path of this machine: the repo becomes /path/to/repo, and the home folder becomes ~.
const scrub = (text: string) => [[repo, "/path/to/repo"], [repo.replace(/[^a-zA-Z0-9]/g, "-"), "-path-to-repo"], [homedir(), "~"]].reduce((out, [from, to]) => out.split(from!).join(to!).split(encodeURIComponent(from!)).join(encodeURIComponent(to!)), text);
const latest = readdirSync(runs).filter(name => name.endsWith("-stub") && existsSync(join(runs, name, "quickstart.md"))).sort().at(-1);
const run = resolve(process.argv[2] ?? join(runs, latest ?? "missing"));
const inside = relative(runs, run);
if (!inside || inside.startsWith("..") || isAbsolute(inside) || !existsSync(join(run, "home/.gcontext"))) throw new Error("First run npm run e2e -- --stub. Select a run inside tests/e2e/runs.");
process.env.GCONTEXT_DATA_DIR = join(run, "home/.gcontext");
process.env.GCONTEXT_MODEL_PROVIDER = "replay";
process.env.GCONTEXT_ANSWERS = join(run, "no-answers");
// The claude-code reader reads the Claude Code records of the run home, not the records of the developer.
process.env.CLAUDE_CONFIG_DIR = join(run, "home/.claude");

// Every file of the run home with its size and time. A model call saves its record before it runs, so the same list
// before and after the reads proves that no read made a model call. The row cache of a listing (cache/ of a state
// folder, src/readers/row-cache.ts) is not state and holds no model record, so the list leaves it out.
const listing = (root: string) => {
  const lines: string[] = [];
  const walk = (dir: string) => { for (const name of readdirSync(dir).sort()) { const path = join(dir, name), info = statSync(path); if (info.isDirectory()) { if (name !== "cache" || !existsSync(join(dir, "settings.json"))) walk(path); } else lines.push(`${relative(root, path)} ${info.size} ${info.mtimeMs}`); } };
  walk(root);
  return lines;
};
const home = join(run, "home"), before = listing(home), keys = readFileSync(join(run, "keys.txt"), "utf8");

type Result = { group: string; name: string; pass: boolean; detail?: string };
const results: Result[] = [];
let group = "Setup";
const check = (name: string, value: unknown, detail?: string) => { results.push({ group, name, pass: !!value, ...(detail && { detail }) }); };
const scenes: { title: string; note: string; markup: string }[] = [];
const table: string[] = [];
let failure: string | undefined;

// ---------- markup readers ----------
const decode = (value: string) => value.replace(/&#x27;/g, "'").replace(/&quot;/g, "\"").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const attr = (attrs: string, name: string) => { const found = attrs.match(new RegExp(`\\s${name}="([^"]*)"`)); return found ? decode(found[1]!) : null; };
// The text that a screen reader reads: no tags, no part with aria-hidden.
const spoken = (html: string) => decode(html.replace(/<(svg|kbd|span)\b[^>]*aria-hidden="true"[^>]*>[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const section = (markup: string, start: string, end: string) => { const at = markup.indexOf(start); return at < 0 ? "" : markup.slice(at, markup.indexOf(end, at) + end.length); };
// The element that holds a marker: from the start of its tag to the end text.
const from = (markup: string, marker: string, end: string) => { const at = markup.indexOf(marker); return at < 0 ? "" : markup.slice(markup.lastIndexOf("<", at), markup.indexOf(end, at) + end.length); };
const dockOf = (markup: string) => section(markup, "<footer class=\"action-dock\"", "</footer>");
const paneHead = (markup: string, pane: string) => section(section(markup, `data-pane="${pane}"`, "</section>"), "<header class=\"pane-heading\"", "</header>");
const modesOf = (markup: string) => Object.fromEntries([...markup.matchAll(/data-pane="(\w+)" data-mode="(\w+)"/g)].map(found => [found[1]!, found[2]!]));
const modeLine = (modes: Record<string, string>) => ["source", "why", "proposal", "calls"].map(name => `${name} ${modes[name] ?? "missing"}`).join(", ");
const stepsOf = (markup: string) => [...markup.matchAll(/<li class="step" data-step="(\w+)" data-state="(\w+)"(?: data-outcome="(\w+)")?[^>]*>[\s\S]*?<span class="step-label">([^<]*)<\/span>/g)].map(found => ({ step: found[1]!, state: found[2]!, outcome: found[3], label: decode(found[4]!) }));
const stepLine = (markup: string) => stepsOf(markup).map(item => `${item.label} ${item.state}`).join(", ") || "none";
const buttons = (html: string) => [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)].map(found => ({ attrs: found[1]!, inner: found[2]!, name: attr(found[1]!, "aria-label") ?? (spoken(found[2]!) || attr(found[1]!, "title") || ""), disabled: /\sdisabled=""/.test(found[1]!) }));
const label = (item: { inner: string; name: string; disabled: boolean }) => `${spoken(item.inner) || item.name}${item.disabled ? " (off)" : ""}`;
const mainActions = (dock: string) => buttons(dock).filter(item => /dock-primary/.test(attr(item.attrs, "class") ?? "")).map(label);
const dockActions = (dock: string) => buttons(dock).map(label);
const has = (html: string, marker: string) => html.includes(` ${marker}=""`) || html.includes(` ${marker}="`);

const server = await createServer({ root: join(repo, "viewer"), configFile: join(repo, "viewer/vite.config.ts"), server: { host: "127.0.0.1", port: 0, strictPort: false } });
try {
  await server.listen();
  const address = server.httpServer!.address() as { port: number };
  const origin = `http://127.0.0.1:${address.port}`;
  const post = async <T>(action: string, body: object = {}): Promise<T> => {
    const response = await fetch(`${origin}/workspace/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json(); if (!response.ok || result?.error) throw new Error(result?.error || action); return result as T;
  };
  const read = async (kind: string, path: string) => {
    const response = await fetch(`${origin}/fs/${kind}?${new URLSearchParams({ path })}`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Cannot read ${path}`);
    return kind === "read" ? response.text() : response.json();
  };
  const reader: Reader = { read: path => read("read", path), list: path => read("list", path), lock: path => read("lock", path) };

  // ---------- the reads ----------
  const catalog = await post<Workspace>("catalog");
  const instance = catalog.instances.find(item => item.name === "tides")!;
  check("The isolated handbook loads through HTTP", !!instance && instance.traces.startsWith(run));
  const [rows, maps, settings] = await Promise.all([post<RecordItem[]>("records", { instance: instance.name }), post<RecordMap[]>("maps", { instance: instance.name }), post<Settings>("viewer-settings", { instance: instance.name })]);
  check("The session of the run loads through the records route", rows.length > 0, `${rows.length} session`);
  const base = rows[0]!;
  const request = { instance: instance.name, input: base.input, path: base.path };
  const [preview, map] = await Promise.all([post<Preview>("preview", request), post<RecordMap | null>("preanalyse-record", request)]);
  const loader = await server.ssrLoadModule("/src/loader.ts");
  const summary: InstanceSummary = await loader.loadInstance(reader, instance.traces);
  const all = summary.sessions.flatMap(item => item.captures);
  check("Capture history loads through the file routes", all.length > 0, `${all.length} captures`);
  const pick = (test: (capture: typeof all[number]) => boolean) => all.find(test);
  const changedDir = pick(item => (item.addition?.changed.length ?? 0) > 0)?.dir;
  const noChangeDir = pick(item => item.addition?.status === "no-change")?.dir;
  const failedDir = pick(item => item.addition?.status === "failed" && item.addition.phase === "index")?.dir ?? pick(item => item.addition?.status === "failed")?.dir;
  const otherDir = pick(item => item.dir.split("/").at(-2) !== base.name)?.dir;
  check("The run has a capture with changes, a capture with no change, a failed capture, and a capture of another session", !!changedDir && !!noChangeDir && !!failedDir && !!otherDir);
  type Data = { capture: CaptureView; inspection: CaptureInspection & { error: string | null }; session: SessionSummary; review: AdditionReview | null; reviewError: string | null; context?: ReviewContext | null };
  const captureData = async (dir: string): Promise<Data> => {
    const capture: CaptureView = await loader.loadCapture(reader, dir);
    const inspection = await post<CaptureInspection>("capture-inspection", { instance: instance.name, dir });
    const review = capture.addition ? await post<AdditionReview>("addition-review", { instance: instance.name, dir }).catch(() => null) : null;
    if (capture.addition && review) capture.addition = loader.withReview(capture.addition, review);
    const session: SessionSummary = await loader.loadSession(reader, instance.traces, dir.split("/").at(-2)!);
    // The review context, as the capture page reads it: a read, no model call.
    const context = await post<ReviewContext>("review-context", { instance: instance.name, dir }).catch(() => null);
    return { capture, inspection: { ...inspection, error: null }, session, review, reviewError: null, context };
  };
  const [changed, noChange, failedCapture, other] = await Promise.all([captureData(changedDir!), captureData(noChangeDir!), captureData(failedDir!), captureData(otherDir!)]);
  await post("review-context", { instance: instance.name, dir: changedDir });

  // ---------- the production components ----------
  const screens = await server.ssrLoadModule("/src/session-inspection.tsx");
  const shell = await server.ssrLoadModule("/src/inspection-workspace.tsx");
  const decisions = await server.ssrLoadModule("/src/capture-page.tsx");
  // The app renders every page inside one TooltipProvider (app.tsx). The scenes render the same way.
  const tooltip = await server.ssrLoadModule("/src/components/ui/tooltip.tsx");
  const callViews = await server.ssrLoadModule("/src/call-inspector.tsx");
  const reviewViews = await server.ssrLoadModule("/src/handbook-review.tsx");
  const whyViews = await server.ssrLoadModule("/src/review-loop.tsx");
  const noop = () => {};
  const at = "2026-11-07T14:44:00.000Z";
  const newRow: RecordItem = { ...base, status: "new", addition: undefined, previous: undefined, error: undefined };
  const newPreview: Preview = { ...preview, addition: undefined, previous: undefined };
  // A copy of the run session with another title, so that the Next button of a locked review has a target.
  const second: RecordItem = { ...newRow, path: `${newRow.path}#proof-second`, name: "proof-second", title: "Second session of the proof" };
  const capturedRow = (dir: string, status: string): RecordItem => ({ ...base, status: status === "failed" ? "failed" : "captured", error: undefined, addition: { status, changed: 7 }, previous: { ...base.previous!, dir } });
  const captureRoute = (dir: string) => ({ screen: "capture", instance: instance.traces, dir, step: null, piece: null });
  const sessionRoute = { screen: "instance", instance: instance.traces, input: base.input, path: base.path };
  const actions = { reload: noop, capture: noop, preanalyse: noop, discard: noop, stop: noop, saveEdit: noop, openCapture: noop };
  const sessionScreen = (overrides: Record<string, unknown> = {}) => h(screens.SessionScreen, { row: newRow, instance, settings, preview: newPreview, map, mapError: null, loading: false, readError: null, job: null, jobStarted: null, running: null, busy: null, error: null, edit: null, onEdit: noop, actions, ...overrides });
  // retry: the page gives Retry capture this action. A static render never clicks, and the action refuses if it runs.
  const neverRetry = async () => { throw new Error("The proof never starts a capture."); };
  const captureScreen = (data: Data, overrides: Record<string, unknown> = {}) => h(screens.CaptureScreen, { dir: data.capture.dir, instance, data, loading: false, readError: null, running: null, problem: null, actions: { reload: noop, stop: noop, openSource: noop, retry: neverRetry }, ...overrides });
  const withStatus = (data: Data, status: string, extra: Record<string, unknown> = {}): Data => ({ ...data, capture: { ...data.capture, addition: { ...data.capture.addition!, status, ...extra } } });
  const frame = (screen: ReactElement, route: object, list: RecordItem[], collapsed = false) => {
    const current = (row: RecordItem) => shell.isCurrentSession(route, row);
    const todo = list.filter(shell.pendingSession).length;
    return h("div", { className: "inspection-app" },
      h(shell.HandbookTopBar, { mode: "sessions", collapsed, toggle: noop, catalog, instance, todo, refresh: noop, settings: { data: settings, loading: false, error: null }, settingsOpen: false, setSettingsOpen: noop }),
      h("div", { className: `inspect-workspace${collapsed ? " sidebar-collapsed" : ""}` },
        h("aside", { className: "session-rail", id: "session-sidebar", "aria-label": "Sessions" }, h(shell.SessionList, { rows: shell.shownSessions(list, "todo", "", current), total: list.length, todo, filter: "todo", onFilter: noop, query: "", onQuery: noop, maps, route, open: noop, loading: false, error: null, retry: noop })),
        h("main", { className: "inspection-main" }, screen)));
  };
  const render = (title: string, note: string, element: ReactElement) => { const markup = renderToStaticMarkup(h(tooltip.TooltipProvider, null, element)); scenes.push({ title, note, markup }); return markup; };
  const nextFor = (list: RecordItem[], route: object) => { const row = shell.nextSessionRow(list, (item: RecordItem) => shell.isCurrentSession(route, item)); return row ? { title: shell.sessionTitle(row), open: noop } : null; };

  const lockedList = (status: string) => [capturedRow(changed.capture.dir, status), second];
  const runningLock = { state: "running", lockTime: null, dir: changed.capture.dir, session: base.name, name: changed.capture.name, startedAt: new Date(Date.now() - 65000).toISOString(), status: "running", stages: null, calls: [], pieces: null, addition: null };
  const views = {
    new: render("New", "A new session: the source leads. The proposal and the model calls are strips.", frame(sessionScreen(), sessionRoute, [newRow])),
    capturingSession: render("Capturing, from the session page", "A capture job of this page runs. The proposal leads and shows the progress.", frame(sessionScreen({ job: { id: "proof-job", state: "running" }, jobStarted: Date.now() - 42000 }), sessionRoute, [newRow])),
    capturingCapture: render("Capturing, from the capture page", "The capture lock names this capture folder.", frame(captureScreen({ ...changed, capture: { ...changed.capture, addition: null, status: "running" } }, { running: runningLock }), captureRoute(changed.capture.dir), [capturedRow(changed.capture.dir, "running")])),
    review: render("Review", "The capture with changes, with the status proposed in memory.", frame(captureScreen(withStatus(changed, "proposed")), captureRoute(changed.capture.dir), [capturedRow(changed.capture.dir, "proposed"), second])),
    accepted: render("Locked, accepted", "The capture with changes, with the status accepted in memory.", frame(captureScreen(withStatus(changed, "accepted", { at }), { next: nextFor(lockedList("accepted"), captureRoute(changed.capture.dir)) }), captureRoute(changed.capture.dir), lockedList("accepted"))),
    rejected: render("Locked, rejected", "The capture with changes, rejected with a reason in memory.", frame(captureScreen(withStatus(changed, "rejected", { at, rejectionReason: "The rule is too broad for this handbook." }), { next: nextFor(lockedList("rejected"), captureRoute(changed.capture.dir)) }), captureRoute(changed.capture.dir), lockedList("rejected"))),
    noChange: render("Locked, no change", "A real capture of the run with the status no-change.", frame(captureScreen(noChange, { next: null }), captureRoute(noChange.capture.dir), [capturedRow(noChange.capture.dir, "no-change")])),
    failed: render("Failed capture", "A real capture of the run whose proposal failed. Phase 3 adds the rest of this state.", frame(captureScreen(failedCapture), captureRoute(failedCapture.capture.dir), [capturedRow(failedCapture.capture.dir, "failed")])),
    open: render("New, session still open", "The preview says that the session is still open, for a reader that waits for the end.", frame(sessionScreen({ preview: { ...newPreview, packageState: "open", adapter: "claude-code/2" }, row: { ...newRow, state: "open" } }), sessionRoute, [{ ...newRow, state: "open" }])),
    acceptedSession: render("Session page of an accepted session", "The session page of a session whose last capture is accepted, for example after Open current source.", frame(sessionScreen({ preview: { ...newPreview, addition: { status: "accepted", changed: 7 }, previous: base.previous }, row: capturedRow(changed.capture.dir, "accepted") }), sessionRoute, [capturedRow(changed.capture.dir, "accepted")])),
    collapsed: render("Collapsed sessions", "The sidebar is a strip of glyphs. The current session is accepted, so it is not to do, and it still shows.", frame(captureScreen(withStatus(changed, "accepted", { at }), { next: nextFor(lockedList("accepted"), captureRoute(changed.capture.dir)) }), captureRoute(changed.capture.dir), lockedList("accepted"), true)),
    previous: render("Locked, previous proposal", "The capture with changes, with the status superseded in memory: a rule change replaced this proposal.", frame(captureScreen(withStatus(changed, "superseded", { at }), { next: null }), captureRoute(changed.capture.dir), [capturedRow(changed.capture.dir, "superseded")])),
    emptyReview: render("Review with no change", "The capture with no change, with the status proposed in memory. The proposal holds no change.", frame(captureScreen(withStatus(noChange, "proposed")), captureRoute(noChange.capture.dir), [capturedRow(noChange.capture.dir, "proposed")])),
  };
  const lead = "source side, why hidden, proposal focus, calls rail";
  const row = (state: string, markup: string) => table.push(`| ${state} | ${mainActions(dockOf(markup)).join(", ") || "none"} | ${dockActions(dockOf(markup)).join(", ") || "none"} | ${modeLine(modesOf(markup))} | ${stepLine(markup)} |`);
  row("New", views.new); row("Capturing (session page)", views.capturingSession); row("Capturing (capture page)", views.capturingCapture); row("Review", views.review);
  row("Locked, accepted", views.accepted); row("Locked, rejected", views.rejected); row("Locked, no change", views.noChange); row("Failed", views.failed);
  row("New, session still open", views.open); row("Session page, accepted", views.acceptedSession);

  group = "Phase 1: the step track";
  const steps = (markup: string) => stepsOf(markup).map(item => `${item.step}:${item.state}`).join(" ");
  check("New: Session is the current step, Capture and Review are not started", steps(views.new) === "session:now capture:next review:next", steps(views.new));
  check("Capturing: Session is done, Capture is the current step and runs", steps(views.capturingSession) === "session:done capture:now review:next" && steps(views.capturingCapture) === "session:done capture:now review:next" && /data-step="capture" data-state="now" data-running=""/.test(views.capturingSession));
  check("Review: Session and Capture are done, Review is the current step", steps(views.review) === "session:done capture:done review:now", steps(views.review));
  const lastStep = (markup: string) => stepsOf(markup).at(-1);
  check("Locked: every step is done, and the last step shows the outcome", steps(views.accepted) === "session:done capture:done review:done" && lastStep(views.accepted)?.label === "Accepted" && lastStep(views.accepted)?.outcome === "accepted"
    && lastStep(views.rejected)?.label === "Rejected" && lastStep(views.rejected)?.outcome === "rejected" && lastStep(views.noChange)?.label === "No change" && lastStep(views.noChange)?.outcome === "nochange",
    `${lastStep(views.accepted)?.label}, ${lastStep(views.rejected)?.label}, ${lastStep(views.noChange)?.label}`);
  check("The current step is marked for a screen reader", /data-state="now"[^>]*aria-current="step"/.test(views.review) && views.review.includes("current step"));

  group = "Phase 1: the pane modes";
  check("New: the source leads, the proposal and the model calls are strips", modeLine(modesOf(views.new)) === "source focus, why hidden, proposal rail, calls rail", modeLine(modesOf(views.new)));
  check("Capturing: the proposal leads, the source is a side column, the model calls are a strip", modeLine(modesOf(views.capturingSession)) === lead && modeLine(modesOf(views.capturingCapture)) === lead);
  check("Review and Locked: the proposal leads, the source is a side column, the model calls are a strip", [views.review, views.accepted, views.rejected, views.noChange].every(markup => modeLine(modesOf(markup)) === lead));
  check("The Why column opens next to the main pane and makes the source a strip", modeLine(screens.paneModes("review", true)) === "source rail, why side, proposal focus, calls rail");
  check("At half a screen one pane shows: the proposal during Review, the source during Session, the other panes as strips; the Why column stays (the viewer review, item 9)",
    modeLine(screens.onePane(screens.paneModes("review", false), true)) === "source rail, why hidden, proposal focus, calls rail" && modeLine(screens.onePane(screens.paneModes("new", false), true)) === "source focus, why hidden, proposal rail, calls rail"
    && modeLine(screens.onePane(screens.paneModes("review", true), true)) === "source rail, why side, proposal focus, calls rail" && modeLine(screens.onePane(screens.paneModes("review", false), false)) === lead && screens.NARROW === "(max-width: 1000px)");
  check("Capturing shows the two capture stages in the proposal pane", views.capturingSession.includes("aria-label=\"Capture progress\"") && /Extract[\s\S]*Propose/.test(section(views.capturingSession, "aria-label=\"Capture progress\"", "</ol>")));
  check("New: the empty proposal says only No proposal yet", section(views.new, "data-pane=\"proposal\"", "</section>").includes("No proposal yet"));
  check("Each side pane head has the expand icon; the main pane head has none", paneHead(views.review, "source").includes("aria-label=\"Make the source the main pane\"") && !paneHead(views.review, "proposal").includes("main pane") && !paneHead(views.new, "source").includes("main pane"));
  check("Each strip opens its pane with one button", views.new.includes("aria-label=\"Show proposal\"") && views.new.includes("aria-label=\"Show model calls\"") && views.review.includes("aria-label=\"Show model calls\""));
  check("A side column has a resize border with the range 300 to 640 px; the main pane and the strips have none", /role="separator"[^>]*aria-label="Resize the source"[^>]*aria-valuemin="300" aria-valuemax="640" aria-valuenow="\d+"/.test(views.review) && !/aria-label="Resize the (proposal|model calls)"/.test(views.review) && !/aria-label="Resize the /.test(views.new));
  check("Edit source is a pencil icon in the source pane head, not a text button in the pane", paneHead(views.new, "source").includes("aria-label=\"Edit source\"") && !/>Edit source</.test(views.new));
  check("A locked proposal shows the lock mark in its pane head", paneHead(views.accepted, "proposal").includes("pane-lock") && !paneHead(views.review, "proposal").includes("pane-lock"));
  check("The production components render the four named panes and the action dock", ["Source", "Why", "Proposal", "Model calls"].every(label => views.review.includes(`aria-label="${label}"`)) && views.review.includes("<footer class=\"action-dock\""));
  check("The render includes saved messages, Preanalyse, calls, and proposed files", views.review.includes("preanalyse-summary") && views.review.includes("source-message") && views.review.includes("call-text") && views.review.includes("proposal-files") && views.review.includes("data-handbook-change"));

  group = "Phase 1: the action dock (failure 1)";
  const dock = Object.fromEntries(Object.entries(views).map(([name, markup]) => [name, dockOf(markup)])) as Record<keyof typeof views, string>;
  const named = (html: string, label: string) => buttons(html).filter(item => item.name === label || item.name.startsWith(`${label}:`));
  check("Every state has the dock in the same place: one footer after the panes", Object.values(views).every(markup => markup.indexOf("<footer class=\"action-dock\"") > markup.indexOf("class=\"inspection-panes\"") && markup.split("<footer class=\"action-dock\"").length === 2));
  check("New: Discard and Capture, and no Accept, Reject, Stop, or Next", named(dock.new, "Discard").length === 1 && has(dock.new, "data-capture") && !named(dock.new, "Capture")[0]?.disabled && !has(dock.new, "data-accept") && !has(dock.new, "data-reject") && !has(dock.new, "data-stop") && !has(dock.new, "data-next-session"), mainActions(dock.new).join(", "));
  check("The Capture button shows no key hint", !/data-capture[^>]*>[\s\S]*?<kbd/.test(section(dock.new, "data-capture", "</button>")) && !/data-capture[^>]*aria-keyshortcuts/.test(dock.new));
  check("Capturing: the time and Stop, and no Capture, Accept, or Reject", [dock.capturingSession, dock.capturingCapture].every(html => html.includes(">Capturing<") && /class="dock-time">\d+:\d\d</.test(html) && has(html, "data-stop") && !has(html, "data-capture") && !has(html, "data-accept") && !has(html, "data-reject")));
  check("Review: Reject and Accept with the keys R and A, and no Capture or Next", has(dock.review, "data-accept") && has(dock.review, "data-reject") && /aria-keyshortcuts="A"/.test(dock.review) && /aria-keyshortcuts="R"/.test(dock.review) && !has(dock.review, "data-capture") && !has(dock.review, "data-next-session"), mainActions(dock.review).join(", "));
  check("Locked: the outcome, who accepted it and when, and Next with the title of the next session to do", /<strong>Accepted by you, [^<]+<\/strong>/.test(dock.accepted) && has(dock.accepted, "data-next-session") && dock.accepted.includes("Second session of the proof") && /aria-keyshortcuts="J"/.test(dock.accepted));
  check("Locked, rejected: the reason of the rejection shows under the outcome", dock.rejected.includes("<strong>Rejected</strong>") && dock.rejected.includes("The rule is too broad for this handbook."));
  check("Locked: no Accept, Reject, or Capture on a locked review", [dock.accepted, dock.rejected, dock.noChange, dock.collapsed].every(html => !has(html, "data-accept") && !has(html, "data-reject") && !has(html, "data-capture")));
  check("Locked with no session to do: no Next button, and the dock says so", !has(dock.noChange, "data-next-session") && dock.noChange.includes("No session to do"));
  check("Failed capture: Failed, and no Accept or Capture", dock.failed.includes("<strong>Failed</strong>") && !has(dock.failed, "data-accept") && !has(dock.failed, "data-capture"), mainActions(dock.failed).join(", "));
  check("Session page of an accepted session: no Capture, the main action opens the capture", !has(dock.acceptedSession, "data-capture") && mainActions(dock.acceptedSession).join() === "Open capture", mainActions(dock.acceptedSession).join(", "));
  check("The phase of a capture comes from its saved status", screens.capturePhase(withStatus(changed, "proposed").capture, false) === "review" && screens.capturePhase(withStatus(changed, "accepted").capture, false) === "locked" && screens.capturePhase(noChange.capture, false) === "locked" && screens.capturePhase(failedCapture.capture, false) === "failed" && screens.capturePhase(changed.capture, true) === "capturing" && screens.sessionPhase(null, false) === "new" && screens.sessionPhase({ id: "x", state: "running", maps: [] }, false) === "new");

  group = "Failure 2: Capture on an open session";
  check("A session that is still open has Capture off, and the dock says why", named(dock.open, "Capture")[0]?.disabled === true && dock.open.includes("The session is still open. Capture waits for its end."));

  group = "Failures 3 and 4: keys (decision logic, without a browser)";
  const phases = [null, "new", "capturing", "review", "locked", "failed"] as const;
  const keyNames = [..."abcdefghijklmnopqrstuvwxyz0123456789[]{}/?.,;'", "Enter", "Escape", " ", "Tab", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Backspace", "Delete", "Home", "End"];
  const mods = [{}, { shift: true }, { meta: true }, { ctrl: true }, { alt: true }, { meta: true, shift: true }];
  const actionsSeen = new Set<string>(), fieldActions = new Set<string>();
  let total = 0, modelKey = 0, fieldActs = 0, repeatActs = 0, dialogActs = 0, wrongPhase = 0, whyActs = 0;
  for (const phase of phases) for (const key of keyNames) for (const mod of mods) for (const field of [false, true]) for (const why of [false, true]) for (const repeat of [false, true]) for (const whyOpen of [false, true]) for (const dialog of [false, true]) {
    total++;
    const action = screens.shellKey({ key, repeat, field, why, dialog, ...mod }, { phase, whyOpen });
    if (!action) continue;
    actionsSeen.add(action);
    // C and Enter outside a field do nothing. P only steps to the previous change of an open review.
    if (!field && (["c", "C", "Enter"].includes(key) || (["p", "P"].includes(key) && action !== "previous-change"))) modelKey++;
    if (field) { fieldActions.add(action); if (action !== "send-prompt" || !why || !((mod as { meta?: boolean }).meta || (mod as { ctrl?: boolean }).ctrl)) fieldActs++; }
    if (repeat) repeatActs++;
    if (why && !field && action !== "close-why") whyActs++;
    if (dialog) dialogActs++;
    if ((action === "accept" || action === "reject") && phase !== "review") wrongPhase++;
  }
  check("No key starts a capture or a Preanalyse: C and Enter outside a field do nothing in every state, and P only steps to the previous change", modelKey === 0, `${total} key presses tried`);
  check("The keys give only the actions of the plan", [...actionsSeen].sort().join(", ") === "accept, close-why, next-change, next-session, previous-change, previous-session, reject, send-prompt, toggle-sessions", [...actionsSeen].sort().join(", "));
  check("No key acts while the focus is in a field, except Cmd+Enter or Ctrl+Enter in a field of the Why column", fieldActs === 0 && [...fieldActions].join() === "send-prompt");
  check("No key acts while a dialog is open", dialogActs === 0);
  check("In the Why column, only Esc acts outside a field: no letter decides the proposal or switches the session", whyActs === 0 && screens.shellKey({ key: "a", why: true }, { phase: "review", whyOpen: true }) === null);
  check("A and R act only on a proposal to review", wrongPhase === 0 && screens.shellKey({ key: "a" }, { phase: "review" }) === "accept" && screens.shellKey({ key: "r" }, { phase: "review" }) === "reject" && screens.shellKey({ key: "a" }, { phase: "locked" }) === null && screens.shellKey({ key: "a" }, { phase: "review", rejecting: true }) === null);
  check("J, K, [, and Esc do what the plan says", screens.shellKey({ key: "j" }, { phase: "locked" }) === "next-session" && screens.shellKey({ key: "k" }, { phase: "new" }) === "previous-session" && screens.shellKey({ key: "[" }, { phase: null }) === "toggle-sessions"
    && screens.shellKey({ key: "Escape" }, { phase: "review", whyOpen: true }) === "close-why" && screens.shellKey({ key: "Escape" }, { phase: "review", whyOpen: false }) === null);
  const stepKeys = phases.filter(phase => phase !== "review").every(phase => screens.shellKey({ key: "n" }, { phase }) === null && screens.shellKey({ key: "p" }, { phase }) === null);
  check("N and P walk the changes of an open review only: not on a locked review, not in a field, not in the Why column, not on a key repeat", screens.shellKey({ key: "n" }, { phase: "review" }) === "next-change" && screens.shellKey({ key: "p" }, { phase: "review" }) === "previous-change" && stepKeys
    && screens.shellKey({ key: "n", field: true }, { phase: "review" }) === null && screens.shellKey({ key: "n", why: true }, { phase: "review", whyOpen: true }) === null && screens.shellKey({ key: "p", repeat: true }, { phase: "review" }) === null && screens.shellKey({ key: "N", shift: true }, { phase: "review" }) === null);
  check("Cmd+Enter or Ctrl+Enter sends the prompt only from a field of the Why column, and never on a key repeat", screens.shellKey({ key: "Enter", meta: true, field: true, why: true }, { phase: "review", whyOpen: true }) === "send-prompt" && screens.shellKey({ key: "Enter", ctrl: true, field: true, why: true }, { phase: "locked", whyOpen: true }) === "send-prompt"
    && screens.shellKey({ key: "Enter", meta: true, field: true, why: true, repeat: true }, { phase: "review", whyOpen: true }) === null && screens.shellKey({ key: "Enter", meta: true, field: true }, { phase: "review" }) === null && screens.shellKey({ key: "Enter", meta: true }, { phase: "review" }) === null);
  check("Cmd+R and Ctrl+R stay with the browser", screens.shellKey({ key: "r", meta: true }, { phase: "review" }) === null && screens.shellKey({ key: "r", ctrl: true }, { phase: "review" }) === null);

  group = "Failure 5: one decision at a time";
  const lock = { current: false };
  let runsCount = 0;
  const first = decisions.runOnce(lock, async () => { runsCount++; await new Promise(done => setTimeout(done, 20)); }, noop);
  const secondCall = decisions.runOnce(lock, async () => { runsCount++; }, noop);
  await new Promise(done => setTimeout(done, 40));
  check("A second Accept or Reject while the first runs does nothing, and the lock stays after a success", first === true && secondCall === false && runsCount === 1 && lock.current === true);
  const failLock = { current: false };
  let failures = 0;
  decisions.runOnce(failLock, async () => { throw new Error("refused"); }, () => { failures++; });
  await new Promise(done => setTimeout(done, 10));
  check("A failed decision opens the lock again and shows its error", failLock.current === false && failures === 1);
  check("A key repeat of A, R, or any other key does nothing", repeatActs === 0 && screens.shellKey({ key: "a", repeat: true }, { phase: "review" }) === null && screens.shellKey({ key: "r", repeat: true }, { phase: "review" }) === null);

  group = "Failure 6: a session switch";
  const keyOf = (element: ReactElement | null) => element?.key ?? null;
  const switchArgs = { instance, settings, version: 0, refresh: noop, running: null, next: null };
  const screenA = shell.sessionScreen({ ...switchArgs, route: captureRoute(changed.capture.dir), row: null });
  const screenB = shell.sessionScreen({ ...switchArgs, route: captureRoute(other.capture.dir), row: null });
  const sessionA = shell.sessionScreen({ ...switchArgs, route: sessionRoute, row: newRow });
  const sessionB = shell.sessionScreen({ ...switchArgs, route: { ...sessionRoute, path: second.path }, row: second });
  check("Each session and each capture gets its own screen key, so a switch starts the panes, the Why column, and the dock from zero",
    screenA?.type === screens.CaptureInspectionView && keyOf(screenA) === changed.capture.dir && keyOf(screenB) === other.capture.dir && keyOf(screenA) !== keyOf(screenB)
    && sessionA?.type === screens.SessionInspection && keyOf(sessionA) !== keyOf(sessionB));
  const otherMarkup = renderToStaticMarkup(captureScreen(other));
  const changedFirst = ((changed.capture.rawFiles.source as { paragraphs: { text: string }[] }).paragraphs[0]!.text).slice(0, 60);
  const changedFile = changed.capture.addition!.files[0]!.path;
  // The first lines of the first AI call of the capture: the call pane shows it.
  const changedCall = (callViews.preanalyseCalls(changed.inspection.preanalyse)[0] ?? changed.inspection.calls[0])?.input?.split("\n").find((line: string) => line.trim().length > 30)?.trim() ?? "missing call input";
  const escaped = (value: string) => renderToStaticMarkup(h("span", null, value)).slice(6, -7);
  check("The screen of another session shows none of the messages, proposal files, or calls of the first session", !otherMarkup.includes(escaped(changedFirst)) && !otherMarkup.includes(escaped(changedFile)) && !otherMarkup.includes(escaped(changedCall)) && views.review.includes(escaped(changedCall)) && views.review.includes(escaped(changedFirst)));
  const noChangeMarkup = renderToStaticMarkup(captureScreen(noChange));
  check("The screen of another capture of the same session shows only its own proposal", !noChangeMarkup.includes("proposal-files") && views.review.includes("proposal-files"));

  group = "Failure 15: pane widths";
  const widthCases = [null, "", "{", "[]", "{\"source\": 10}", "{\"source\": 5000, \"why\": -3, \"proposal\": \"wide\", \"calls\": 1e9}", "{\"source\": 452.6, \"why\": 300, \"calls\": 640}"];
  const widthValues = widthCases.map(raw => screens.paneWidthsFrom(raw) as Record<string, number>);
  check("Every saved pane width reads back between 300 and 640 px, also a broken or extreme value", widthValues.every(widths => Object.values(widths).every(value => value >= 300 && value <= 640)), widthValues.map(widths => Object.values(widths).join("/")).join("; "));
  check("A missing value gives the default width, and a valid value stays", widthValues[0]!.why === 440 && widthValues[0]!.source === 380 && widthValues[6]!.source === 453 && widthValues[6]!.calls === 640);
  const assets = join(repo, "viewer/dist/assets");
  const cssFile = readdirSync(assets).find(name => name.endsWith(".css"))!;
  const css = readFileSync(join(assets, cssFile), "utf8");
  const flat = css.replace(/\s+/g, "").replace(/["']/g, "");
  const rule = (selector: string) => flat.match(new RegExp(`${selector.replace(/[.[\]()*+?^$|]/g, "\\$&")}\\{([^}]*)\\}`))?.[1] ?? "";
  const focusRule = rule(".inspection-pane[data-mode=focus]"), sideRule = rule(".inspection-pane[data-mode=side]"), railRule = rule(".inspection-pane[data-mode=rail]");
  const share = (value: string) => { const found = value.match(/min-width:min\((\d+)px,(\d+)%\)/); return found ? { px: Number(found[1]), percent: Number(found[2]) } : null; };
  const focusMin = share(focusRule), sideMin = share(sideRule), railWidth = Number(railRule.match(/flex:00(\d+)px/)?.[1] ?? NaN);
  check("The built CSS lets a side column shrink, and gives the main pane and the side columns a minimum share", !!focusMin && !!sideMin && /flex:01var\(--pane-width/.test(sideRule) && railWidth === 52 && /overflow:hidden/.test(rule(".inspection-panes")), `${focusRule} | ${sideRule} | ${railRule}`);
  // Every mode set that the panes can reach: one main pane, the other panes side, strip, or hidden.
  const sets: string[][] = [];
  const names = ["source", "why", "proposal", "calls"];
  for (const focus of names) { const rest = names.filter(name => name !== focus); for (const a of ["side", "rail", "hidden"]) for (const b of ["side", "rail", "hidden"]) for (const c of ["side", "rail", "hidden"]) sets.push([a, b, c]); }
  const fits = (width: number) => sets.every(modes => {
    const sides = modes.filter(mode => mode === "side").length, rails = modes.filter(mode => mode === "rail").length;
    const minimum = Math.min(focusMin!.px, width * focusMin!.percent / 100) + sides * Math.min(sideMin!.px, width * sideMin!.percent / 100) + rails * railWidth;
    return minimum <= width + .5;
  });
  const widthsTried = [480, 600, 848, 1100, 1188, 1440, 1920];
  check("At every pane area width from 480 px up, the minimum widths of all panes fit, so no pane goes off the screen", !!focusMin && !!sideMin && widthsTried.every(fits), `${sets.length} mode sets, widths ${widthsTried.join(", ")} px`);

  group = "Phase 1: the session sidebar (failure 16)";
  const glyphRows: [string, RecordItem][] = [
    ["Ready", newRow], ["Open", { ...newRow, state: "open" }], ["Capturing", capturedRow(changed.capture.dir, "running")], ["To review", capturedRow(changed.capture.dir, "proposed")], ["Failed", { ...base, status: "failed" }],
    ["Accepted", capturedRow(changed.capture.dir, "accepted")], ["Rejected", capturedRow(changed.capture.dir, "rejected")], ["No change", capturedRow(changed.capture.dir, "no-change")], ["Discarded", { ...newRow, status: "discarded" }],
  ];
  const glyphList = glyphRows.map(([word, item], index) => ({ ...item, path: `${item.path}#glyph-${index}`, title: `Glyph ${word}` }));
  const glyphMarkup = render("A glyph for each state", "Copies of the run session, one for each state word.", h("div", { className: "inspection-app" }, h("div", { className: "inspect-workspace" }, h("aside", { className: "session-rail", "aria-label": "Sessions" }, h(shell.SessionList, { rows: glyphList, total: glyphList.length, todo: glyphList.filter(shell.pendingSession).length, filter: "all", onFilter: noop, query: "", onQuery: noop, maps, route: sessionRoute, open: noop, loading: false, error: null, retry: noop })))));
  const rowButtons = buttons(glyphMarkup).filter(item => /session-item/.test(attr(item.attrs, "class") ?? ""));
  const glyphOf = (item: { inner: string }) => item.inner.match(/data-glyph="(\w+)"/)?.[1];
  check("Each state has its glyph, and the title and the state word are in the tooltip and in the accessible name", rowButtons.length === glyphRows.length && rowButtons.every((item, index) => {
    const [word] = glyphRows[index]!;
    return attr(item.attrs, "aria-label") === `Glyph ${word}, ${word}` && attr(item.attrs, "title") === `Glyph ${word}: ${word}` && !!glyphOf(item);
  }) && new Set(rowButtons.map(glyphOf)).size === glyphRows.length, rowButtons.map(item => `${attr(item.attrs, "aria-label")} (${glyphOf(item)})`).join("; "));
  const todoCount = (markup: string) => [...markup.matchAll(/aria-label="To do: (\d+)"/g)].map(found => found[1]);
  const navCount = (markup: string) => spoken(section(section(markup, "<nav aria-label=\"Main navigation\"", "</nav>"), "data-todo-count", "</span></span>"));
  const reviewTodo = String([capturedRow(changed.capture.dir, "proposed"), second].filter(shell.pendingSession).length);
  check("The To do filter has a count, and the same count is on Sessions in the top bar", todoCount(views.review).join() === reviewTodo && navCount(views.review).includes(`${reviewTodo} to do`) && todoCount(views.new).join() === "1" && navCount(views.new).includes("1 to do"), `filter ${todoCount(views.review).join()}, top bar "${navCount(views.review).replace(/^.*?> /, "")}"`);
  check("The top bar button collapses the sessions, names the key [, and controls the sidebar", /aria-label="Collapse sessions" aria-keyshortcuts="\[" aria-expanded="true" aria-controls="session-sidebar"/.test(views.review) && /aria-label="Show sessions" aria-keyshortcuts="\[" aria-expanded="false"/.test(views.collapsed));
  const current = (route: object) => (item: RecordItem) => shell.isCurrentSession(route, item);
  const acceptedRows = lockedList("accepted");
  check("The To do filter and a search keep the current session, also when it is not to do", shell.shownSessions(acceptedRows, "todo", "", current(captureRoute(changed.capture.dir))).length === 2 && shell.shownSessions(acceptedRows, "todo", "no such words", current(captureRoute(changed.capture.dir))).length === 1 && shell.shownSessions(acceptedRows, "todo", "", () => false).length === 1);
  const strip = section(views.collapsed, "<aside class=\"session-rail\"", "</aside>");
  check("The strip of glyphs shows the to do count and the current session", /class="[^"]*sidebar-collapsed/.test(views.collapsed) && todoCount(strip).join() === "1" && /aria-current="true"[^>]*aria-label="[^"]+, Accepted"/.test(strip));
  const collapsedHidden = [...flat.matchAll(/([^{}]*\.sidebar-collapsed[^{}]*)\{([^}]*)\}/g)].filter(found => /display:none/.test(found[2]!)).flatMap(found => found[1]!.split(","));
  check("The built CSS of the strip hides only texts, never the count, the glyphs, or a row", collapsedHidden.length > 0 && collapsedHidden.every(selector => /rail-text|session-search|session-item-title|session-itemtime|session-item-note|h2/.test(selector)) && !collapsedHidden.some(selector => /count|glyph|aria-current|session-item$|session-list$/.test(selector)), collapsedHidden.join(" "));

  // ---------- Phase 2: the review ----------
  group = "Phase 2: the change stepper (failure 17)";
  const stepperOf = (markup: string) => section(dockOf(markup), "data-change-stepper", "</div>");
  const position = (markup: string) => decode(stepperOf(markup).match(/data-change-position="[^"]*"><span class="visually-hidden">Change <\/span>([^<]*)<\/span>/)?.[1] ?? "none");
  const reviewChanges = reviewViews.reviewChanges(reviewViews.handbookReviewFiles(withStatus(changed, "proposed").capture, changed.review)) as { id: string; file: string; quotes: unknown[] }[];
  const changeIds = [...views.review.matchAll(/data-change-id="([^"]+)"/g)].map(found => decode(found[1]!));
  check("Review: the stepper shows 1 / N in the dock, and N is the count of the changes that the proposal holds", reviewChanges.length > 0 && position(views.review) === `1 / ${reviewChanges.length}` && changeIds.length === reviewChanges.length && new Set(changeIds).size === changeIds.length
    && changeIds.every((id, index) => id === reviewChanges[index]!.id), `${position(views.review)}; ${changeIds.length} changes in ${new Set(reviewChanges.map(item => item.file)).size} files`);
  const stepButtons = buttons(stepperOf(views.review));
  check("The stepper has the previous and the next change, with the keys P and N; at the first change, Previous is off", stepButtons.length === 2 && stepButtons[0]!.name === "Previous change" && stepButtons[0]!.disabled && /aria-keyshortcuts="P"/.test(stepButtons[0]!.attrs)
    && stepButtons[1]!.name === "Next change" && stepButtons[1]!.disabled === (reviewChanges.length < 2) && /aria-keyshortcuts="N"/.test(stepButtons[1]!.attrs));
  check("No stepper on a locked review: accepted, rejected, no change, or a previous proposal", [views.accepted, views.rejected, views.noChange, views.previous, views.collapsed].every(markup => !stepperOf(markup)));
  check("No stepper when the proposal holds no change", !stepperOf(views.emptyReview) && has(dockOf(views.emptyReview), "data-accept") && !views.emptyReview.includes("data-change-id"));
  const ringed = [...views.review.matchAll(/data-change-id="[^"]+"(?: data-change-at="\d+")? aria-current="true"( data-seen="")?/g)];
  check("The first change is the current change: it has the ring and the faint check of a seen change", ringed.length === 1 && !!ringed[0]![1] && (views.review.match(/class="change-seen"/g) ?? []).length === 1);
  const quoted = reviewChanges.filter(item => item.quotes.length > 0).length;
  check("Each change has the source quotes of its pieces, for the scroll and the marks in the source", quoted === reviewChanges.length, `${quoted} of ${reviewChanges.length} changes have quotes`);
  check("The source pane marks the quotes of the current change", /class="source-message" data-part="\d+" data-lit=""/.test(views.review) && views.review.includes("class=\"source-quote\""));

  group = "Phase 2: the selection hint";
  const hintOf = (markup: string) => section(paneHead(markup, "proposal"), "class=\"select-hint\"", "</span></span>");
  check("Review: the proposal pane head says Select text to mark it or ask why", /data-select-hint="text"/.test(hintOf(views.review)) && spoken(hintOf(views.review)).includes("Select text to mark it or ask why"));
  check("Locked: no selection hint; the lock says where the text went (the viewer review, item 1)", ![views.accepted, views.rejected, views.previous].some(markup => paneHead(markup, "proposal").includes("data-select-hint"))
    && spoken(paneHead(views.accepted, "proposal")).includes("Written to the handbook") && spoken(paneHead(views.rejected, "proposal")).includes("Not written to the handbook"));
  check("New and Capturing: no selection hint", ![views.new, views.capturingSession, views.capturingCapture].some(markup => markup.includes("data-select-hint")));
  const savedWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { localStorage: { getItem: (key: string) => key === "gcontext.viewer.asked" ? "1" : null } };
  const hintAfter = renderToStaticMarkup(h(screens.SelectHint));
  (globalThis as { window?: unknown }).window = savedWindow;
  check("After the first ask, only the icon shows; the text stays as the tooltip and for a screen reader", /data-select-hint="icon"/.test(hintAfter) && /title="Select text to mark it or ask why"/.test(hintAfter) && /<span class="visually-hidden">Select text to mark it or ask why<\/span>/.test(hintAfter));

  group = "Phase 2: the Why column (failures 11, 12, 13)";
  const context = await post<{ passages: { id: string; file: string; text: string }[] }>("review-context", { instance: instance.name, dir: changed.capture.dir });
  const passage = context.passages[0]!;
  const selection = { passageId: passage.id, start: 0, end: Math.min(passage.text.length, 120) };
  const explainPrompt = await post<{ instructions: string; fixed: string; max: number }>("review-prompt", { instance: instance.name, dir: changed.capture.dir, kind: "explain", selection });
  const promptText = (name: string) => readFileSync(join(repo, "src/gateway/review", name), "utf8").replace(/\n$/, "");
  check("The default prompt of Ask why comes from the server route: the text of explain.md, and the fixed part of explain-fixed.md", explainPrompt.instructions === promptText("explain.md") && explainPrompt.fixed.startsWith(promptText("explain-fixed.md").split("{{evidence}}")[0]!) && explainPrompt.max === 8000);
  const proposePrompt = { instructions: promptText("propose.md"), fixed: promptText("propose-fixed.md").replace("{{input}}", JSON.stringify({ comment: "Keep the limits of a service in its connection file.", note: "A sample input of the proof." })), max: 8000 };
  const keep = changed.capture.lines?.keep[0] ?? { id: "keep", text: "A keep line." };
  const explanation = { id: "proof-explanation", selection, answer: "The saved keep line covers the limits of a service, so the capture kept this text.", rules: [{ id: `rule:${keep.id}`, title: "Matched handbook rule", path: "rules.md", text: keep.text }], evidenceIds: [`rule:${keep.id}`] };
  const rulesBefore = readFileSync(join(run, "home/.gcontext/tides/rules.md"), "utf8");
  const proposalFixture = { id: "proof-proposal", target: { id: "handbook", title: "Handbook rules", path: "rules.md" }, before: rulesBefore, after: rulesBefore.replace(/\n$/, "") + "\n- Keep the limits of a service in its connection file.\n" };
  const field = (prompt: object, text: string, used: string | null = null, open = false) => ({ prompt, text, open, used, error: null });
  const whyBase = {
    quote: passage.text.slice(selection.start, selection.end), busy: null, error: null, ruleChange: true, explanation: null, proposal: null, after: "", editing: false, answer: "",
    ask: field(explainPrompt, explainPrompt.instructions), propose: { ...field(proposePrompt, proposePrompt.instructions), comment: "", usedComment: "", fixed: proposePrompt.fixed },
  };
  const answered = { ...whyBase, explanation, ask: field(explainPrompt, explainPrompt.instructions, explainPrompt.instructions) };
  const editedText = "Explain in one short sentence why the capture kept this text.";
  const comment = "Keep the limits of a service in its connection file.";
  const noActs = new Proxy({}, { get: () => noop });
  const whyFrame = (view: object) => h("div", { className: "inspection-app" }, h("section", { className: "inspection-pane pane-why", "aria-label": "Why", style: { width: "440px" } }, h("div", { className: "pane-body" }, h("div", { className: "review-dock" }, h("aside", { className: "review-selection-panel", "aria-label": "Ask why about the selected text" }, h(whyViews.WhyColumn, { view, act: noActs }))))));
  const why = {
    ask: render("Why column, before Ask", "The real default prompt and fixed part of the server route, for the first passage of the capture. No model call.", whyFrame(whyBase)),
    empty: render("Why column, empty prompt", "The prompt field is empty in memory.", whyFrame({ ...whyBase, ask: field(explainPrompt, "  ") })),
    answered: render("Why column, after the answer", "A fixed answer in memory. The prompt of the call was the default.", whyFrame(answered)),
    edited: render("Why column, after an edited prompt", "A fixed answer in memory. The prompt of the call was edited.", whyFrame({ ...answered, ask: field(explainPrompt, editedText, editedText) })),
    proposal: render("Why column, rule proposal", "A fixed rule proposal in memory, made with an edited prompt.", whyFrame({ ...answered, propose: { ...field(proposePrompt, editedText, editedText), comment, usedComment: comment, fixed: proposePrompt.fixed }, proposal: proposalFixture, after: proposalFixture.after })),
    question: render("Why column, the model asks", "A fixed question of the model in memory.", whyFrame({ ...answered, propose: { ...field(proposePrompt, proposePrompt.instructions, proposePrompt.instructions), comment, usedComment: comment, fixed: proposePrompt.fixed }, proposal: { id: "proof-question", question: "Only in this handbook, or in every handbook?" } })),
    locked: render("Why column of a locked review", "A fixed answer in memory. A locked review allows Ask why only.", whyFrame({ ...answered, ruleChange: false })),
  };
  const textareaOf = (markup: string, name: string) => decode(markup.match(new RegExp(`<textarea[^>]*data-prompt-field="${name}"[^>]*>([\\s\\S]*?)</textarea>`))?.[1] ?? "");
  const fixedOf = (markup: string, name: string) => decode(markup.match(new RegExp(`data-fixed-part="${name}"[\\s\\S]*?<pre>([\\s\\S]*?)</pre>`))?.[1] ?? "");
  const folds = (markup: string) => buttons(markup).filter(item => has(item.attrs, "data-prompt-fold")).map(item => `${spoken(item.inner)}${attr(item.attrs, "aria-expanded") === "true" ? " (open)" : ""}`);
  const named2 = (markup: string, label: string) => buttons(markup).filter(item => spoken(item.inner).startsWith(label) || item.name === label);
  check("Before Ask: the selection, the prompt in an editable field with the reset icon, the Fixed part read only, and Ask", why.ask.includes("data-why-quote") && textareaOf(why.ask, "ask") === explainPrompt.instructions && /<label for="[^"]+">Prompt<\/label>/.test(why.ask)
    && named2(why.ask, "Reset to the default prompt").length === 1 && named2(why.ask, "Reset to the default prompt")[0]!.disabled && fixedOf(why.ask, "ask") === explainPrompt.fixed && /<summary>[\s\S]*?Fixed part<\/summary>/.test(why.ask) && named2(why.ask, "Ask").length === 1 && !named2(why.ask, "Ask")[0]!.disabled);
  check("Failure 11: the answer format is only in the Fixed part, never in the editable field", !textareaOf(why.ask, "ask").includes("Return JSON") && fixedOf(why.ask, "ask").includes("Return JSON") && !/<pre[^>]*contenteditable/.test(why.ask));
  check("Failure 12: an empty prompt turns Ask off and says why; a prompt over 8000 characters too", named2(why.empty, "Ask")[0]!.disabled && spoken(why.empty).includes("The prompt is empty.") && whyViews.promptProblem("x".repeat(8001), 8000)?.startsWith("The prompt has more than 8000 characters.") && whyViews.promptProblem("x".repeat(8000), 8000) === null);
  check("After the answer: the prompt folds to Prompt, default; then the answer, the rule, and What should change? with its own prompt form", folds(why.answered).join() === "Prompt, default" && !why.answered.includes("data-prompt-field=\"ask\"") && why.answered.includes("data-why-answer") && spoken(why.answered).includes("rules.md, keep")
    && /<label class="why-label" for="[^"]+">What should change\?<\/label>/.test(why.answered) && textareaOf(why.answered, "propose") === proposePrompt.instructions && fixedOf(why.answered, "propose") === proposePrompt.fixed && named2(why.answered, "Propose rule change")[0]?.disabled === true, folds(why.answered).join(", "));
  check("After an edited prompt, the fold says Prompt, edited", folds(why.edited).join() === "Prompt, edited");
  check("After a rule proposal: the comment, the folded prompt, the rule diff, and Save rule and rerun this capture", folds(why.proposal).join(", ") === "Prompt, default, Prompt, edited" && why.proposal.includes("data-asked") && spoken(why.proposal).includes(comment)
    && /class="why-diff-added">\+ - Keep the limits of a service in its connection file\./.test(why.proposal) && named2(why.proposal, "Save rule and rerun this capture").length === 1 && !why.proposal.includes("data-propose-form"));
  check("The question of the model: The model asks, the question, Your answer, and Send", why.question.includes("data-model-question") && spoken(why.question).includes("The model asks Only in this handbook, or in every handbook?") && /<label class="why-label" for="[^"]+">Your answer<\/label>/.test(why.question) && named2(why.question, "Send").length === 1);
  check("Failure 13: a locked review shows the answer and offers no rule change", why.locked.includes("data-why-answer") && !why.locked.includes("data-rule-change") && !spoken(why.locked).includes("What should change?") && !named2(why.locked, "Propose rule change").length);
  const allows = (status: string, superseded = false) => reviewViews.reviewAllows(status, superseded) as { ask: boolean; change: boolean };
  check("Failure 13: only an open proposal allows a rule change; every locked review allows Ask why", allows("proposed").change && allows("proposed").ask && ["accepted", "rejected", "no-change", "superseded"].every(status => allows(status).ask && !allows(status).change) && !allows("proposed", true).change && !allows("failed").ask && !allows("running").ask);
  check("The send keys show on Ask, Propose rule change, and Send, and are not read twice", [why.ask, why.answered, why.question].every(markup => /<kbd aria-hidden="true">(⌘|Ctrl) ↵<\/kbd>/.test(markup)) && /aria-keyshortcuts="Meta\+Enter Control\+Enter"/.test(why.ask));

  group = "Phase 2: the selection offsets (failure 9)";
  const offsetFiles = reviewViews.handbookReviewFiles(withStatus(changed, "proposed").capture, changed.review) as { path: string; passages: { kind: string; text: string; old: string | null; id?: string }[] }[];
  let spans = 0;
  const offsetProblems: string[] = [];
  for (const model of offsetFiles) for (const item of model.passages.filter(part => part.kind === "change" && part.text.trim())) {
    const one = renderToStaticMarkup(h(reviewViews.ReviewFileView, { model: { ...model, passages: [item], sources: [], created: false, complete: true, problem: null }, showSource: false, showContext: false, onToggleSource: noop, onToggleContext: noop }));
    const own = one.split("<details class=\"handbook-prior\"")[0]!;
    for (const found of own.matchAll(/<(span|u)\b[^>]*data-source-start="(\d+)"[^>]*>([^<]*)<\/\1>/g)) {
      spans++;
      const start = Number(found[2]), text = decode(found[3]!);
      if (item.text.slice(start, start + text.length) !== text) offsetProblems.push(`${item.id} at ${start}`);
    }
  }
  check("Every rendered text part of every change holds the exact offset of its text in the saved Markdown", spans > 0 && !offsetProblems.length, offsetProblems.slice(0, 4).join("; ") || `${spans} text parts in ${reviewChanges.length} changes`);

  // ---------- Phase 3: the other states ----------
  group = "Phase 3: the data of the cases";
  const lineages = await Promise.all(all.filter(item => (item.addition?.changed.length ?? 0) > 0).map(async item => ({ dir: item.dir, context: await post<ReviewContext>("review-context", { instance: instance.name, dir: item.dir }).catch(() => null) })));
  const rerunDir = lineages.find(item => item.context?.previous)?.dir;
  const failedExtractDir = pick(item => item.status === "failed" && item.dir !== failedDir)?.dir;
  check("The run has a rerun with changes after a rule change, and a capture whose extraction failed", !!rerunDir && !!failedExtractDir, `${relative(run, rerunDir ?? "")}, ${relative(run, failedExtractDir ?? "")}`);
  const [rerun, failedExtract] = await Promise.all([captureData(rerunDir!), captureData(failedExtractDir!)]);
  // A capture saved before 2026-11-08 kept its proposal at waiting after a failed extraction. The page showed it as running.
  const oldWaiting = withStatus(failedExtract, "waiting");
  check("A failed extraction with its proposal still at waiting shows as failed, and as running only while the lock names it", failedExtract.capture.status === "failed" && screens.capturePhase(oldWaiting.capture, false) === "failed" && screens.capturePhase(oldWaiting.capture, true) === "capturing");
  const openContext: ReviewContext = { ...rerun.context!, superseded: false, pending: undefined };
  const ruleChange = reviewViews.ruleChangeOf(rerun.context!, rerunDir!) as { target: { path: string; title: string }; before: string; after: string } | null;
  // A copy of the review of the capture with changes, with one operation that did not apply, in memory.
  const blockedReview = structuredClone(changed.review!) as AdditionReview;
  const blockedPiece = blockedReview.pieces.find(piece => piece.operations.length > 0)!;
  blockedPiece.operations[0] = { ...blockedPiece.operations[0]!, applied: false, error: "The target file changed after the capture." };
  const blocked = screens.unwritten(changed.capture.addition, blockedReview) as { count: number; reasons: string[]; lost: number };
  // The same capture as the last capture of its session, in memory: the captures after it are not in the list.
  const lastOf = (data: Data): Data => ({ ...data, session: { ...data.session, captures: data.session.captures.slice(0, data.session.captures.findIndex(item => item.dir === data.capture.dir) + 1) } });
  const failedRow: RecordItem = { ...newRow, status: "failed", previous: { dir: failedExtractDir!, status: "failed", error: failedExtract.capture.error ?? undefined } };
  const failedPreview: Preview = { ...newPreview, previous: failedRow.previous };
  const discardedRow: RecordItem = { ...newRow, status: "discarded" };
  const doneRows: RecordItem[] = [capturedRow(changed.capture.dir, "accepted"), { ...second, status: "captured", addition: { status: "rejected", changed: 0 }, previous: { dir: noChange.capture.dir, status: "stopped" } }];
  const answer = map!.answer!;
  const p3 = {
    rerun: render("Rerun, to review", "The rerun capture of the run after a rule change, with the status proposed in memory.", frame(captureScreen({ ...withStatus(rerun, "proposed"), context: openContext }), captureRoute(rerunDir!), [capturedRow(rerunDir!, "proposed"), second])),
    rerunLocked: render("Rerun, accepted", "The rerun capture of the run, with the status accepted in memory.", frame(captureScreen({ ...withStatus(rerun, "accepted", { at }), context: openContext }, { next: null }), captureRoute(rerunDir!), [capturedRow(rerunDir!, "accepted")])),
    notWritten: render("Review, a change not written", "The capture with changes, with one operation that did not apply in memory.", frame(captureScreen({ ...withStatus(changed, "proposed"), review: blockedReview }), captureRoute(changed.capture.dir), [capturedRow(changed.capture.dir, "proposed"), second])),
    notWrittenLocked: render("Locked, a change not written", "The same capture, accepted in memory.", frame(captureScreen({ ...withStatus(changed, "accepted", { at }), review: blockedReview }, { next: null }), captureRoute(changed.capture.dir), [capturedRow(changed.capture.dir, "accepted")])),
    failedOld: render("Failed extraction, an older capture", "A real capture of the run whose extraction failed. A newer capture of the session comes after it.", frame(captureScreen(failedExtract, { next: null }), captureRoute(failedExtractDir!), [capturedRow(failedExtractDir!, "failed")])),
    failedLast: render("Failed extraction, the last capture", "The same capture, as the last capture of its session in memory.", frame(captureScreen(lastOf(failedExtract), { next: null }), captureRoute(failedExtractDir!), [capturedRow(failedExtractDir!, "failed")])),
    failedSession: render("Session page of a failed session", "The run session, with its last capture failed in memory.", frame(sessionScreen({ row: failedRow, preview: failedPreview }), sessionRoute, [failedRow])),
    noPre: render("New, no Preanalyse", "The run session with no Preanalyse in memory.", frame(sessionScreen({ map: null }), sessionRoute, [newRow])),
    noPreCapture: render("Capture with no Preanalyse snapshot", "The capture with changes, with no saved snapshot in memory.", frame(captureScreen({ ...withStatus(changed, "proposed"), inspection: { ...changed.inspection, preanalyse: null, preanalyseSaved: false } }), captureRoute(changed.capture.dir), [capturedRow(changed.capture.dir, "proposed")])),
    oldPre: render("New, old Preanalyse", "The real Preanalyse of the run, out of date in memory.", frame(sessionScreen({ map: { ...map!, current: "older", changed: ["session"] } }), sessionRoute, [newRow])),
    oldEnd: render("New, Preanalyse saved with an end state", "The real Preanalyse, with the endState field of an answer saved before 2026-11-08, read by the loose reader in memory.", frame(sessionScreen({ map: { ...map!, answer: looseAnswer({ ...answer, endState: { state: "waiting", reason: "The work waits for a review.", entries: [] } }) } }), sessionRoute, [newRow])),
    emptyLists: render("New, Preanalyse lists with no item", "The real Preanalyse, with no research, one empty change, and no topic in memory.", frame(sessionScreen({ map: { ...map!, answer: { ...answer, research: [], topic: "", changes: [{ text: "  ", entries: [], kind: "decision", status: "planned" }] } } }), sessionRoute, [newRow])),
    discarded: render("Discarded session", "The run session, discarded in memory.", frame(sessionScreen({ row: discardedRow }), sessionRoute, [discardedRow])),
    allDone: render("All done", "Copies of the run session, all accepted or rejected in memory. No session is open.", frame(h(shell.SessionsEmpty, { rows: doneRows, missing: false, history: "#history", showAll: noop }), { screen: "instance", instance: instance.traces }, doneRows)),
  };
  row("Rerun", p3.rerun); row("Review, a change not written", p3.notWritten); row("Failed extraction, older capture", p3.failedOld); row("Failed extraction, last capture", p3.failedLast);
  row("Session page, failed", p3.failedSession); row("Discarded", p3.discarded);
  const pre = (markup: string) => section(markup, "<section class=\"preanalyse-section\"", "</section>");

  group = "Phase 3: the Preanalyse block (failure 18)";
  const preNew = pre(views.new);
  const lineOf = (markup: string, kind: string) => from(markup, `data-pre-line="${kind}"`, "</button>");
  const popItems = (markup: string, kind: string) => [...section(markup, `data-pre-pop="${kind}"`, "</ul>").matchAll(/<li>([\s\S]*?)<\/li>/g)].map(found => decode(found[1]!));
  const research = answer.research.filter(item => item.text.trim()), changes = answer.changes.filter(item => item.text.trim());
  check("The description shows in full, first in the block", decode(preNew.match(/<p class="preanalyse-summary">([\s\S]*?)<\/p>/)?.[1] ?? "") === answer.whatHappened && preNew.indexOf("preanalyse-summary") < preNew.indexOf("data-pre-lines"));
  const labelsOf = (markup: string) => [...markup.matchAll(/class="pre-l">(\w+)</g)].map(found => found[1]).join(", ");
  const order = labelsOf(preNew);
  check("The lines are Research, Changes, and Topic, with the labels in one column", order === "Research, Changes, Topic" && /class="pre-lines" data-pre-lines/.test(preNew), order);
  check("Research and Changes: the first item, and \"and N more\" when the list has more", spoken(lineOf(preNew, "research")) === `Research ${research[0]!.text}${research.length > 1 ? ` and ${research.length - 1} more` : ""}` && spoken(lineOf(preNew, "changes")) === `Changes ${changes[0]!.text} and ${changes.length - 1} more`, `${spoken(lineOf(preNew, "changes"))}`);
  check("A click opens only the item texts: the popover lists each text once, with no kind, state, or entry, and is closed at the start", popItems(preNew, "changes").join("|") === changes.map(item => item.text).join("|") && popItems(preNew, "research").join("|") === research.map(item => item.text).join("|")
    && /class="pre-pop" id="[^"]+" hidden=""/.test(preNew) && !section(preNew, "data-pre-pop=\"changes\"", "</ul>").includes(changes[0]!.kind) && /aria-expanded="false" aria-controls="[^"]+" data-pre-line="changes"/.test(preNew));
  check("Topic: the topic", spoken(from(preNew, "data-pre-topic", "</span>")) === answer.topic);
  // No end state: the Preanalyse gives no end state, and the block has no Status line. An
  // answer saved before it keeps its endState field, and the loose reader drops it.
  const OLD_STATES = /\b(decided|built|shipped|explored|abandoned|waiting|unclear|status)\b/i;
  const withoutAnswer = (markup: string) => [answer.whatHappened, answer.topic, ...answer.research.map(item => item.text), ...answer.changes.map(item => item.text)].filter(text => text.trim())
    .sort((one, two) => two.length - one.length).reduce((text, item) => text.split(item).join(" "), spoken(markup));
  check("The block shows no Status line and no end state word, also for an answer saved with an end state", [preNew, pre(p3.oldEnd)].every(markup => !/class="pre-l">Status</.test(markup) && !/data-pre-status|data-end-|pre-state|pre-glyph/.test(markup) && !OLD_STATES.test(withoutAnswer(markup)))
    && labelsOf(pre(p3.oldEnd)) === order && !("endState" in looseAnswer({ ...answer, endState: { state: "waiting" } })), `${labelsOf(pre(p3.oldEnd))} | ${withoutAnswer(pre(p3.oldEnd)).slice(0, 160)}`);
  // The maintainer's layout of 2026-10-31: "just the important part, no small detail helpers". The full answer stays in the AI call.
  check("The block shows no reason, kind, state, entry, or note: the full answer stays in the AI call", !preNew.includes("pre-details") && !preNew.includes(`${changes[0]!.kind} · `) && !preNew.includes("Source references") && !preNew.includes("View findings") && /aria-label="Inspect the AI call of Preanalyse"/.test(preNew));
  check("The head has Inspect AI call, and on the session page Run Preanalyse again", buttons(section(preNew, "class=\"pre-head\"", "</div>")).map(item => item.name).join(", ") === "Inspect the AI call of Preanalyse, Run Preanalyse again" && !buttons(section(pre(views.review), "class=\"pre-head\"", "</div>")).some(item => item.name === "Run Preanalyse again"));
  const empties = pre(p3.emptyLists);
  check("Failure 18: a list with no item has no line, and a list with only an empty item has none", !empties.includes("data-pre-line=\"") && !empties.includes("data-pre-pop") && !empties.includes("data-pre-topic") && !/and \d+ more/.test(empties) && !empties.includes("class=\"pre-l\"") && empties.includes("class=\"preanalyse-summary\""), labelsOf(empties));
  // The maintainer, 2026-11-08: "it shouldn't display that it's older, it's just confusing".
  check("An out of date Preanalyse shows its lines as they are, with no older word, no out of date note, and no dot on the row", !/older|out of date|changed after/i.test(spoken(pre(p3.oldPre))) && !p3.oldPre.includes("pre-older") && !p3.oldPre.includes("session-stale") && labelsOf(pre(p3.oldPre)) === order && spoken(from(pre(p3.oldPre), "data-pre-topic", "</span>")) === answer.topic, labelsOf(pre(p3.oldPre)));
  const emptyPre = section(p3.noPre, "data-pre-empty", "</div>");
  check("No Preanalyse: one quiet Run Preanalyse button in its place, and no block", buttons(emptyPre).map(item => item.name).join() === "Run Preanalyse" && !p3.noPre.includes("data-preanalyse") && !p3.noPre.includes("No Preanalyse result yet."));
  check("A capture with no Preanalyse snapshot says so, and offers no Preanalyse", p3.noPreCapture.includes("No Preanalyse snapshot was saved with this capture.") && !p3.noPreCapture.includes(">Run Preanalyse<"));

  group = "Phase 3: a failed capture (failure 19)";
  const failedView = (markup: string) => section(section(markup, "data-pane=\"proposal\"", "</section>"), "<div class=\"failed-view\"", "</div></div>");
  const errorsOf = (markup: string) => [...failedView(markup).matchAll(/<pre data-failed-error="">([\s\S]*?)<\/pre>/g)].map(found => decode(found[1]!));
  const indexError = failedCapture.capture.addition!.error!;
  check("The error is in the proposal pane, open, not in a closed part", errorsOf(views.failed).includes(indexError) && !failedView(views.failed).includes("<details") && /role="alert"/.test(failedView(views.failed)), errorsOf(views.failed).join(" | ").slice(0, 120));
  check("The Capture step has an x", /data-step="capture" data-state="failed"[^>]*><span class="step-dot" aria-hidden="true"><svg/.test(views.failed) && /data-step="capture" data-state="failed"/.test(p3.failedSession) && /data-step="capture" data-state="failed"/.test(p3.failedLast));
  check("Retry capture is in the dock of a failed fact index, of the last failed capture, and of a failed session", [views.failed, p3.failedLast, p3.failedSession].every(markup => named(dockOf(markup), "Retry capture").length === 1 && has(dockOf(markup), "data-retry")), [views.failed, p3.failedLast, p3.failedSession].map(markup => mainActions(dockOf(markup)).join("/")).join(", "));
  const extractError = failedExtract.capture.error!;
  check("A failed extraction shows its error, with the stage that stopped", errorsOf(p3.failedLast).includes(extractError) && spoken(failedView(p3.failedLast)).includes("The extraction stopped.") && errorsOf(p3.failedOld).includes(extractError));
  check("An older failed capture with a newer capture after it offers no Retry capture, and still shows its error", !has(dockOf(p3.failedOld), "data-retry") && dockOf(p3.failedOld).includes("No session to do") && errorsOf(p3.failedOld).length > 0);
  check("A failed session: the error of its last capture in the proposal pane, Retry capture and Discard in the dock, and no Capture", errorsOf(p3.failedSession).includes(extractError) && !has(dockOf(p3.failedSession), "data-capture") && named(dockOf(p3.failedSession), "Discard").length === 1
    && screens.sessionPhase(null, false, failedRow) === "failed" && modeLine(modesOf(p3.failedSession)) === lead, dockActions(dockOf(p3.failedSession)).join(", "));
  check("No Accept, Reject, or Next stepper on a failed capture", [views.failed, p3.failedLast, p3.failedOld, p3.failedSession].every(markup => !has(dockOf(markup), "data-accept") && !has(dockOf(markup), "data-reject") && !stepperOf(markup)));

  group = "Phase 3: a session that is still open";
  const openDock = dockOf(views.open);
  check("The open session has its glyph in the sidebar", /data-glyph="open"/.test(section(views.open, "<aside class=\"session-rail\"", "</aside>")));
  check("Capture is off, and the reason is next to it, with when the capture opens in its tooltip", /data-dock-note=""[^>]*><svg[\s\S]*?The session is still open\. Capture waits for its end\.<\/span><button[^>]*data-capture="(?:true)?"[^>]*disabled=""/.test(openDock) && openDock.includes(`title="${escaped(opensWhen("claude-code/2"))}"`) && !has(openDock, "data-retry"));

  group = "Phase 3: a rerun (failure 14)";
  const comparison = await post<ReviewComparison>("review-compare", { instance: instance.name, dir: rerunDir });
  const notRerun = await post("review-compare", { instance: instance.name, dir: changedDir }).then(() => "answered", (error: Error) => error.message);
  const real = (path: string) => realpathSync(path);
  const afterText = (dir: string, path: string) => existsSync(join(dir, "addition/after", path)) ? readFileSync(join(dir, "addition/after", path), "utf8") : "";
  check("Failure 14: Compare reads the previous capture of the lineage, in the same session, and not the same capture", real(comparison.previous) === real(rerun.context!.previous!) && dirname(real(comparison.previous)) === dirname(real(rerunDir!)) && real(comparison.previous) !== real(rerunDir!) && dirname(real(comparison.previous)) !== dirname(real(otherDir!)),
    `${relative(run, comparison.previous)}, ${comparison.files.length} changed files`);
  check("Failure 14: each file of the comparison holds the previous proposal and this proposal, from their own capture folders", comparison.files.every(file => file.before === afterText(comparison.previous, file.path) && file.after === afterText(rerunDir!, file.path)));
  check("Failure 14: a capture that is not a rerun has nothing to compare", notRerun !== "answered" && !views.review.includes("data-rerun-row") && !views.accepted.includes("data-rerun-row"), notRerun.slice(0, 80));
  const proposalPane = (markup: string) => section(markup, "data-pane=\"proposal\"", "</section>");
  const rerunRow = (markup: string) => section(proposalPane(markup), "<div class=\"rerun-row\"", "</div>");
  check("A rerun has one row under the proposal pane head: Rerun after a rule change, the rule that changed, and Compare with previous", [p3.rerun, p3.rerunLocked].every(markup => {
    const pane = proposalPane(markup), at = pane.indexOf("data-rerun-row");
    return at > pane.indexOf("class=\"pane-heading\"") && at < pane.indexOf("class=\"pane-body\"") && pane.split("data-rerun-row").length === 2;
  }) && spoken(rerunRow(p3.rerun)) === `Rerun after a rule change ${ruleChange?.target.path} changed Compare with previous` && /data-compare=""/.test(rerunRow(p3.rerun)) && /aria-pressed="false"/.test(rerunRow(p3.rerun)), spoken(rerunRow(p3.rerun)));
  const fileOne = rerun.capture.addition!.files[0]!.path;
  const compareReal = render("Compare with previous, the real comparison", "The answer of review-compare for the rerun of the run, for its first file.", h("div", { className: "inspection-app" }, h(reviewViews.ComparisonView, { comparison, file: fileOne })));
  const compareEdit = render("Compare with previous, a changed file", "The same previous capture, with a changed line in memory.", h("div", { className: "inspection-app" }, h(reviewViews.ComparisonView, { comparison: { previous: comparison.previous, files: [{ path: fileOne, before: "Keep the old line.\n", after: "Keep the new line.\n" }] }, file: fileOne })));
  check("Compare with previous shows the changed lines of the open file, or says that the file is the same", (comparison.files.some(file => file.path === fileOne) ? compareReal.includes("why-diff") : compareReal.includes("data-comparison-same"))
    && compareEdit.includes("- Previous proposal") && compareEdit.includes("+ This proposal") && /class="why-diff-removed">- Keep the old line\./.test(compareEdit) && /class="why-diff-added">\+ Keep the new line\./.test(compareEdit), spoken(compareReal).slice(0, 100));
  const ruleView = render("Rule change of a rerun", "The saved rule change of the run that made the rerun, as the Why column shows it.", h("div", { className: "inspection-app" }, h(reviewViews.RuleChangeView, { change: ruleChange })));
  check("The rule that changed opens its diff and its saved time", !!ruleChange && ruleView.includes(escaped(ruleChange.target.path)) && ruleView.includes("data-rule-diff") && ruleView.includes("from the review of the previous capture."));

  group = "Phase 3: replaced and removed text";
  const kinds = [...views.review.matchAll(/data-handbook-change="(\w+)"/g)].map(found => found[1]);
  const replaced = section(views.review, "data-handbook-change=\"replacement\"", "</details>");
  const removed = section(views.review, "class=\"handbook-change handbook-removal\"", "</div></div>");
  check("A replaced text folds its previous wording under the change", kinds.includes("replacement") && /<details class="handbook-prior" data-previous-wording="(?:true)?"><summary><svg[^>]*>[\s\S]*?<\/svg>Previous wording<\/summary><div class="handbook-previous">/.test(replaced), `${kinds.filter(kind => kind === "replacement").length} replacements`);
  check("A removed text is its own change, red, with the label Removed content", kinds.includes("removal") && /data-handbook-change="removal"/.test(removed) && /class="handbook-removed" role="group" aria-label="Removed content" data-removed-text=""/.test(removed), `${kinds.filter(kind => kind === "removal").length} removals`);
  check("The built CSS strikes through the previous wording and the removed text, and marks a removal with a minus", /line-through/.test(rule(".proposal-pane.handbook-previous")) && /line-through/.test(rule(".proposal-pane.handbook-removed")) && /content:(\\2212|−)/.test(rule(".proposal-pane.handbook-change.handbook-removal:before")));

  group = "Phase 3: changes not written (failure 20)";
  const notWrittenPane = proposalPane(p3.notWritten);
  // 2026-11-11: the warning is one closed line with Show why (the maintainer: "this alert is very annoying").
  const title = screens.unwrittenTitle(blocked.count, blocked.lost) as string;
  const warning = section(notWrittenPane, "<details class=\"warn-line\"", "</details>");
  check("The warning is one closed line above the document: the count, Show why, and each reason inside", notWrittenPane.indexOf("data-not-written") > 0 && notWrittenPane.indexOf("data-not-written") < notWrittenPane.indexOf("class=\"proposal-document\"") && /^<details class="warn-line" role="alert" data-not-written="">/.test(warning) && warning.includes(`<span class="warn-line-text">${title}</span>`) && warning.includes(">Show why</span>") && warning.includes("<li>The target file changed after the capture.</li>") && !warning.includes("{"), title);
  const warnDock = dockOf(p3.notWritten);
  check("The same count is next to Accept in the dock", /data-dock-warn=""><svg[\s\S]*?<\/svg>\d+ not written<\/span><button[^>]*data-reject/.test(warnDock) && warnDock.includes(`${blocked.count} not written`) && has(warnDock, "data-accept"));
  check("A locked review keeps the warning above the document, with no dock warning", proposalPane(p3.notWrittenLocked).includes("data-not-written") && !dockOf(p3.notWrittenLocked).includes("data-dock-warn") && !has(dockOf(views.review), "data-dock-warn") === (screens.unwritten(changed.capture.addition, changed.review).count === 0));

  group = "Phase 3: All done";
  const doneMain = section(p3.allDone, "<main class=\"inspection-main\"", "</main>");
  check("All done shows a check, Nothing to do, and Show all sessions", /data-all-done=""><span class="done-mark done-mark-big" aria-hidden="true"><svg/.test(doneMain) && doneMain.includes("<h1>Nothing to do</h1>") && buttons(doneMain).map(item => item.name).join() === "Show all sessions" && !doneMain.includes("Select a session"));
  check("All done: the top bar has no to do count, and the filter says 0", !navCount(p3.allDone) && todoCount(p3.allDone).join() === "0");
  const someToDo = renderToStaticMarkup(h(shell.SessionsEmpty, { rows: [newRow], missing: true, history: "#history", showAll: noop }));
  check("With a session to do, the empty main area says Select a session, and keeps the alert of a session that is not in the list", someToDo.includes("Select a session") && !someToDo.includes("Nothing to do") && someToDo.includes("The selected session is no longer in the list."));
  const noSession = renderToStaticMarkup(h(shell.SessionsEmpty, { rows: [], missing: false, history: "#history", showAll: noop }));
  check("With no session at all, the empty main area says one sentence with no inside word, and no second link to Capture history", noSession.includes("<h1>No session yet</h1><p>A session shows here when one of your agents ends it.</p>") && !noSession.includes("<a ") && !/reader/.test(noSession));

  group = "Phase 3: a discarded session";
  const discardDock = dockOf(p3.discarded);
  check("The faint glyph in the sidebar", /data-glyph="discarded"/.test(section(p3.discarded, "<aside class=\"session-rail\"", "</aside>")) && /aria-label="[^"]+, Discarded"/.test(p3.discarded));
  check("Restore in the dock, with the word Discarded, and no Capture or Discard", dockActions(discardDock).join() === "Restore" && has(discardDock, "data-restore") && /<strong class="dock-quiet">Discarded<\/strong>/.test(discardDock) && !has(discardDock, "data-capture"), dockActions(discardDock).join(", "));
  check("Faint steps, none started, and the source leads", /<ol class="step-track" aria-label="Steps, discarded" data-faint="">/.test(p3.discarded) && steps(p3.discarded) === "session:next capture:next review:next" && modeLine(modesOf(p3.discarded)) === "source focus, why hidden, proposal rail, calls rail" && screens.sessionPhase(null, false, discardedRow) === "discarded");

  group = "Phase 3: the hover link between a change and its quotes";
  const marks = [...section(views.review, "data-pane=\"source\"", "data-pane=\"why\"").matchAll(/<mark class="source-quote" data-change-at="([\d ]+)"( data-lit="")?>/g)].map(found => ({ at: found[1]!.split(" ").map(Number), lit: !!found[2] }));
  const blocks = [...views.review.matchAll(/data-change-id="[^"]+" data-change-at="(\d+)"/g)].map(found => Number(found[1]));
  check("Each change holds its place in the list, and each quote in the source holds the places of its changes", blocks.length === reviewChanges.length && blocks.every((value, index) => value === index) && marks.length > 0 && marks.every(mark => mark.at.every(value => value >= 0 && value < reviewChanges.length)),
    `${marks.length} marks for ${new Set(marks.flatMap(mark => mark.at)).size} of ${reviewChanges.length} changes`);
  check("Only the quotes of the current change are lit at the start", marks.every(mark => mark.lit === mark.at.includes(0)) && marks.some(mark => mark.lit));
  check("The built CSS lights up a quote and a change under the pointer", /background:var\(--primary-soft\)/.test(rule(".source-quote[data-lit],.source-quote[data-hot]")) && /box-shadow/.test(rule(".proposal-pane.handbook-change[data-hot]")));

  // ---------- Phase 2 of the Rules page: This handbook ----------
  // rules-save writes rules.md, so the rules actions run on copies of the state folder of tides, in a new folder of the
  // run outside its home: the reads above and the check of failure 7 see no change. Each action runs in a new worker that
  // reads GCONTEXT_DATA_DIR when it starts, so the copies are the data folder of these actions only.
  group = "Rules page: the copies of the handbook";
  const rulesViews = await server.ssrLoadModule("/src/rules-page.tsx");
  const common = await server.ssrLoadModule("/src/common.tsx");
  const rulesData = join(run, "rules-page", String(Date.now()), ".gcontext");
  const copyState = (name: string, traces = true) => { const to = join(rulesData, name); cpSync(join(run, "home/.gcontext/tides"), to, { recursive: true, filter: path => !path.endsWith("/lock") && (traces || !path.includes("/tides/traces")) }); return to; };
  const tidesState = copyState("tides"), oldState = copyState("tides-old"), brokenState = copyState("tides-broken"), freshState = copyState("tides-fresh", false);
  const captureDirs = (state: string) => readdirSync(join(state, "traces")).flatMap(session => readdirSync(join(state, "traces", session)).filter(name => /^capture-/.test(name)).map(name => join(state, "traces", session, name)))
    .filter(dir => existsSync(join(dir, "before/rules.md"))).sort();
  const tidesCaptures = captureDirs(tidesState);
  const rulesOf = (dir: string) => readFileSync(join(dir, "before/rules.md"), "utf8");
  type Units = { pieces: { line: string | null; text: string }[]; discards: { what: string; line: string | null; reason: string | null }[]; lines: { keep: { id: string }[]; ban: { id: string }[] } };
  const unitsOf = (dir: string) => JSON.parse(readFileSync(join(dir, "units.json"), "utf8")) as Units;
  // Two items that no line may count: a drop of a line that the rules of its capture did not have (failure 13), and an
  // item that code refused, with a line in it (failure 14). Real captures give a refused item no line.
  const withUnits = tidesCaptures.filter(dir => existsSync(join(dir, "units.json")));
  const olderDir = withUnits.find(dir => !/^- run-progress:/m.test(rulesOf(dir))), newerDir = withUnits.find(dir => /^- run-progress:/m.test(rulesOf(dir)));
  const NOT_HAD = "PROOF: a drop of run-progress in a capture whose rules had no run-progress line.";
  const REFUSED = "PROOF: an item that code refused.";
  if (olderDir && newerDir) {
    const older = unitsOf(olderDir), newer = unitsOf(newerDir);
    writeFileSync(join(olderDir, "units.json"), JSON.stringify({ ...older, discards: [...older.discards, { what: NOT_HAD, line: "run-progress", reason: null }] }, null, 2));
    writeFileSync(join(newerDir, "units.json"), JSON.stringify({ ...newer, discards: [...newer.discards, { what: REFUSED, line: "code-path", reason: "Refused by the gateway rules: the quote \"x\" is not in the session." }] }, null, 2));
  }
  check("The copy of tides has captures of two rules versions with units.json: one without the line run-progress, one with it", !!olderDir && !!newerDir, `${tidesCaptures.length} captures`);
  // An old rules.md: a ## Rules section, the lines in-handbook and secret of gcontext, and a Writing paragraph. The parser
  // refuses it. Its first problem, from the top: the line in-handbook.
  const OLD_RULES = readFileSync(join(tidesState, "rules.md"), "utf8").replace("## Drop\n", "## Drop\n\n- in-handbook: Knowledge the handbook already holds.\n- secret: A key or a password.\n")
    .replace("## Writing\n", "## Rules\n\nKeep the lesson of the session. How one task was done is not kept.\n\n## Writing\n")
    .replace(/## Writing\n[\s\S]*$/, "## Writing\n\nA new subject gets its own file. Never write a fact ID in the text.\n");
  const OLD_MESSAGE = "in-handbook is a line of gcontext. Remove it from rules.md.";
  writeFileSync(join(oldState, "rules.md"), OLD_RULES);
  // The captures of the first rules version of the copy tides-old saved an old form: a ## Rules section. Old captures keep
  // their before/rules.md as it was, so the versions must still read them.
  const oldCaptures = captureDirs(oldState), firstRules = oldCaptures.length ? rulesOf(oldCaptures[0]!) : "";
  const OLD_SAVED = firstRules.replace("## Writing\n", "## Rules\n\nKeep the lesson of the session.\n\n## Writing\n");
  for (const dir of oldCaptures.filter(dir => rulesOf(dir) === firstRules)) writeFileSync(join(dir, "before/rules.md"), OLD_SAVED);
  writeFileSync(join(brokenState, "rules.md"), readFileSync(join(tidesState, "rules.md"), "utf8").replace("## Drop\n", "## Drop\n\n- architecture: Again, a second line with this ID.\n"));
  // A handbook with no capture: the same rules, and no traces in the copy that the actions read.
  writeFileSync(join(freshState, "rules.md"), readFileSync(join(tidesState, "rules.md"), "utf8"));
  // Phase 3, failures 16 and 17: a copy of the handbook folder of tides next to the copies, with one more file, and a copy
  // of the state folder whose settings name that folder. The file has a heading, a table, a link inside the handbook, links
  // outside it, a link to the web, a script tag, and an HTML tag.
  const mdHandbook = join(dirname(rulesData), "handbook");
  cpSync(settings.handbook, mdHandbook, { recursive: true });
  mkdirSync(join(mdHandbook, "notes"), { recursive: true });
  const MD_PATH = "notes/markdown-proof.md";
  const MD_FIXTURE = ["# Markdown proof", "", "A file of the handbook with a table, links, and tags.", "", "## The table", "", "| Part | Where |", "| --- | --- |",
    "| Product | [the product guide](../product/index.md) |", "| Outside | [a file outside](../../outside.md) |", "| Absolute | [an absolute path](/etc/hosts.md) |",
    "| Script | [a script link](javascript:alert(1)) |", "", "A web page: [NOAA](https://tidesandcurrents.noaa.gov/).", "", "<script>window.proof = 1</script>", "",
    "Inline <b>bold tag</b> and `code`.", ""].join("\n");
  writeFileSync(join(mdHandbook, MD_PATH), MD_FIXTURE);
  const mdState = copyState("tides-md", false);
  writeFileSync(join(mdState, "settings.json"), JSON.stringify({ ...JSON.parse(readFileSync(join(mdState, "settings.json"), "utf8")), handbook: mdHandbook }, null, 2));
  const dataBefore = process.env.GCONTEXT_DATA_DIR;
  process.env.GCONTEXT_DATA_DIR = rulesData;
  const refusal = (body: object) => post("rules-save", body).then(() => "saved", (error: Error) => error.message);
  const lineDiff = (one: string, two: string) => { const a = one.split("\n"), b = two.split("\n"); return a.length === b.length ? a.flatMap((line, index) => line === b[index] ? [] : [index]) : null; };
  const tidesRules = join(tidesState, "rules.md");
  try {
    group = "Rules page: rules-view";
    const view = await post<RulesView>("rules-view", { instance: "tides" });
    const textBefore = readFileSync(tidesRules, "utf8");
    check("rules-view gives the text and the path of rules.md", view.text === textBefore && realpathSync(view.path) === realpathSync(tidesRules));
    const parts = view.parts!;
    check("rules-view gives the parsed parts: the Purpose and Agents lines, keep, ban, and Writing as lines, and nothing of the old form", !!parts && parts.purpose.startsWith("keep what a later development session") && parts.agents === "the coding agents that develop tides."
      && parts.keep.map(line => line.id).join() === "product-decision,technical-decision,architecture,connection,future-plan" && parts.ban.map(line => line.id).join() === "run-progress,code-path,run-number,general-knowledge,task-steps"
      && Object.keys(parts).sort().join() === "agents,ban,keep,purpose,writing" && parts.writing.length === 4 && parts.writing[0] === "A new subject gets its own file, with headings, lists, and tables." && view.parseError === null, parts ? `${Object.keys(parts).join(", ")}: ${parts.keep.length} keep, ${parts.ban.length} drop, ${parts.writing.length} writing` : view.parseError ?? "");
    check("rules-view gives the lines of gcontext, as gcontext-rules.md has them", JSON.stringify(view.gcontext) === JSON.stringify(GCONTEXT_LINES), view.gcontext.map(line => line.id).join(", "));
    const rootGuide = readFileSync(join(settings.handbook, "index.md"), "utf8");
    const guideFolders = [...rootGuide.matchAll(/^- \[[^\]]+\]\([^)]+\):/gm)].length;
    check("rules-view counts the folders of the root guide", view.folders === guideFolders && guideFolders > 0, `${view.folders} folders`);
    const groups = new Map<string, number>();
    for (const dir of tidesCaptures) groups.set(rulesOf(dir), (groups.get(rulesOf(dir)) ?? 0) + 1);
    check("Failure 12: one version for each rules text of the captures, each capture counted once, the current version first", view.versions.length === groups.size && view.versions.reduce((sum, item) => sum + item.captures, 0) === tidesCaptures.length
      && view.versions[0]!.current && view.versions[0]!.captures === groups.get(textBefore) && view.versions.filter(item => item.current).length === 1, view.versions.map(item => `${item.captures}${item.current ? " current" : ""}`).join(", "));
    check("A version says what changed since the version before; the oldest says The first rules", view.versions[0]!.changes.join(" ") === "Added the Drop line Run progress." && view.versions.at(-1)!.changes.join(" ") === "The first rules."
      && view.versions.at(-1)!.date === `${tidesCaptures[0]!.split("/").at(-1)!.slice("capture-".length, "capture-".length + 10)}T${tidesCaptures[0]!.split("/").at(-1)!.slice(19, 27).replace(/-/g, ":")}.000Z`, view.versions.map(item => `${item.date}: ${item.changes.join(" ")}`).join(" | "));
    const oldView = await post<RulesView>("rules-view", { instance: "tides-old" });
    check("An old rules.md: rules-view gives the message of the parser for its first problem, the text, and no parsed parts", oldView.parts === null && oldView.parseError === OLD_MESSAGE && oldView.text === OLD_RULES, oldView.parseError ?? "no error");
    check("Failure 12: rules that no capture used are a version with no capture, dated by the file", oldView.versions[0]!.current && oldView.versions[0]!.captures === 0 && oldView.versions[0]!.date === statSync(join(oldState, "rules.md")).mtime.toISOString()
      && oldView.versions.slice(1).every(item => !item.current && item.captures > 0), oldView.versions.map(item => `${item.captures}${item.current ? " current" : ""}`).join(", "));
    const oldest = oldView.versions.at(-1)!, afterOld = oldView.versions.at(-2)!;
    const oldCount = oldCaptures.filter(dir => rulesOf(dir) === OLD_SAVED).length;
    check("Old captures that saved an old form: their version shows its date, its captures, and \"An older form of the rules.\"", OLD_SAVED !== firstRules && oldCount > 0 && oldest.captures === oldCount && oldest.changes.join(" ") === "An older form of the rules."
      && oldest.date === view.versions.at(-1)!.date, oldView.versions.map(item => `${item.date} ${item.captures}: ${item.changes.join(" ")}`).join(" | "));
    check("The version after an old form that does not read says \"Changed the form of the rules.\"", !afterOld.current && afterOld.changes.join(" ") === "Changed the form of the rules.", afterOld.changes.join(" "));
    check("The current rules that do not read say so in their version, with the message of the parser", oldView.versions[0]!.changes.join(" ") === `gcontext could not read these rules: ${OLD_MESSAGE}`, oldView.versions[0]!.changes.join(" "));
    const brokenView = await post<RulesView>("rules-view", { instance: "tides-broken" });
    check("rules.md that the parser refuses: the error, and no parsed parts", brokenView.parts === null && !!brokenView.parseError?.includes("the line ID architecture is there twice") && brokenView.text.includes("Again, a second line"), brokenView.parseError ?? "no error");

    group = "Rules page: rules-examples (failures 13 and 14)";
    const examples = await post<RulesExamples>("rules-examples", { instance: "tides" });
    const lastTexts = Object.values(examples.lines).flatMap(item => item.last);
    check("rules-examples reads every capture with units.json", examples.captures === withUnits.length, `${examples.captures} captures`);
    // The counts of the test: each item of each capture whose saved lines (units.json) have its line. The saved lines are
    // the lines that the extraction got, with the lines of gcontext, so no parse of an old before/rules.md is needed.
    const counted = new Map<string, number>();
    for (const dir of withUnits) {
      const units = unitsOf(dir), had = new Set([...units.lines.keep, ...units.lines.ban].map(line => line.id));
      for (const line of [...units.pieces.map(piece => piece.line), ...units.discards.filter(item => !item.reason?.startsWith("Refused by the gateway rules")).map(item => item.line)]) if (line && had.has(line)) counted.set(line, (counted.get(line) ?? 0) + 1);
    }
    check("Failure 13: a line counts only in the captures whose rules had it", !lastTexts.includes(NOT_HAD) && (examples.lines["run-progress"]?.count ?? -1) === (counted.get("run-progress") ?? 0), `run-progress ${examples.lines["run-progress"]?.count}`);
    check("Failure 14: an item that code refused is an example of no line", !lastTexts.includes(REFUSED) && examples.lines["code-path"]?.count === counted.get("code-path"), `code-path ${examples.lines["code-path"]?.count}`);
    check("Each count is the count of its items, and each line keeps its last 3 items at most", Object.entries(examples.lines).every(([id, item]) => item.count === (counted.get(id) ?? 0) && item.last.length === Math.min(3, item.count)) && Object.keys(examples.lines).length > 0,
      Object.entries(examples.lines).map(([id, item]) => `${id} ${item.count}`).join(", "));
    check("The lines of gcontext count from the saved drop lines of the captures", examples.lines.secret !== undefined && examples.lines["data-elsewhere"] !== undefined, `secret ${examples.lines.secret?.count}`);

    group = "Rules page: the line edits (failures 10 and 11)";
    const TWIN = "# Rules of the handbook twin\n\nPurpose: test the edits.\n\n## Keep\n\n- run: A run of the product.\n- run-number: A count from one run.\n  It goes on here.\n- product: A product decision.\n\n## Drop\n\n- run-numbers: Many counts.\n\n## Writing\n\n- Write short.\n- Use lists.\n\n## After\n\nThe end.\n";
    const onlyLines = (one: string, two: string, expected: number[]) => JSON.stringify(lineDiff(one, two)) === JSON.stringify(expected);
    const runEdit = setLine(TWIN, "run", "A new text of the run.");
    check("Failure 10: a change of the line run changes that line only, not run-number", onlyLines(TWIN, runEdit, [6]) && runEdit.includes("- run: A new text of the run.\n- run-number: A count from one run.\n  It goes on here.\n"));
    const numberEdit = setLine(TWIN, "run-number", "One count.");
    check("Failure 10: a change of run-number takes its continuation line too, and keeps run and run-numbers", numberEdit === TWIN.replace("- run-number: A count from one run.\n  It goes on here.\n", "- run-number: One count.\n"));
    check("Failure 10: Remove of run removes run only; Remove of run-number removes its continuation line too", removeLine(TWIN, "run") === TWIN.replace("- run: A run of the product.\n", "") && removeLine(TWIN, "run-number") === TWIN.replace("- run-number: A count from one run.\n  It goes on here.\n", "")
      && removeLine(TWIN, "run-numbers") === TWIN.replace("- run-numbers: Many counts.\n", ""));
    check("Add puts the new line at the end of its section, after the continuation lines, and keeps every other byte", addLine(TWIN, "keep", "release-note", "A note of a release.", GCONTEXT_IDS) === TWIN.replace("- product: A product decision.\n", "- product: A product decision.\n- release-note: A note of a release.\n")
      && addLine(TWIN, "ban", "task-steps", "How one task was done.", GCONTEXT_IDS) === TWIN.replace("- run-numbers: Many counts.\n", "- run-numbers: Many counts.\n- task-steps: How one task was done.\n"));
    const badNames = ["Task-steps", "task steps", "task_steps", "-task", "task-", ""];
    const throws = (run: () => unknown) => { try { run(); return ""; } catch (error) { return (error as Error).message; } };
    check("Failure 11: a name with capitals, spaces, or other marks is refused, before any save", badNames.every(name => nameProblem(TWIN, name, GCONTEXT_IDS) === LINE_NAME && throws(() => addLine(TWIN, "keep", name, "A text.", GCONTEXT_IDS)) === LINE_NAME), LINE_NAME);
    check("A new name that is there already, or that is a line of gcontext, is refused", nameProblem(TWIN, "run", GCONTEXT_IDS) === "run is there already. Each line needs its own name." && nameProblem(TWIN, "secret", GCONTEXT_IDS) === BUILT_IN && BUILT_IN === "gcontext has this line."
      && throws(() => addLine(TWIN, "ban", "in-handbook", "A text.", GCONTEXT_IDS)) === BUILT_IN && nameProblem(TWIN, "release-note", GCONTEXT_IDS) === null);
    const firstWriting = setWriting(TWIN, 0, "Write in short sentences.");
    check("A change of a Writing rule changes its list line only, and keeps the text around it", firstWriting === TWIN.replace("- Write short.\n", "- Write in short sentences.\n") && onlyLines(TWIN, firstWriting, [17])
      && readRules(firstWriting, GCONTEXT_IDS).writingLines.join("|") === "Write in short sentences.|Use lists.");
    check("A Writing list: a change, an Add, and a Remove change one line each", onlyLines(firstWriting, setWriting(firstWriting, 1, "Use lists and tables."), [18]) && addWriting(firstWriting, "Never write a fact ID.") === firstWriting.replace("- Use lists.\n", "- Use lists.\n- Never write a fact ID.\n")
      && removeWriting(firstWriting, 0) === firstWriting.replace("- Write in short sentences.\n", "") && removeWriting(TWIN, 1) === TWIN.replace("- Use lists.\n", ""));
    check("Every edit gives rules that the parser reads, with the edited line in place", [runEdit, numberEdit, firstWriting].every(text => readRules(text, GCONTEXT_IDS).notes.length === 0) && readRules(runEdit, GCONTEXT_IDS).keep.find(line => line.id === "run")?.text === "A new text of the run."
      && readRules(numberEdit, GCONTEXT_IDS).keep.find(line => line.id === "run-number")?.text === "One count.");

    group = "Rules page: rules-save (failures 6 to 9)";
    const lineSaved = setLine(textBefore, "product-decision", "A product decision, with its reason and its date.");
    const saved = await post<RulesView>("rules-save", { instance: "tides", text: lineSaved, base: textBefore });
    const atLine = textBefore.split("\n").findIndex(line => line.startsWith("- product-decision:"));
    check("A save of one line writes rules.md with that line changed and every other line as it was", readFileSync(tidesRules, "utf8") === lineSaved && onlyLines(textBefore, lineSaved, [atLine]) && saved.text === lineSaved
      && saved.parts?.keep[0]?.text === "A product decision, with its reason and its date.");
    check("Failure 9: the save writes a new file and renames it over rules.md: no file of the save stays next to it", !readdirSync(tidesState).some(name => name.startsWith("rules.md.")), readdirSync(tidesState).filter(name => name.startsWith("rules")).join(", "));
    check("Failure 12: after the save, the current rules are a version with no capture yet, and the captures are still counted once", saved.versions[0]!.current && saved.versions[0]!.captures === 0 && saved.versions[0]!.changes.join(" ") === "Changed the text of Product decision."
      && saved.versions.reduce((sum, item) => sum + item.captures, 0) === tidesCaptures.length && saved.versions.length === view.versions.length + 1);
    const withTwins = addLine(addLine(lineSaved, "keep", "run", "A run of the product.", GCONTEXT_IDS), "keep", "release-note", "A note of a release.", GCONTEXT_IDS);
    const twinsSaved = await post<RulesView>("rules-save", { instance: "tides", text: withTwins, base: lineSaved });
    const runSaved = await post<RulesView>("rules-save", { instance: "tides", text: setLine(withTwins, "run", "A run, and only a run."), base: twinsSaved.text });
    check("Failure 10 through rules-save: a change of run changes the line run only, and the line run-number of the Drop section stays", onlyLines(withTwins, runSaved.text, [withTwins.split("\n").findIndex(line => line.startsWith("- run:"))])
      && runSaved.parts?.ban.find(line => line.id === "run-number")?.text === "A count, amount, or measure from one run." && runSaved.parts?.keep.find(line => line.id === "run")?.text === "A run, and only a run.");
    const current = readFileSync(tidesRules, "utf8");
    const lock = await takeLock(join(tidesState, "lock"), 0);
    let lockRefusal = "";
    try { lockRefusal = await refusal({ instance: "tides", text: setLine(current, "run", "Saved during a capture."), base: current }); } finally { await lock.release(); }
    check("Failure 6: a save while the lock of the handbook is held is refused, and rules.md stays as it was", lockRefusal === CAPTURE_RUNNING && CAPTURE_RUNNING === "A capture is running. Save after it ends." && readFileSync(tidesRules, "utf8") === current, lockRefusal);
    const elsewhere = current.replace("- run: A run, and only a run.", "- run: Changed in an editor.");
    writeFileSync(tidesRules, elsewhere);
    const staleRefusal = await refusal({ instance: "tides", text: setLine(current, "release-note", "A second tab saves this."), base: current });
    check("Failure 7: a save on a text that changed in another place is refused, and the other change stays", staleRefusal === CHANGED_ELSEWHERE && CHANGED_ELSEWHERE === "The rules changed in another place. Reload." && readFileSync(tidesRules, "utf8") === elsewhere, staleRefusal);
    const twiceRefusal = await refusal({ instance: "tides", text: elsewhere.replace("## Drop\n", "## Drop\n\n- architecture: Again.\n"), base: elsewhere });
    const noKeepRefusal = await refusal({ instance: "tides", text: elsewhere.replace(/## Keep\n[\s\S]*?(?=## Drop)/, "## Keep\n\n"), base: elsewhere });
    const nameRefusal = await refusal({ instance: "tides", text: elsewhere.replace("## Drop\n", "## Drop\n\n- Task Steps: How one task was done.\n"), base: elsewhere });
    check("Failure 8: a text that the parser refuses is not saved, with the message of the parser, and rules.md stays byte for byte", twiceRefusal.includes("the line ID architecture is there twice") && readFileSync(tidesRules, "utf8") === elsewhere, twiceRefusal);
    check("Failure 8: a text with no keep line is not saved: the next capture would stop", noKeepRefusal === NO_KEEP_LINE && readFileSync(tidesRules, "utf8") === elsewhere, noKeepRefusal);
    check("Failure 11: a text with a list line in Keep or Drop that is not read as a line is not saved", /^Line \d+ is not read as a line: "- Task Steps: How one task was done\."/.test(nameRefusal) && readFileSync(tidesRules, "utf8") === elsewhere, nameRefusal);
    const afterView = await post<RulesView>("rules-view", { instance: "tides" });
    const afterExamples = await post<RulesExamples>("rules-examples", { instance: "tides" });
    check("A line that no capture had has no count: the page shows new", afterExamples.lines["release-note"] === undefined && afterExamples.lines.run === undefined && afterExamples.lines["product-decision"] !== undefined);
    const freshView = await post<RulesView>("rules-view", { instance: "tides-fresh" });

    group = "Rules page: the page in the Flow layout";
    const name = "tides", handbookHref = common.routeHash({ screen: "instance", instance: instance.traces, mode: "handbook" });
    const ui = rulesViews.RULES_UI;
    const tabs = h(rulesViews.RulesTabs, { tab: "handbook", onTab: noop });
    const page = (title: string, note: string, props: Record<string, unknown>) => render(title, note, h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" },
      h(rulesViews.RulesHandbook, { name, handbookHref, view, examples: null, ui, act: noActs, capturing: false, tabs, ...props }))));
    const keepLine = parts.keep[0]!;
    const rules = {
      flow: page("Rules, This handbook", "The rules of the copy of tides, from rules-view.", {}),
      old: page("Rules, an old rules.md", "A copy of tides with a ## Rules section, the lines in-handbook and secret, and a Writing paragraph. The parser refuses it.", { view: oldView }),
      oldVersions: page("Rules, the versions of an old rules.md", "The same copy, with the versions open. Its oldest captures saved an old form.", { view: oldView, ui: { ...ui, versions: true } }),
      open: page("Rules, a line open", "A click on the first keep line, in memory. The text did not change.", { ui: { ...ui, open: `keep:${keepLine.id}`, draft: keepLine.text, initial: keepLine.text, base: view.text } }),
      changed: page("Rules, a line changed", "The same line with a changed text, in memory.", { ui: { ...ui, open: `keep:${keepLine.id}`, draft: "A product decision, with its date.", initial: keepLine.text, base: view.text } }),
      adding: page("Rules, Add a drop line", "Add of What it drops, with a name that the page refuses, in memory.", { ui: { ...ui, adding: "ban", name: "Task Steps", text: "How one task was done.", base: view.text, problem: LINE_NAME } }),
      writing: page("Rules, a Writing line open", "A click on the second line of How it writes, in memory.", { ui: { ...ui, open: "writing:1", draft: parts.writing[1], initial: parts.writing[1], base: view.text } }),
      editing: page("Rules, Edit the file", "The whole file in the field, with a skipped line, an ID there twice, a line of gcontext, a ## Rules section, and Writing text that is not a list item, in memory.", { ui: { ...ui, editing: true, base: view.text,
        file: view.text.replace("## Drop\n", "## Drop\n\n- Task Steps: How one task was done.\n- architecture: Again.\n").replace("- task-steps: How one task was done.\n", "- task-steps: How one task was done.\n- secret: A key.\n")
          .replace("## Writing\n", "## Rules\n\nKeep the lesson.\n\n## Writing\n").replace(/\n?$/, "\n\nWrite short.\n") } }),
      versions: page("Rules, the versions", "The versions after the saves of this proof, open.", { view: afterView, ui: { ...ui, versions: true } }),
      examples: page("Rules, Examples", "Examples on, after the saves of this proof, with the line Code path open.", { view: afterView, examples: afterExamples, ui: { ...ui, examples: true, open: "ban:code-path", draft: afterView.parts!.ban.find(line => line.id === "code-path")!.text, initial: afterView.parts!.ban.find(line => line.id === "code-path")!.text, base: afterView.text } }),
      running: page("Rules, a capture runs", "The lock of a capture is held, with a changed line, in memory.", { capturing: true, ui: { ...ui, open: `keep:${keepLine.id}`, draft: "A changed text.", initial: keepLine.text, base: view.text } }),
      broken: page("Rules, rules.md does not read", "A copy of tides with an ID there twice.", { view: brokenView }),
      noun: page("Rules, a Purpose line that starts with a noun", "The rules of tides with the Purpose line The brain keeps the know-how of Acme., in memory.", { view: { ...view, parts: { ...parts, purpose: "The brain keeps the know-how of Acme.", agents: "The Acme team members." } } }),
      fresh: page("Rules, a handbook with no capture", "A copy of tides with no capture.", { view: freshView }),
      agents: page("Rules, agents with switches", "The rules of tides with three agents in memory: laptop-agent with Automatic capture and Change files on, claude-app that you review, and a script that only reads.",
        { view: { ...view, agents: [{ id: "laptop-agent", label: "laptop-agent", client: "Claude Code", sends: true, automatic: true, changeFiles: true }, { id: "claude-app", label: "claude-app", client: "Chat app, connector", sends: true, changeFiles: false }, { id: "reader", label: "reader", client: "reader", sends: false, changeFiles: false }] } }),
      manual: page("Rules, agents that you review", "The rules of tides with two agents in memory, none automatic and none that changes files.",
        { view: { ...view, agents: [{ id: "laptop-agent", label: "laptop-agent", client: "Claude Code", sends: true, automatic: false, changeFiles: false }, { id: "claude-app", label: "claude-app", client: "Chat app, connector", sends: true, changeFiles: false }] } }),
    };
    const stops = [...rules.flow.matchAll(/<li class="rules-stop[^"]*" data-stop="(\w+)"[\s\S]*?<h3>([\s\S]*?)<\/h3><p>([^<]*)<\/p>/g)].map(found => `${found[1]}: ${spoken(found[2]!)}: ${decode(found[3]!)}`);
    check("The steps under the lists: A session ends, Keep or drop, How it writes, and The handbook, top to bottom, each with its line", rules.flow.indexOf("data-section=\"writing\"") < rules.flow.indexOf("data-rules-flow") && stops.join(" | ") === `session: A session ends: gcontext reads each session and takes out pieces of information. | filter: Keep or drop: Each piece is kept or dropped by the lines of What it keeps and What it drops. | writing: How it writes: The kept pieces are written into the files by the lines of How it writes. | handbook: The handbook: ${guideFolders} folders. Changes wait for your Accept.`, stops.join(" | "));
    const stopText = (markup: string, kind: string) => decode(new RegExp(`data-stop="${kind}"[\\s\\S]*?<p>([^<]*)</p>`).exec(markup)?.[1] ?? "");
    check("The Flow names the agents and how each is captured, and says Changes wait for your Accept only when no agent is automatic (viewer review, item 3)",
      stopText(rules.agents, "session") === "From laptop-agent, automatic: no review. From claude-app, you review. gcontext reads each session and takes out pieces of information."
      && stopText(rules.agents, "handbook") === `${guideFolders} folders. Sessions of laptop-agent change it with no review. laptop-agent also writes files directly. Other changes wait for your Accept.`
      && stopText(rules.manual, "session") === "From laptop-agent and claude-app, you review. gcontext reads each session and takes out pieces of information."
      && stopText(rules.manual, "handbook") === `${guideFolders} folders. Changes wait for your Accept.`,
      [stopText(rules.agents, "session"), stopText(rules.agents, "handbook"), stopText(rules.manual, "session"), stopText(rules.manual, "handbook")].join(" | "));
    check("The handbook stop links to the Handbook mode", from(rules.flow, "data-stop=\"handbook\"", "</li>").includes(`href="${escaped(handbookHref)}"`));
    const purposeOf = (markup: string) => spoken(section(markup, "<section class=\"rules-purpose\"", "</section>"));
    check("The purpose as a sentence: the name of the handbook exists to the Purpose line, then For the agents", purposeOf(rules.flow) === `tides exists to ${parts.purpose} For the coding agents that develop tides.`, purposeOf(rules.flow));
    check("Failure 15: a Purpose line that starts with a noun shows as written, under the name", purposeOf(rules.noun) === "tides The brain keeps the know-how of Acme. For the Acme team members." && !purposeOf(rules.noun).includes("exists to"), purposeOf(rules.noun));
    const sectionOf = (markup: string, kind: string) => section(markup, `<section class="rules-section" data-section="${kind}"`, "</section>");
    const headOf = (markup: string, kind: string) => spoken(section(sectionOf(markup, kind), "<header", "</header>"));
    check("What it keeps and What it drops side by side, each with its line, before How it writes", headOf(rules.flow, "keep") === "What it keeps What a session can add to the handbook." && headOf(rules.flow, "ban") === "What it drops What never goes into the handbook."
      && rules.flow.indexOf("data-section=\"keep\"") < rules.flow.indexOf("data-section=\"ban\"") && section(rules.flow, "<div class=\"rules-split\"", "data-stop=\"writing\"").includes("data-section=\"ban\""));
    const lineButtons = (markup: string, kind: string) => buttons(sectionOf(markup, kind)).filter(item => /rules-line-button/.test(attr(item.attrs, "class") ?? ""));
    check("Each line shows its name and its text, with the ID in the title", lineButtons(rules.flow, "keep").map(item => `${attr(item.attrs, "title")}=${spoken(item.inner)}`).join("|") === parts.keep.map(line => `${line.id}=${rulesViews.lineName(line.id)} ${line.text}`).join("|")
      && rulesViews.lineName("product-decision") === "Product decision", lineButtons(rules.flow, "keep").map(item => spoken(item.inner)).slice(0, 2).join("; "));
    const gcontextRows = [...sectionOf(rules.flow, "ban").matchAll(/<li class="rules-line" data-line="([^"]+)"( data-gcontext="")?/g)].map(found => `${found[1]}${found[2] ? " lock" : ""}`);
    check("The lines of gcontext come first in What it drops, with a lock that has a tooltip, and no edit", gcontextRows.slice(0, 3).join() === GCONTEXT_LINES.map(line => `gcontext:${line.id} lock`).join() && gcontextRows.slice(3).every(row => !row.endsWith("lock"))
      && GCONTEXT_LINES.every(line => { const row = from(rules.flow, `data-line="gcontext:${line.id}"`, "</li>"); return !row.includes("<button") && row.includes("lucide-lock") && row.includes(`aria-label="${rulesViews.GCONTEXT_LINE}"`) && row.includes("data-lock=\"\"") && !/<li[^>]*title=/.test(row) && row.includes(escaped(line.text)); }), gcontextRows.join(", "));
    const oldAlert = section(rules.old, "<div class=\"rules-alert\"", "</button></div>");
    check("An old rules.md shows the alert of a file that the parser refuses: its message and one primary Edit button, and no flow", /role="alert"/.test(oldAlert) && spoken(oldAlert) === `gcontext cannot read rules.md ${OLD_MESSAGE} The next capture stops until you fix it. Edit`
      && buttons(section(rules.old, "<section class=\"rules-page\"", "</section>")).filter(item => /rules-primary/.test(attr(item.attrs, "class") ?? "")).map(label).join() === "Edit" && !rules.old.includes("data-rules-flow") && !has(rules.old, "data-edit-file"), spoken(oldAlert));
    check("No page shows the parts of the old form: no Other rules box and no copy of a line of gcontext with Remove my copy", [rules.old, rules.flow].every(markup => !markup.includes("rules-other") && !markup.includes("Other rules") && !markup.includes("data-replaced") && !markup.includes("Remove my copy")));
    const oldRows = section(rules.oldVersions, "data-versions-list", "</ol>").split("<li data-version").slice(1).map(chunk => spoken(`<x${chunk}`));
    check("The versions of an old rules.md: the old form shows its date, its captures, and \"An older form of the rules.\"; the version after it, \"Changed the form of the rules.\"", oldRows.length === oldView.versions.length
      && !!oldRows.at(-1)?.endsWith(` ${oldest.captures === 1 ? "1 capture" : `${oldest.captures} captures`} An older form of the rules.`) && !!oldRows.at(-2)?.endsWith("Changed the form of the rules.") && oldRows[0]!.startsWith("Current"), oldRows.join(" | "));
    check("How it writes is always open: its lines, each a button with no name, and Add", buttons(section(rules.flow, "data-section=\"writing\"", "</section>")).map(item => spoken(item.inner)).join("|") === [...parts.writing, "Add"].join("|"));
    check("Add at the end of each list", ["keep", "ban", "writing"].every(kind => new RegExp(`data-add="${kind}"`).test(rules.flow)));
    const head = section(rules.flow, "<header class=\"rules-head\"", "</header>");
    check("The page head: Rules, the two tabs, Examples, Since the date of the current rules, and Edit the file", spoken(head).startsWith("Rules This handbook How it works Examples Since ") && spoken(head).endsWith("Edit the file") && has(head, "data-examples") && has(head, "data-versions") && has(head, "data-edit-file"), spoken(head));

    group = "Rules page: a line in place, Add, and Edit the file";
    const box = (markup: string) => section(markup, "<div class=\"rules-box\"", "</div></div>");
    const named3 = (markup: string, name: string) => buttons(markup).find(item => spoken(item.inner) === name);
    const textOf = (markup: string) => decode(markup.match(/<textarea[^>]*>([\s\S]*?)<\/textarea>/)?.[1] ?? "");
    check("A click on a line opens its text as a field in place: Save is off until the text changes, Close, Remove", textOf(box(rules.open)) === keepLine.text && named3(box(rules.open), "Save")?.disabled === true && !!named3(box(rules.open), "Close") && !!named3(box(rules.open), "Remove")
      && from(rules.open, `data-line="keep:${keepLine.id}"`, "</li>").includes("data-open"));
    check("A changed text turns Save on", named3(box(rules.changed), "Save")?.disabled === false && textOf(box(rules.changed)) === "A product decision, with its date.");
    const addBox = section(rules.adding, "<div class=\"rules-box rules-box-new\"", "</div></div>");
    check("Add opens a name field and a text field, and says why a name is refused", /<input[^>]*aria-label="The name of the line"/.test(addBox) && /<textarea[^>]*aria-label="The text of the line"/.test(addBox) && spoken(addBox).includes(LINE_NAME) && !!named3(addBox, "Save") && !!named3(addBox, "Cancel"));
    check("A Writing line opens the same way, with no name", textOf(box(rules.writing)) === parts.writing[1] && !box(rules.writing).includes("<input") && !!named3(box(rules.writing), "Remove"));
    const reads = section(rules.editing, "<aside class=\"rules-reads\"", "</aside>");
    const notesOf = (markup: string) => [...markup.matchAll(/data-read-note="(\w+)"[^>]*>([\s\S]*?)<\/p>/g)].map(found => `${found[1]}: ${spoken(found[2]!)}`);
    check("Edit the file: the whole file on the left, and what gcontext reads of it on the right", /<textarea[^>]*aria-label="rules.md"/.test(rules.editing) && textOf(section(rules.editing, "<div class=\"rules-file\"", "</div>")).includes("- Task Steps: How one task was done.")
      && ["Purpose", "What it keeps, 5", "What it drops, 5", "How it writes, 4"].every(title => spoken(reads).includes(title)) && !rules.editing.includes("data-rules-flow"), spoken(reads).slice(0, 160));
    check("What gcontext reads names a skipped line, an ID there twice, a line of gcontext, a ## Rules section, and Writing text that is not a list item", notesOf(reads).some(note => note.startsWith("twice: Line") && note.includes("architecture is there twice")) && notesOf(reads).some(note => /^skipped: Line \d+ is not read as a line: "- Task Steps/.test(note))
      && notesOf(reads).some(note => /^gcontext: Line \d+: secret is a line of gcontext\. Remove it from rules\.md\.$/.test(note)) && notesOf(reads).some(note => /^section: Line \d+: rules\.md has a ## Rules section\. Move each sentence into a line under ## Keep, ## Drop, or ## Writing\.$/.test(note))
      && notesOf(reads).some(note => /^writing: Line \d+: ## Writing has text that is not a list item\. Write each rule as - <text>\.$/.test(note)) && !spoken(reads).includes("Other rules")
      && [...reads.matchAll(/<p class="rules-read-note" data-read-note="(\w+)"( data-blocks="")?/g)].every(found => found[1] === "skipped" || !!found[2]), notesOf(reads).join(" | "));
    const fileDock = section(rules.editing, "<footer class=\"rules-dock\"", "</footer>");
    check("The dock of Edit the file: Cancel with Esc, Save with Cmd or Ctrl+S, and Save off while an ID is there twice", buttons(fileDock).map(label).join(", ") === "Cancel, Save (off)" && /aria-keyshortcuts="Escape"/.test(fileDock) && /aria-keyshortcuts="Meta\+S Control\+S"/.test(fileDock) && !/<kbd>/.test(fileDock));
    check("A capture that runs turns Save off, and says so", named3(box(rules.running), "Save")?.disabled === true && named3(box(rules.running), "Remove")?.disabled === true && spoken(box(rules.running)).includes(CAPTURE_RUNNING));
    const alert = section(rules.broken, "<div class=\"rules-alert\"", "</button></div>");
    check("rules.md that does not read: an alert with the message and one primary Edit button, and no flow", /role="alert"/.test(alert) && spoken(alert).includes("the line ID architecture is there twice") && buttons(section(rules.broken, "<section class=\"rules-page\"", "</section>")).filter(item => /rules-primary/.test(attr(item.attrs, "class") ?? "")).map(label).join() === "Edit"
      && !rules.broken.includes("data-rules-flow") && !has(rules.broken, "data-edit-file"), spoken(alert));

    group = "Rules page: the versions and Examples";
    const versionRows = section(rules.versions, "data-versions-list", "</ol>").split("<li data-version").slice(1).map(chunk => spoken(`<x${chunk}`));
    check("Since the date opens the versions: Current first with no capture yet, then each version with its captures and what changed", /aria-expanded="true"/.test(from(rules.versions, "data-versions=\"\"", "</button>")) && versionRows.length === afterView.versions.length && versionRows[0]!.startsWith("Current") && versionRows[0]!.includes("no capture yet")
      && !versionRows.some(row => row.includes("0 captures")) && versionRows.slice(1).every((row, index) => row.includes(`${afterView.versions[index + 1]!.captures} capture`)) && versionRows.at(-1)!.endsWith("The first rules."), versionRows.join(" | "));
    check("Examples is off at the start: no count on any line", !rules.flow.includes("data-count") && /data-examples=""[^>]*aria-pressed="false"|aria-pressed="false"[^>]*data-examples=""/.test(rules.flow));
    const countOf = (markup: string, key: string) => from(markup, `data-line="${key}"`, "</li>").match(/data-count="([^"]+)"/)?.[1] ?? "none";
    check("Examples on: each line shows its count, and a line with no capture under rules that had it shows new", countOf(rules.examples, "keep:architecture") === String(afterExamples.lines.architecture?.count ?? "none") && countOf(rules.examples, "keep:release-note") === "new" && countOf(rules.examples, "keep:run") === "new"
      && countOf(rules.examples, "gcontext:secret") === String(afterExamples.lines.secret?.count), ["keep:architecture", "keep:release-note", "gcontext:secret"].map(key => `${key} ${countOf(rules.examples, key)}`).join(", "));
    const items = [...section(box(rules.examples), "<ul class=\"rules-box-items\"", "</ul>").matchAll(/<li>([\s\S]*?)<\/li>/g)].map(found => decode(found[1]!));
    check("Examples on: an open line shows its last 3 items", items.length === Math.min(3, afterExamples.lines["code-path"]!.count) && items.join("|") === afterExamples.lines["code-path"]!.last.join("|") && items.length > 0, items.join(" | ").slice(0, 160));
    check("A handbook with no capture has no Examples switch", freshView.versions.every(item => !item.captures) && !has(rules.fresh, "data-examples") && has(rules.fresh, "data-versions"));

    group = "Rules page: an edit that is not saved (failure 20)";
    const changedUi = { ...ui, open: `keep:${keepLine.id}`, draft: "Changed.", initial: keepLine.text, base: view.text };
    check("An edit counts as not saved only when its text changed", !rulesViews.unsavedRules(ui) && !rulesViews.unsavedRules({ ...changedUi, draft: keepLine.text }) && rulesViews.unsavedRules(changedUi)
      && rulesViews.unsavedRules({ ...ui, editing: true, base: "a", file: "b" }) && !rulesViews.unsavedRules({ ...ui, editing: true, base: "a", file: "a" }) && rulesViews.unsavedRules({ ...ui, adding: "keep", name: "x" }) && !rulesViews.unsavedRules({ ...ui, adding: "keep" }));
    common.setLeaveQuestion("Drop the changes?");
    const asked: string[] = [];
    const stays = !common.mayLeave((question: string) => { asked.push(question); return false; }), leaves = common.mayLeave(() => true);
    common.setLeaveQuestion(null);
    check("A switch of tab or page with an edit that is not saved asks first, and No keeps the page", stays && leaves && asked.join() === "Drop the changes?" && common.mayLeave(() => false), asked.join());

    // ---------- Phase 3 of the Rules page: Markdown and How it works ----------
    group = "Markdown: a file of the handbook (failures 16 and 17)";
    const handbookViews = await server.ssrLoadModule("/src/handbook-mode.tsx");
    const mdFile = await post<HandbookText>("handbook-file", { instance: "tides-md", path: MD_PATH });
    check("The file reads through the handbook-file route of its copy", mdFile.text === MD_FIXTURE);
    const fileView = (raw: boolean) => h("div", { className: "inspection-app" }, h(handbookViews.FileView, { path: MD_PATH, text: mdFile.text, raw, onRaw: noop, traces: instance.traces, pending: [], onOpen: noop }));
    const mdRead = render("Handbook file, Read", "The file notes/markdown-proof.md of a copy of the handbook of tides, through the handbook-file route.", fileView(false));
    const mdRaw = render("Handbook file, Raw", "The same file, with Raw on, in memory.", fileView(true));
    const anchors = (markup: string) => [...markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(found => ({ href: attr(found[1]!, "href") ?? "", target: attr(found[1]!, "target"), rel: attr(found[1]!, "rel"), text: spoken(found[2]!) }));
    const fileHref = (path: string) => common.routeHash({ screen: "instance", instance: instance.traces, mode: "handbook", file: path });
    const rawOf = (markup: string, at = 0) => decode(([...markup.matchAll(/<pre class="md-raw"[^>]*>([\s\S]*?)<\/pre>/g)][at]?.[1] ?? "").replace(/<[^>]+>/g, ""));
    check("Failure 16: a script tag and an HTML tag of the file show as text, never as HTML", !/<script\b/i.test(mdRead) && !/<b>bold tag<\/b>/.test(mdRead) && mdRead.includes("&lt;script&gt;window.proof = 1&lt;/script&gt;")
      && mdRead.includes("&lt;b&gt;</span>bold tag<span class=\"md-tag\" data-md-tag=\"\">&lt;/b&gt;") && !/\son[a-z]+="/i.test(mdRead));
    check("The headings, the table, and the code of the file render as a page", /<h1>Markdown proof<\/h1>/.test(mdRead) && /<h2>The table<\/h2>/.test(mdRead) && /<table>[\s\S]*<th[^>]*>Part<\/th><th[^>]*>Where<\/th>[\s\S]*<\/table>/.test(mdRead)
      && (section(mdRead, "<tbody>", "</tbody>").match(/<tr>/g) ?? []).length === 4 && mdRead.includes("<code>code</code>"));
    const fileLinks = anchors(mdRead);
    const inside = await post<HandbookText>("handbook-file", { instance: "tides-md", path: "product/index.md" });
    check("Failure 17: a relative link opens its file in the Handbook mode, and the route reads that file", fileLinks.some(link => link.href === fileHref("product/index.md") && link.text === "the product guide")
      && inside.text === readFileSync(join(mdHandbook, "product/index.md"), "utf8"), fileLinks.map(link => link.href).join(", "));
    const outsideRead = await post("handbook-file", { instance: "tides-md", path: "../outside.md" }).then(() => "read", (error: Error) => error.message);
    const offTexts = ["a file outside", "an absolute path", "a script link"];
    check("Failure 17: a link outside the handbook, an absolute path, and a script link open no file", !fileLinks.some(link => /outside|hosts|javascript/i.test(link.href) || offTexts.includes(link.text))
      && offTexts.every(text => new RegExp(`data-md-link="none"[^>]*>${text}</span>`).test(mdRead)) && !/href="(?:javascript|\.\.|\/etc)/i.test(mdRead) && outsideRead !== "read", outsideRead);
    check("A link to the web opens in a new tab, with no opener and no referrer", fileLinks.some(link => link.href === "https://tidesandcurrents.noaa.gov/" && link.target === "_blank" && link.rel === "noopener noreferrer") && fileLinks.length === 2);
    check("Read and Raw: Raw shows the exact text of the file", rawOf(mdRaw) === MD_FIXTURE && !mdRaw.includes("<table>") && /aria-pressed="true"[^>]*>Raw</.test(mdRaw) && /aria-pressed="true"[^>]*>Read</.test(mdRead) && !mdRead.includes("md-raw"));

    group = "Markdown: the rule texts of the Rules page";
    const mdParts = { ...parts, purpose: "keep what `tides` needs, **and why**.", keep: [{ id: "product-decision", text: "A decision about `index.md`, with <i>its</i> reason." }, ...parts.keep.slice(1)], writing: ["Use `code` for a path.", ...parts.writing.slice(1)] };
    const mdPage = page("Rules, Markdown in the rule texts", "The rules of tides with Markdown and a tag in a line, the purpose, and a Writing line, in memory.", { view: { ...view, parts: mdParts } });
    const mdLine = from(mdPage, "data-line=\"keep:product-decision\"", "</li>"), mdPurpose = section(mdPage, "<section class=\"rules-purpose\"", "</section>");
    check("A line text, the purpose, and a Writing line show their Markdown inline, and a tag shows as text", mdLine.includes("<code>index.md</code>") && mdLine.includes("&lt;i&gt;</span>its<span class=\"md-tag\" data-md-tag=\"\">&lt;/i&gt;") && !mdLine.includes("<i>")
      && mdPurpose.includes("<code>tides</code>") && mdPurpose.includes("<strong>and why</strong>") && section(mdPage, "data-section=\"writing\"", "</section>").includes("<code>code</code>"));

    group = "How it works: the loop";
    const loopViews = await server.ssrLoadModule("/src/how-it-works.tsx");
    const stepFile = await server.ssrLoadModule("/src/how-it-works-steps.ts");
    type LoopStep = { id: string; name: string; does: string; reads: [string, string?][]; result: string[]; calls: string[]; call?: boolean; doc?: { text: { id: string; file: string } } };
    const texts = await post<TextsView>("gcontext-texts");
    const byId = Object.fromEntries(texts.entries.map(entry => [entry.id, entry]));
    const loopRules = await post<RulesView>("rules-view", { instance: "tides" });
    const rootGuideText = (await post<HandbookText>("handbook-file", { instance: "tides", path: "index.md" })).text;
    const stamp = (dir: string) => basename(dir).match(/\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d/)?.[0] ?? "";
    const newestCapture = [...tidesCaptures].sort((a, b) => stamp(a).localeCompare(stamp(b)) || a.localeCompare(b)).at(-1)!;
    check("rules-view names the newest capture that read rules, for Last call", !!loopRules.last && realpathSync(loopRules.last) === realpathSync(newestCapture), relative(run, loopRules.last ?? ""));
    const lastHref = common.routeHash({ screen: "capture", instance: instance.traces, dir: loopRules.last!, step: null, piece: null });
    const loopData = (reader: string, extra: Record<string, unknown> = {}) => ({ name: "tides", handbook: settings.handbook, traces: instance.traces, reader, texts: byId, rules: loopRules, rulesError: null, guide: rootGuideText, last: lastHref, ...extra });
    type LoopUi = { step: string; raw: boolean; review: string; open: Set<string>; closed: Set<string>; also: Set<string> };
    const loopUi = loopViews.LOOP_UI as LoopUi;
    const loopRender = (data: object, ui: LoopUi) => renderToStaticMarkup(h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" }, h(loopViews.HowItWorksView, { data, ui, act: noActs }))));
    // Every part and every Also row open: the closed marks and rows of a render open, until none is closed.
    const allOpen = (data: object, ui: LoopUi) => {
      let state = ui, markup = loopRender(data, state);
      for (let round = 0; round < 12; round++) {
        const closed = buttons(markup).filter(item => attr(item.attrs, "aria-expanded") === "false");
        const parts = closed.flatMap(item => attr(item.attrs, "data-slot") ?? []), rows = closed.flatMap(item => attr(item.attrs, "data-also") ?? []);
        if (!parts.length && !rows.length) break;
        state = { ...state, open: new Set([...state.open, ...parts]), also: new Set([...state.also, ...rows]) };
        markup = loopRender(data, state);
      }
      return markup;
    };
    const nodes = (markup: string) => [...markup.matchAll(/<button\b[^>]*class="loop-node"[^>]*>/g)].map(found => ({ id: attr(found[0], "data-node"), yours: has(found[0], "data-yours"), optional: has(found[0], "data-optional"), pressed: attr(found[0], "aria-pressed") === "true" }));
    const first = render("Rules, How it works", "The tab How it works of tides, with the reader claude-code. The texts come from gcontext-texts, the rules from rules-view of a copy of tides, and the root guide from handbook-file.", h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" }, h(loopViews.HowItWorksView, { data: loopData("claude-code"), ui: loopUi, act: noActs }))));
    check("The loop: Setup apart, then Load, Session, Preanalyse, Extraction, Proposal, Review, and Fact index", nodes(first).map(item => item.id).join() === "setup,load,session,preanalyse,extraction,proposal,review,index"
      && section(first, "<div class=\"loop-once\"", "</div>").includes("data-node=\"setup\"") && !section(first, "<div class=\"loop-steps\"", "<div class=\"loop-legend\"").includes("data-node=\"setup\""), nodes(first).map(item => item.id).join());
    const captureGroup = section(first, "<div class=\"loop-capture\"", "</div>");
    check("Extraction and Proposal are under one bracket, Capture, and a return line under the steps says the next session", spoken(captureGroup).startsWith("Capture") && captureGroup.includes("data-node=\"extraction\"") && captureGroup.includes("data-node=\"proposal\"")
      && !captureGroup.includes("data-node=\"review\"") && spoken(section(first, "<span class=\"loop-back\"", "</span></span>")).includes("the next session"));
    check("A dot marks the steps that read your rules, Load, Extraction, and Proposal, and Preanalyse is optional", ["claude-code", "package"].every(reader => { const list = nodes(loopRender(loopData(reader), loopUi)); return list.filter(item => item.yours).map(item => item.id).join() === "load,extraction,proposal" && list.filter(item => item.optional).map(item => item.id).join() === "preanalyse"; })
      && spoken(section(first, "<div class=\"loop-legend\"", "</div>")) === "reads your rules optional");
    check("Extraction is the first open step", loopUi.step === "extraction" && nodes(first).filter(item => item.pressed).map(item => item.id).join() === "extraction" && first.includes("data-step-detail=\"extraction\""));

    group = "How it works: the steps";
    const stepProblems: string[] = [];
    const lastLinks: string[] = [];
    for (const reader of ["claude-code", "package"]) for (const step of stepFile.stepsFor(reader) as LoopStep[]) {
      const read = loopRender(loopData(reader), { ...loopUi, step: step.id }), raw = loopRender(loopData(reader), { ...loopUi, step: step.id, raw: true });
      const side = section(read, "<aside class=\"loop-side\"", "</aside>"), said = spoken(side);
      if (!side.includes(`<h2>${escaped(step.name)}</h2>`) || !said.includes(step.does)) stepProblems.push(`${reader} ${step.id}: name or what it does`);
      if (!/<h3>Reads<\/h3>[\s\S]*<h3>Result<\/h3>/.test(side) || /Gives/.test(side)) stepProblems.push(`${reader} ${step.id}: Reads and Result`);
      if (![...step.reads.map(item => item[0]), ...step.result, ...step.calls].every(text => said.includes(text))) stepProblems.push(`${reader} ${step.id}: a line of Reads, Result, or the calls`);
      if (step.id === "review") continue;
      const file = step.doc!.text.file;
      if (!read.includes(`<article class="loop-doc" data-doc="${file}"`) || rawOf(raw) !== readFileSync(join(repo, file), "utf8")) stepProblems.push(`${reader} ${step.id}: the prompt ${file}`);
      if (has(read, "data-last-call") !== !!step.call) stepProblems.push(`${reader} ${step.id}: Last call`);
      if (step.call) lastLinks.push(attr(from(read, "data-last-call", ">"), "href") ?? "");
    }
    check("Each step shows its name, what it does, Reads, Result, the calls, and its prompt, as Read and as the exact text in Raw", !stepProblems.length, stepProblems.slice(0, 6).join("; ") || "8 steps for 2 readers");
    check("Last call shows only for the steps with a model call, and opens the newest capture of the handbook", lastLinks.length === 8 && lastLinks.every(href => href === lastHref), lastHref);
    const sessionSide = spoken(section(loopRender(loopData("claude-code"), { ...loopUi, step: "session" }), "<div class=\"loop-calls\"", "</div>"));
    check("The Session step says only No model call.", sessionSide === "No model call.", sessionSide);
    const reviewRender = (doc: string) => loopRender(loopData("claude-code"), { ...loopUi, step: "review", review: doc });
    const explain = reviewRender("explain"), propose = reviewRender("propose");
    const reviewFiles = (markup: string) => [...markup.matchAll(/data-(?:doc|file)="([^"]+)"/g)].map(found => found[1]).join();
    check("Review has two prompts, Ask why and Rule change, each with its fixed part under a lock, and the line You edit this part before each call.", ["Ask why", "Rule change"].every(title => buttons(explain).some(item => spoken(item.inner) === title && has(item.attrs, "data-review")))
      && [explain, propose].every(markup => spoken(markup).includes("You edit this part before each call.") && /data-fixed=""[^>]*><h4><svg[^>]*lucide-lock[\s\S]*?Fixed part<\/h4>/.test(markup))
      && reviewFiles(explain) === "src/gateway/review/explain.md,src/gateway/review/explain-fixed.md" && reviewFiles(propose) === "src/gateway/review/propose.md,src/gateway/review/propose-fixed.md",
      `${reviewFiles(explain)} | ${reviewFiles(propose)}`);
    check("The reader decides Load and Session: the start text and the record for claude-code, the load block and the package for package", ["claude-code", "package"].every(reader => {
      const doc = (step: string) => loopRender(loopData(reader), { ...loopUi, step }).match(/data-doc="([^"]+)"/)?.[1];
      return reader === "package" ? doc("load") === "src/cli/load-block.md" && doc("session") === "src/readers/package/about.md" : doc("load") === "src/readers/claude-code/load/context.md" && doc("session") === "src/readers/claude-code/conversation-about.md";
    }) && !loopRender(loopData("package"), { ...loopUi, step: "load" }).includes("guard.md"));

    group = "How it works: your rules in the prompts";
    const fillOf = (markup: string, key: string, end = "</ul>") => from(markup, `data-fill="${key}"`, end);
    const keepFill = fillOf(first, "extraction:input:keep");
    const idsOf = (html: string) => [...html.matchAll(/<li\b[^>]*>(?:<svg[\s\S]*?<\/svg>)?<b>([^<]+)<\/b>/g)].map(found => decode(found[1]!));
    check("The Extraction shows the Keep lines of the rules in place, open, in their order", idsOf(keepFill).join() === loopRules.parts!.keep.map(line => line.id).join() && loopRules.parts!.keep.every(line => keepFill.includes(escaped(line.text)))
      && keepFill.includes("release-note"), idsOf(keepFill).join(", "));
    check("The ban field: the lines of gcontext first, each with a lock, then the Drop lines", idsOf(fillOf(first, "extraction:input:ban")).join() === [...GCONTEXT_IDS, ...loopRules.parts!.ban.map(line => line.id)].join()
      && (fillOf(first, "extraction:input:ban").match(/lucide-lock/g) ?? []).length === GCONTEXT_IDS.size, idsOf(fillOf(first, "extraction:input:ban")).join(", "));
    const briefFill = fillOf(first, "extraction:input:brief", "data-fill=\"extraction:input:keep\"");
    check("The brief field shows your rules without Writing", briefFill.includes(escaped(loopRules.parts!.purpose)) && briefFill.includes("<h2>Keep</h2>") && !briefFill.includes(escaped(loopRules.parts!.writing[0]!)));
    const slotState = (markup: string, key: string) => attr(from(markup, `data-slot="${key}"`, ">"), "aria-expanded");
    check("Your rules show open in place, and a part of gcontext shows closed", ["extraction:input:brief", "extraction:input:keep", "extraction:input:ban", "extraction:input:index"].every(key => slotState(first, key) === "true")
      && ["extraction:about", "extraction:gcontext-rules"].every(key => slotState(first, key) === "false") && !first.includes("data-fill=\"extraction:about\""));
    const jumps = buttons(section(first, "<aside class=\"loop-side\"", "</aside>")).flatMap(item => attr(item.attrs, "data-jump") ?? []);
    check("Each Reads line of your rules is a button that points at its blank in the prompt", jumps.join() === "extraction:input:brief,extraction:input:index" && jumps.every(key => first.includes(`data-fill="${key}"`))
      && /<li data-yours="">[\s\S]*?<button type="button" data-jump="extraction:input:brief">Purpose, Keep, Drop, Rules<\/button>/.test(first));
    const ruled = loopRender(loopData("claude-code"), { ...loopUi, open: new Set(["extraction:gcontext-rules"]) });
    check("The blank {{gcontext-rules}} shows the sentences of gcontext-rules.md, from their file", spoken(from(first, "data-slot=\"extraction:gcontext-rules\"", "</button>")) === "The rules of gcontext"
      && fillOf(ruled, "extraction:gcontext-rules", "</p>").includes(escaped(GCONTEXT_SENTENCES)) && /data-fill="extraction:gcontext-rules"[^>]*data-file="src\/gateway\/extraction\/gcontext-rules.md"/.test(ruled));
    const loadRender = loopRender(loopData("claude-code"), { ...loopUi, step: "load" });
    const guideFill = from(loadRender, "data-fill=\"load:snippets\"", "</div></div>");
    check("The Load step shows your root guide open, and its links open the files in the Handbook mode", guideFill.includes(`href="${escaped(fileHref("product/index.md"))}"`) && guideFill.includes("<h1>tides handbook</h1>")
      && /<span class="slot" data-kind="value"[^>]*>tides<\/span>/.test(loadRender));

    group = "How it works: blanks and files (failures 18 and 19)";
    const CODE_BLANK = /\{\{[A-Za-z0-9_-]+\}\}/;
    const outsideCode = (markup: string) => markup.replace(/<code\b[^>]*>[\s\S]*?<\/code>/g, "");
    const shown = new Map<string, Set<string>>();
    const blankProblems: string[] = [];
    let marks = 0;
    for (const reader of ["claude-code", "package"]) {
      const files = new Set<string>();
      for (const step of stepFile.stepsFor(reader) as LoopStep[]) for (const review of step.id === "review" ? ["explain", "propose"] : ["explain"]) {
        const markup = allOpen(loopData(reader), { ...loopUi, step: step.id, review });
        for (const found of markup.matchAll(/data-(?:doc|file)="([^"]+)"/g)) files.add(found[1]!);
        marks += (markup.match(/class="slot"/g) ?? []).length;
        if (CODE_BLANK.test(markup) || outsideCode(markup).includes("{{")) blankProblems.push(`${reader} ${step.id}: ${(markup.match(/.{60}\{\{.{30}/)?.[0] ?? "")}`);
        if (markup.includes("md-raw")) blankProblems.push(`${reader} ${step.id}: Raw in Read`);
      }
      shown.set(reader, files);
    }
    check("Failure 18: with every part and every Also row open, no blank shows as raw {{…}} outside Raw, and each shows as a mark or its value", !blankProblems.length && marks > 100, blankProblems.slice(0, 4).join("; ") || `${marks} marks`);
    const unknownText = `${byId["extraction-prompt"]!.text}\n\n{{proof-unknown}}\n\nA line with {{proof-inline}} in it.\n`;
    const unknown = loopRender(loopData("claude-code", { texts: { ...byId, "extraction-prompt": { ...byId["extraction-prompt"]!, text: unknownText } } }), loopUi);
    const setupOpen = allOpen(loopData("claude-code"), { ...loopUi, step: "setup" });
    check("Failure 18: a blank that the viewer does not know shows as a mark with its raw name", /<span class="slot" data-kind="data" data-unknown=""[^>]*>proof-unknown<\/span>/.test(unknown) && /<span class="slot" data-kind="data" data-unknown=""[^>]*>proof-inline<\/span>/.test(unknown)
      && !unknown.includes("{{proof") && /data-unknown=""[^>]*>one sentence: what the project is<\/span>/.test(setupOpen));
    const COMMON = ["templates/rules.md", "templates/handbook/index.md", "skills/gcontext-seed/SKILL.md", "src/gateway/preanalyse/prompt.md", "src/gateway/preanalyse/context.md",
      "src/gateway/extraction/prompt.md", "src/gateway/extraction/gcontext-rules.md", "src/gateway/extraction/correction.md", "src/gateway/extraction/context.md", "src/models/json-schema.md", "src/models/json-retry.md",
      "src/gateway/proposal/addition-group.md", "src/gateway/facts/addition-intro.md", "src/gateway/proposal/addition-group-answer.md", "src/gateway/proposal/addition-operations.md",
      "src/gateway/proposal/addition-operation-fact.md", "src/gateway/proposal/addition-operation-file-facts.md", "src/gateway/proposal/addition-ask.md", "src/gateway/proposal/addition-asked-files.md",
      "src/gateway/proposal/addition-contribution.md", "src/gateway/review/explain.md", "src/gateway/review/explain-fixed.md", "src/gateway/review/propose.md", "src/gateway/review/propose-fixed.md",
      "src/gateway/facts/build.md", "src/gateway/facts/build-lines.md", "src/cli/load-block.md", "src/cli/load-setup.md"];
    // claude-code: the start hook (native.ts) fills context.md and setup.md, the guard gives guard.md, init writes the
    // AGENTS.md block, and the reader gives conversation-about.md, or about.md for a capture of the old cut reader.
    // package: init writes the load block into CLAUDE.md and AGENTS.md (init.ts), and the reader gives package/about.md.
    const EXPECTED: Record<string, string[]> = {
      "claude-code": [...COMMON, "src/readers/claude-code/load/context.md", "src/readers/claude-code/load/setup.md", "src/readers/claude-code/load/guard.md", "src/readers/claude-code/conversation-about.md", "src/readers/claude-code/about.md"],
      package: [...COMMON, "src/readers/package/about.md"],
    };
    const same = (a: Iterable<string>, b: Iterable<string>) => [...new Set(a)].sort().join("\n") === [...new Set(b)].sort().join("\n");
    const missingOf = (reader: string) => `missing ${EXPECTED[reader]!.filter(file => !shown.get(reader)!.has(file)).join(", ") || "none"}, extra ${[...shown.get(reader)!].filter(file => !EXPECTED[reader]!.includes(file)).join(", ") || "none"}`;
    for (const reader of ["claude-code", "package"]) {
      check(`Failure 19: for the reader ${reader}, How it works shows each file that a call reads, and no other`, same(shown.get(reader)!, EXPECTED[reader]!) && same((stepFile.shownTexts(reader) as { file: string }[]).map(text => text.file), EXPECTED[reader]!), missingOf(reader));
    }
    // The prompt files that the code of src/ loads: promptFile, readFileSync of a URL, and prompt() of operations.ts.
    const tsOf = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? tsOf(join(dir, entry.name)) : entry.name.endsWith(".ts") ? [join(dir, entry.name)] : []);
    const loaders = new Map<string, string[]>();
    for (const file of tsOf(join(repo, "src"))) {
      const source = readFileSync(file, "utf8");
      const names = [...source.matchAll(/new URL\(\s*["'`](\.{0,2}\/?[\w./-]+\.md)["'`]\s*,\s*import\.meta\.url\s*\)/g), ...source.matchAll(/\bprompt\(\s*"([\w.-]+\.md)"\s*\)/g)].map(found => found[1]!);
      for (const name of names) { const path = relative(repo, resolve(dirname(file), name)); loaders.set(path, [...(loaders.get(path) ?? []), relative(repo, file)]); }
    }
    const NO_CALL = ["src/gateway/proposal/addition-intro-whole.md", "src/gateway/proposal/addition-group-answer-sentences.md", "src/gateway/proposal/addition-verdicts.md", "src/gateway/proposal/addition-sentences.md", "src/readers/claude-code/load/focus.md"];
    // The texts of the door of gcontext serve: the start text of the load preset and the MCP tool descriptions. The agent
    // on another machine reads them, not a model call of gcontext. How it works does not show the door yet (handbook/agents/door/index.md).
    const DOOR = ["clients/claude-code/prompts/index-at-start.md", "src/gateway/server/mcp-list.md", "src/gateway/server/mcp-read.md", "src/gateway/server/mcp-search.md"];
    const shownAll = new Set([...shown.values()].flatMap(files => [...files]));
    const uncovered = [...loaders.keys()].filter(file => !shownAll.has(file) && !NO_CALL.includes(file) && !DOOR.includes(file));
    check("Failure 19: each prompt file that the code of src/ loads shows for a reader, or is one of the files that no call reads", loaders.size > 30 && ["src/gateway/extraction/prompt.md", "src/gateway/proposal/addition-group.md", "src/cli/load-setup.md"].every(file => loaders.has(file))
      && !uncovered.length && NO_CALL.every(file => loaders.has(file) && !shownAll.has(file)), uncovered.join(", ") || `${loaders.size} files loaded by the code`);
    // Why no call reads them: the calls pass the intro of facts/addition-intro.md, no call of groupAddition turns on the
    // sentences check, and only the read status for the user reads focus.md.
    const code = (path: string) => readFileSync(join(repo, path), "utf8");
    const builders = tsOf(join(repo, "src")).filter(file => !file.endsWith("proposal/operations.ts")).flatMap(file => [...code(relative(repo, file)).matchAll(/\b(?:groupPrompt|sentencesPrompt|operationsPrompt)\(([^\n]*)/g)].map(found => ({ file: relative(repo, file), args: found[1]! })));
    const additions = tsOf(join(repo, "src")).flatMap(file => [...code(relative(repo, file)).matchAll(/\bgroupAddition\((\{[^}]*\})/g)].map(found => found[1]!));
    check("The files that no call reads: each call passes the intro of facts/addition-intro.md, no capture turns on the sentences check, and focus.md is the status heading for the user",
      builders.length >= 4 && builders.every(item => item.args.includes(", INTRO, input.writing")) && /import \{[^}]*\bINTRO\b[^}]*\} from "\.\.\/facts\/embeddings\.js"/.test(code("src/gateway/proposal/group.ts"))
      && /export const INTRO = promptFile\(new URL\("\.\/addition-intro\.md"/.test(code("src/gateway/facts/embeddings.ts")) && additions.length >= 1 && additions.every(args => !args.includes("sentences"))
      && /const verdictsOn = input\.sentences \?\? false;/.test(code("src/gateway/proposal/group.ts")) && (loaders.get("src/readers/claude-code/load/focus.md") ?? []).join() === "src/readers/claude-code/load/focus-status.ts",
      `${builders.length} prompt builders called, ${additions.length} calls of groupAddition`);
    const namedTexts = (stepFile.shownTexts("claude-code") as { id: string; file: string }[]).concat(stepFile.shownTexts("package"));
    const wrongTexts = namedTexts.filter(item => byId[item.id]?.path !== join(repo, item.file) || byId[item.id]?.text !== readFileSync(join(repo, item.file), "utf8")).map(item => item.file);
    check("Each text of How it works comes from its file, through gcontext-texts", !wrongTexts.length && namedTexts.length > 30, wrongTexts.join(", "));

    group = "How it works: the Rules page";
    const loopTabs = renderToStaticMarkup(h(rulesViews.RulesTabs, { tab: "loop", onTab: noop }));
    check("The tab How it works takes the place of Shared prompts", spoken(loopTabs) === "This handbook How it works" && /aria-pressed="true"[^>]*>How it works</.test(loopTabs) && !code("viewer/src/rules-page.tsx").includes("Shared prompts") && !code("viewer/src/rules-page.tsx").includes("SharedPrompts"));
    for (const step of ["setup", "load", "session", "preanalyse", "proposal", "index"]) render(`Rules, How it works, ${step}`, `The step ${step} of tides, reader claude-code.`, h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" }, h(loopViews.HowItWorksView, { data: loopData("claude-code"), ui: { ...loopUi, step }, act: noActs }))));
    render("Rules, How it works, review", "The step Review of tides, with the tab Rule change.", h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" }, h(loopViews.HowItWorksView, { data: loopData("claude-code"), ui: { ...loopUi, step: "review", review: "propose" }, act: noActs }))));
    render("Rules, How it works, Proposal with every part open", "The step Proposal of tides, with every blank and every Also row open, in memory.", h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" }, h("div", { dangerouslySetInnerHTML: { __html: allOpen(loopData("claude-code"), { ...loopUi, step: "proposal" }) } }))));
    render("Rules, How it works, Load of a package handbook", "The step Load with the reader package, in memory.", h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" }, h(loopViews.HowItWorksView, { data: loopData("package"), ui: { ...loopUi, step: "load" }, act: noActs }))));
    render("Rules, How it works, Raw", "The step Extraction with Raw on, in memory.", h("div", { className: "inspection-app" }, h("main", { className: "inspect-secondary" }, h(loopViews.HowItWorksView, { data: loopData("claude-code"), ui: { ...loopUi, raw: true }, act: noActs }))));
  } finally { process.env.GCONTEXT_DATA_DIR = dataBefore; }

  group = "Failure 21: keyboard access and labels";
  const problems: string[] = [];
  let controls = 0;
  for (const scene of scenes) {
    controls += buttons(scene.markup).length + [...scene.markup.matchAll(/<(a|input|textarea|select)\b|role="separator"/g)].length;
    for (const item of buttons(scene.markup)) if (!item.name) problems.push(`${scene.title}: a button has no name: ${item.attrs.slice(0, 80)}`);
    for (const found of scene.markup.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)) { if (!attr(found[1]!, "href")) problems.push(`${scene.title}: a link has no href`); if (!(attr(found[1]!, "aria-label") ?? spoken(found[2]!))) problems.push(`${scene.title}: a link has no name`); }
    for (const found of scene.markup.matchAll(/<(input|textarea|select)\b([^>]*)>/g)) { const id = attr(found[2]!, "id"); if (!attr(found[2]!, "aria-label") && !attr(found[2]!, "aria-labelledby") && !(id && scene.markup.includes(`for="${id}"`))) problems.push(`${scene.title}: a ${found[1]} has no label`); }
    for (const found of scene.markup.matchAll(/<[a-z]+\b([^>]*role="separator"[^>]*)>/g)) if (attr(found[1]!, "tabindex") !== "0" || !attr(found[1]!, "aria-label")) problems.push(`${scene.title}: a resize border has no keyboard access or no label`);
    for (const found of scene.markup.matchAll(/tabindex="(-?\d+)"/g)) if (Number(found[1]) > 0) problems.push(`${scene.title}: a positive tabindex`);
    for (const found of scene.markup.matchAll(/<(div|span|li|section)\b[^>]*role="button"/g)) problems.push(`${scene.title}: a ${found[1]} acts as a button`);
  }
  check("Every button, link, field, and resize border in every rendered state has a name and keyboard access", !problems.length, problems.slice(0, 6).join("; ") || `${controls} controls in ${scenes.length} renders`);
  check("The keys of the dock are announced, and the key hints are not read twice", /data-accept[^>]*aria-keyshortcuts="A"/.test(dock.review) && !/<kbd>/.test(Object.values(dock).join("")) && named(dock.review, "Accept").length === 1);

  const after = listing(home);
  group = "Failure 7: reads make no model call";
  check("Reading the pages, the session, the captures, and the calls, and rendering every state, writes no file in the run home", after.join("\n") === before.join("\n"), after.length === before.length ? `${after.length} files, none changed` : `${before.length} files before, ${after.length} after`);
  check("The call keys of the run did not change", readFileSync(join(run, "keys.txt"), "utf8") === keys);

  const artifact = join(repo, "tests/e2e/artifacts/viewer-render.html");
  const proof = `<style>body{margin:0;background:#0d0e0f}.proof-note{padding:10px 20px;background:#302e23;color:#e5ca7b;font:13px/1.5 system-ui}.proof-note strong{color:#f3e3a9}.proof-scene{margin:0 0 40px}.proof-scene .inspection-app{min-height:0}.proof-scene .inspect-workspace{height:820px}</style>`;
  writeFileSync(artifact, scrub(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Viewer render proof</title><style>${css}</style>${proof}<body><div class="proof-note">Static renders from fixed-answer E2E data. Controls do not run in this file.</div>${scenes.map(scene => `<section class="proof-scene"><div class="proof-note"><strong>${scene.title}.</strong> ${scene.note}</div>${scene.markup}</section>`).join("")}</body></html>`));
} catch (error) { failure = error instanceof Error ? error.stack ?? error.message : String(error); }
finally {
  await server.close();
  const failed = results.filter(item => !item.pass);
  if (failed.length || failure) process.exitCode = 1;
  const groups = [...new Set(results.map(item => item.group))];
  const lines = ["# Viewer inspection proof", "", "Repeat:", "", "```text", "npm run build -w viewer", "npm run e2e -- --stub", "node --import tsx tests/e2e/viewer-inspection.ts", "```", "",
    "The proof reads the real HTTP routes and renders the production React components. It uses an isolated quickstart run with fixed answers. Some states change the status of a saved capture in memory only. The text of each state says which.", "",
    `Run: \`${relative(repo, run)}\`.`, "",
    "## The states", "", "| State | Main action | Dock buttons | Pane modes | Step track |", "| --- | --- | --- | --- | --- |", ...table, "", "(off): the button is disabled in this render. Accept and Reject stay off until the page reads the review context and the queue state. A static render does not run these reads.", "",
    ...groups.flatMap(name => [`## ${name}`, "", ...results.filter(item => item.group === name).map(item => `- ${item.pass ? "PASS" : "FAIL"}: ${item.name}.${item.detail ? ` (${item.detail})` : ""}`), ""]),
    ...(failure ? ["## Error", "", "```text", failure, "```", ""] : []),
    `Result: ${results.length - failed.length} of ${results.length} checks pass${failure ? ", and the proof stopped with an error" : ""}.`, "",
    "## Not proven without a browser", "",
    "- The key events themselves: the proof checks the key decision function, not a real key press, the focus detection of a field, or the order of the key listeners.",
    "- A double click on Accept or Reject: the proof checks the lock function, not two real clicks.",
    "- A session switch while a read is still in flight: the proof checks the screen keys and the separate renders. The guard of `useInspectionData` needs a running page.",
    "- The real layout: pane widths on screen, the drag and the double click on a resize border, the saved choices in local storage, and the hidden texts of the strip. The proof checks the CSS rules and the arithmetic of the minimum widths.",
    "- Screen reader output: the proof checks names and keyboard access in the markup.",
    "- Failure 8, a selection across two changes or outside the proposal: the Ask why button and the hint Select text inside one change come from a real text selection in the page. The proof checks that each change is its own element with its own ID, and the rule of what a review allows. The server refuses a selection outside a saved passage (tests/e2e/review-loop.ts).",
    "- Failure 9 in the page: the proof checks that each rendered text part holds the exact offset of its text in the saved Markdown. The conversion of a real selection range into these offsets needs a browser.",
    "- The scroll of the proposal and of the source after a step or a click on a change, the ring that moves, the open source strip after a click, and the hide of the popover on scroll or Esc.",
    "- A real Cmd+Enter or Ctrl+Enter in a field of the Why column, the fold and the unfold of a prompt, and the reload of the fixed part of the rule change after the comment changes.",
    "- Phase 3, the hover link: a real pointer over a change or a quote. The proof checks that each change and each quote holds the places of its changes, that only the current quotes are lit at the start, and the CSS of a lit quote and a lit change. The handler that sets data-hot needs a browser.",
    "- Phase 3, the popover of Research and Changes: the open on click, the place under its line, and the close on a second click, Esc, or a click outside. The proof checks the closed popover and its texts.",
    "- Phase 3, the rerun row: the switch of Compare with previous, its read of review-compare, and the rule change in the Why column with the head Rule change. The proof checks the row, the server answer of review-compare, and the production views of the comparison and the rule change.",
    "- Phase 3, Retry capture and Run Preanalyse: the proof checks that the buttons are there and that no render calls them. A click is a model call, so the proof never clicks.",
    "- Phase 3, Show all sessions on All done: the switch of the filter to All needs a running page.",
    "- The Rules page: a real click on a line, the focus of the field, the keys Esc and Cmd or Ctrl+S, the close of the versions on a click outside, and the read of rules-examples when the switch goes on. The proof renders each state of the production view, and calls the three actions of the server on copies of the handbook.",
    "- The Rules page, failure 20: the question of the browser itself at a switch of tab, a change of the address, or a reload. The proof checks the two functions that decide it, unsavedRules and mayLeave.",
    "- The Rules page, failure 6: the refusal of the route while a capture of the same viewer runs. The proof holds the lock of the handbook, as a capture of any process does, and checks the refusal of the action.",
    "- Phase 3 of the Rules plan, a click on a link of a handbook file: the switch of the file in the panel, and the Handbook mode after a link of How it works. The proof checks the address of each link and that the route reads its file.",
    "- Phase 3, How it works: a real click on a step, a blank, an Also row, Read and Raw, and a Reads line with its scroll to the blank. The proof renders each state of the production view, also with every blank and every Also row open.",
    "- Phase 3, Last call: the capture page opens the capture. It reads no step from the address today, so the link cannot point at the call itself.",
    "- Phase 3, the layout of the loop and of the Markdown: the proof checks the markup and the classes, not the look on screen.", "",
    "[Saved render](viewer-render.html): static HTML of every state above, from the production components and the E2E captures.", ""];
  const text = lines.join("\n");
  mkdirSync(join(repo, "tests/e2e/artifacts"), { recursive: true });
  writeFileSync(join(repo, "tests/e2e/artifacts/viewer-inspection.md"), scrub(text));
  console.log(text);
}
