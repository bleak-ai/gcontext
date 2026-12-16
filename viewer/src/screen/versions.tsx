// The Versions view of the project screen: saved copies of the handbook, newest first. A row opens in place with what
// changed from its parent, its tests, "Test this version" (paid, asks first), and "Use this version", which first
// shows the files it writes and the files that stay (screen-version-diff), then writes them (screen-version-use).
// Two more places: /versions/new makes a draft from picked fixes (free), /versions/compare/<a>/<b> puts two versions
// side by side with only the tests that differ.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { workspace } from "../workspace.tsx";
import { useScreen } from "./index.tsx";
import { Act, ActEnd, Btn, CardList, Confirm, Cost, Icon, Panel, PlusMinus, ResultWord, Row, Sub, TextBtn, day, fmtTime, fmtTok, hm, placeName, plural, shortPath, useOpenRow } from "./kit.tsx";
import { StatusWord } from "./kit.tsx";
import { CostLine, RunTests, better, betterCost, done, errorText, notRunOn, passLine, resultOn, sumLine, totals } from "./test-run.tsx";
import type { Change, Problem, ScreenData, Test, Version } from "./types.ts";
import "./tests.css";

const when = (iso: string) => [day(iso), hm(iso)].filter(Boolean).join(", ");
const lineSum = (changes: Array<Pick<Change, "add" | "rm">>) => ({ add: changes.reduce((n, c) => n + c.add, 0), rm: changes.reduce((n, c) => n + c.rm, 0) });
const newestFirst = (list: Version[]) => list.slice().sort((a, b) => b.at.localeCompare(a.at));
const shown = (path: string) => path.replace(/^handbook\//, "");

// "2 files changed, +17 -17", or "No change".
function ChangeLine({ changes }: { changes: Array<Pick<Change, "add" | "rm">> }) {
  return changes.length ? <>{plural(changes.length, "file")} changed, <PlusMinus {...lineSum(changes)} /></> : <>No change</>;
}

// "a.md, b.md, c.md, and 2 more", in mono.
function FewFiles({ paths, max }: { paths: string[]; max: number }) {
  const head = paths.slice(0, max);
  return <>{head.map((path, index) => <span key={path}>{index ? ", " : ""}<code>{shortPath(path)}</code></span>)}{paths.length > max ? `, and ${paths.length - max} more` : ""}</>;
}

type Diff = { changes: Change[]; stays: string[] };
// The changes between two versions ("handbook" is the files now). Free. null while it loads or when it failed.
function useVersionDiff(a: string | null, b: string | null): { diff: Diff | null; error: string | null } {
  const { project, data } = useScreen();
  const [state, setState] = useState<{ key: string; diff: Diff | null; error: string | null }>({ key: "", diff: null, error: null });
  const key = a && b && a !== b ? `${a}|${b}|${data.versions.list.length}` : "";
  useEffect(() => {
    if (!key || !a || !b) return;
    let live = true;
    workspace<Diff>("screen-version-diff", { project, a, b })
      .then((diff) => { if (live) setState({ key, diff: { changes: diff.changes ?? [], stays: diff.stays ?? [] }, error: null }); })
      .catch((failure) => { if (live) setState({ key, diff: null, error: errorText(failure) }); });
    return () => { live = false; };
  }, [key, a, b, project]);
  return state.key === key ? { diff: state.diff, error: state.error } : { diff: null, error: null };
}

export function VersionsView() {
  const { place } = useScreen();
  if (place.sub === "new") return <NewVersion />;
  if (place.sub === "compare") return <Compare />;
  return <VersionList />;
}

// ---------- the list ----------

function VersionList() {
  const { data, href } = useScreen();
  const [open, toggle] = useOpenRow();
  const [used, setUsed] = useState<{ id: string; text: string } | null>(null);
  const { list, inHandbook, changed } = data.versions;
  const versions = newestFirst(list);
  const savedBase = versions.find((version) => version.id === inHandbook) ?? versions.find((version) => !version.draft);
  const pair = defaultPair(data);
  return <>
    {data.versions.comparisonUnavailable && <p className="ps-view-intro">The current files are unavailable for comparison.</p>}
    {changed && savedBase && <p className="ps-view-intro">The {placeName(data)} changed since {savedBase.name}. Those changes are not saved as a version yet.</p>}
    <div className="ps-toolbar">
      <Btn href={href({ tab: "versions", sub: "new" })}>Make a draft from fixes</Btn>
      {pair && <Btn ghost href={href({ tab: "versions", sub: "compare", a: pair[0], b: pair[1] })}>Compare two versions</Btn>}
    </div>
    {!versions.length ? <p className="ps-now">No saved version yet. To prepare a fix for a draft, open <a href={href({ tab: "problems" })}>Problems</a>.</p>
      : <CardList><div className="ps-list-head" aria-hidden="true"><span>Version</span><span>Tests</span></div>{versions.map((version) => {
        const here = version.id === inHandbook && !changed;
        const t = totals(data.tests.list, version.id);
        const all = data.tests.list.length;
        const parent = list.find((item) => item.id === version.parentId);
        return <Row key={version.id} id={version.id} open={open === version.id} onToggle={() => toggle(version.id)}
          title={version.name}
          meta={<>
            <span className="ps-ver-meta-line">{when(version.at)}{here ? <> · <span className="ps-in-hb"><Icon name="check" />In the {placeName(data)}</span></> : version.draft ? " · Draft" : ""}</span>
            <span className="ps-ver-meta-line">{parent || version.parentId ? <ChangeLine changes={version.changes} /> : "The first saved version"}</span>
          </>}
          side={all ? <span className="ps-ver-side"><span>{passLine(data, version.id)}</span>{t.run === all && sumLine(t) && <span className="ps-faint">{sumLine(t)}</span>}</span> : undefined}>
          <VersionDetail version={version} here={here} used={used?.id === version.id ? used.text : null} onUsed={(text) => setUsed({ id: version.id, text })} />
        </Row>;
      })}</CardList>}
  </>;
}

// The pair that Compare two versions opens: the newest tested draft and its parent, else the version in the handbook
// and its parent, else the two newest.
function defaultPair(data: ScreenData): [string, string] | null {
  const { list, inHandbook } = data.versions;
  const byId = (id: string | null) => list.find((version) => version.id === id);
  const draft = newestFirst(list).find((version) => version.draft && version.parentId && byId(version.parentId) && totals(data.tests.list, version.id).run);
  if (draft) return [draft.parentId!, draft.id];
  const here = byId(inHandbook);
  if (here?.parentId && byId(here.parentId)) return [here.parentId, here.id];
  const two = newestFirst(list);
  return two.length >= 2 ? [two[1]!.id, two[0]!.id] : null;
}

const MORE_AFTER = 6;

function VersionDetail({ version, here, used, onUsed }: { version: Version; here: boolean; used: string | null; onUsed: (text: string) => void }) {
  const { data, href } = useScreen();
  const [more, setMore] = useState(false);
  const parent = data.versions.list.find((item) => item.id === version.parentId);
  const changes = version.changes.slice().sort((a, b) => (b.add + b.rm) - (a.add + a.rm));
  const all = data.tests.list.length;
  const t = totals(data.tests.list, version.id);
  const missing = notRunOn(data, version.id);
  const inHandbook = data.versions.list.find((item) => item.id === data.versions.inHandbook);
  const compareWith = parent ?? (!here && inHandbook && inHandbook.id !== version.id ? inHandbook : null);
  // A test checks this version when it expects a file the version changes, or it tests the fix of the version.
  const changedFiles = new Set(changes.map((change) => change.path));
  const covered = data.tests.list.some((test) => (test.expectedFile && changedFiles.has(test.expectedFile)));
  // See each test: the Tests view on this version. The version in the handbook needs no v.
  const testsHref = href({ tab: "tests", v: here ? undefined : version.id });
  const cmp = compareWith && <TextBtn tight href={href({ tab: "versions", sub: "compare", a: compareWith.id, b: version.id, open: version.id })}>Compare with {compareWith.name}</TextBtn>;
  return <>
    {(parent || version.parentId) && <>
      <Sub>What changed from {parent ? parent.name : "the version before"}</Sub>
      {version.fixes.length > 0 && <ul className="ps-fix-list">{version.fixes.map((fix) =>
        <li key={fix.id}>{fix.name}<a className="ps-faint" href={href({ tab: "problems", open: fix.id })}>See the problem</a></li>)}</ul>}
      {changes.length > 0 ? <ul className="ps-changes">{(more ? changes : changes.slice(0, MORE_AFTER)).map((change) => {
        const source = change.kind === "removed" ? parent : version;
        return <li key={change.path}>{source
          ? <a className="ps-file" href={href({ tab: "lanes", mark: change.path, v: source.id })}>{shown(change.path)}</a>
          : <span className="ps-file">{shown(change.path)}</span>}
          <ChangeNote change={change} /><PlusMinus add={change.add} rm={change.rm} /></li>;
      })}</ul>
        : <p className="ps-now">No file changed.</p>}
      {!more && changes.length > MORE_AFTER && <TextBtn tight onClick={() => setMore(true)}>Show {changes.length - MORE_AFTER} more</TextBtn>}
    </>}
    <Sub>Tests</Sub>
    {all ? <div>{passLine(data, version.id)}{t.run === all && sumLine(t) ? ` · ${sumLine(t)}` : ""}
      {t.run > 0 && <a className="ps-see-tests" href={testsHref}>See each test</a>}
    </div> : <div className="ps-faint">No tests yet.</div>}
    {(parent || version.parentId) && changes.length > 0 && !covered && <p className="ps-now">No test checks what this version changes. <a href={href({ tab: "tests" })}>Add a test</a></p>}
    {missing > 0 && <RunTests versionId={version.id} primary={!t.run}
      label={t.run ? `Run the ${plural(missing, "test")} not run yet` : "Test this version"} note={`The ${placeName(data)} does not change.`} />}
    {here || used
      ? <Act>{used && <span className="ps-done ps-inline" role="status">{used}</span>}{cmp && <ActEnd>{cmp}</ActEnd>}</Act>
      : <UseVersion version={version} tested={t.run} onUsed={onUsed} cmp={cmp} />}
  </>;
}

function ChangeNote({ change }: { change: Change }) {
  if (change.movedFrom) {
    const from = change.movedFrom.includes("/") ? `${shown(change.movedFrom.slice(0, change.movedFrom.lastIndexOf("/") + 1))}` : change.movedFrom;
    return <span className="ps-faint">moved from {from || change.movedFrom}</span>;
  }
  if (change.kind === "added") return <span className="ps-faint">new</span>;
  if (change.kind === "removed") return <span className="ps-faint">not in this version</span>;
  return null;
}

// Use this version: first the files it writes and the files that stay, then the write. It never deletes a file.
export function UseVersion({ version, tested, onUsed, cmp }: { version: Version; tested: number; onUsed: (text: string) => void; cmp: ReactNode }) {
  const { data, act } = useScreen();
  const { diff, error: diffError } = useVersionDiff("handbook", version.id);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const write = diff ? diff.changes.filter((change) => change.kind !== "removed") : [];
  const back = data.versions.changed ? null : data.versions.list.find((item) => item.id === data.versions.inHandbook);
  const all = data.tests.list.length;
  const running = data.job?.state === "running";
  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const answer = await act<{ written: string[]; stays: string[]; savedAs: string | null }>("screen-version-use", { versionId: version.id, shown: write.map((change) => change.path) });
      const stays = answer.stays ?? [];
      onUsed((stays.length
        ? `Written. ${plural(stays.length, "file")} that this version does not have ${stays.length === 1 ? "stays" : "stay"}, so the ${placeName(data)} is not exactly this version.`
        : `Written. This version is in the ${placeName(data)} now.`)
        + (answer.savedAs ? " The files from before are saved as a version, so you can go back." : ""));
    } catch (failure) { setError(errorText(failure)); }
    setSending(false);
    setAsking(false);
  };
  if (asking && diff) {
    return <Confirm actions={write.length
      ? <><Btn onClick={() => void send()} disabled={sending || running} data={{ "data-use-go": version.id }}>{sending ? "Writing" : `Write ${plural(write.length, "file")}`}</Btn><Btn ghost onClick={() => setAsking(false)}>Cancel</Btn></>
      : <Btn ghost onClick={() => setAsking(false)}>Close</Btn>}>
      {write.length ? <p data-use-confirm="">
        This writes {plural(write.length, "file")} in the {placeName(data)} (<PlusMinus {...lineSum(write)} />): <FewFiles paths={write.map((change) => change.path)} max={4} />.
        {diff.stays.length > 0 && <> {plural(diff.stays.length, "file")} {diff.stays.length === 1 ? "stays" : "stay"}, because this version does not have {diff.stays.length === 1 ? "it" : "them"}: <FewFiles paths={diff.stays} max={4} />.</>}
        {all > 0 && tested < all && (tested ? " Some tests are not run on it." : " It is not tested yet.")}
        {back ? ` You can go back to ${back.name} the same way.` : ` The files in the ${placeName(data)} now are saved as a version first, so you can go back.`}
      </p> : <p>The files in the {placeName(data)} are already the same as this version.</p>}
      {running && <p className="ps-now">A job runs. Write when it is over.</p>}
      {error && <p className="ps-error" role="alert">{error}</p>}
    </Confirm>;
  }
  return <>
    <div className="ps-act ps-use-row">
      <Btn ghost onClick={() => setAsking(true)} disabled={!diff} data={{ "data-use": version.id }}>Use this version</Btn>
      <Cost>{diff ? `Writes ${plural(write.length, "file")} in the ${placeName(data)}. No model calls.` : diffError ? "" : "Looking at the files it would write."}</Cost>
      {cmp && <ActEnd>{cmp}</ActEnd>}
    </div>
    {diffError && <p className="ps-error" role="alert">The change could not be read: {diffError}</p>}
    {error && <p className="ps-error" role="alert">{error}</p>}
  </>;
}

// ---------- make a new version ----------

type ReadyFix = { id: string; name: string; file: string; where: string; add: number; rm: number };

// The lines that a unified diff adds and removes, without its head lines.
function countDiff(diff: string) {
  let add = 0, rm = 0;
  for (const line of diff.split("\n")) {
    if (/^(\+\+\+|---)\s/.test(line) || line.startsWith("@@")) continue;
    if (line.startsWith("+")) add++;
    else if (line.startsWith("-")) rm++;
  }
  return { add, rm };
}

// The open problems whose fix has a known change: a rule fix that changes its line, and the prepared agent fix.
function useReadyFixes() {
  const { data, project } = useScreen();
  const [prepared, setPrepared] = useState<{ findings: string[]; files: Array<{ path: string; patch: string }> } | null | undefined>(undefined);
  const needs = data.oldProblems.open.some((problem) => problem.fix.how === "agent");
  const [failure, setFailure] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailure(null);
    setPrepared(undefined);
    if (!needs) { setPrepared(null); return; }
    let live = true;
    workspace<{ ready: boolean; files: Array<{ path: string; patch: string }>; findings?: string[] }>("screen-draft", { project })
      .then((answer) => { if (live) setPrepared(answer.ready ? { findings: answer.findings ?? [], files: answer.files ?? [] } : null); })
      .catch((error) => { if (live) { setPrepared(null); setFailure(errorText(error)); } });
    return () => { live = false; };
  }, [needs, project, attempt]);
  const fixes = useMemo(() => {
    const picks: ReadyFix[] = [];
    for (const problem of data.oldProblems.open as Problem[]) {
      const fix = problem.fix;
      if (fix.how === "diff" && !fix.same) picks.push({ id: problem.id, name: problem.fixName, file: fix.file, where: problem.where.startsWith(`${fix.file},`) ? problem.where : `${fix.file}, end of file`, ...countDiff(fix.diff) });
      if (fix.how === "agent" && prepared?.findings.includes(fix.reportId)) {
        const counts = prepared.files.map((file) => countDiff(file.patch));
        const file = prepared.files.length === 1 ? prepared.files[0]!.path : plural(prepared.files.length, "file");
        picks.push({ id: problem.id, name: problem.fixName, file, where: prepared.files.length === 1 ? file : problem.where, ...lineSum(counts) });
      }
    }
    return picks;
  }, [data.oldProblems.open, prepared]);
  return { fixes, loading: needs && prepared === undefined, failure, retry: () => setAttempt((n) => n + 1) };
}

const joinNames = (names: string[]) => names.map((name, index) => index ? name.charAt(0).toLowerCase() + name.slice(1) : name).join(", ");

function NewVersion() {
  const { data, place, href, go, act } = useScreen();
  const { fixes, loading, failure, retry } = useReadyFixes();
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [name, setName] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picks = picked ?? new Set(fixes.some((fix) => fix.id === place.fix) ? [place.fix!] : []);
  const chosen = fixes.filter((fix) => picks.has(fix.id));
  const base = data.versions.changed ? null : data.versions.list.find((version) => version.id === data.versions.inHandbook);
  const byFile = new Map<string, { add: number; rm: number }>();
  for (const fix of chosen) { const now = byFile.get(fix.file) ?? { add: 0, rm: 0 }; byFile.set(fix.file, { add: now.add + fix.add, rm: now.rm + fix.rm }); }
  const sum = [...byFile.values()];
  const shownName = name ?? joinNames(chosen.map((fix) => fix.name));
  const toggle = (id: string) => { const next = new Set(picks); if (next.has(id)) next.delete(id); else next.add(id); setPicked(next); };
  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const answer = await act<{ versionId: string }>("screen-version-new", { name: shownName.trim() || joinNames(chosen.map((fix) => fix.name)), fixes: chosen.map((fix) => fix.id) });
      go({ tab: "versions", open: answer.versionId });
    } catch (failure) { setError(errorText(failure)); setSaving(false); }
  };
  return <>
    <a className="ps-back" href={href({ tab: "versions" })}><Icon name="back" />Versions</a>
    <Panel title="Make a draft from fixes">
      <p className="ps-now">It starts from {base ? `${base.name}, the version in the ${placeName(data)}` : `the files in the ${placeName(data)} now`}. Pick the fixes to include. Nothing is written in the {placeName(data)} yet.</p>
      {loading && <p className="ps-now ps-working">Looking for the fixes that are ready.</p>}
      {failure && <><p className="ps-error" role="alert">Could not load the prepared fixes. {failure}</p><Btn ghost onClick={retry}>Try again</Btn></>}
      {fixes.length ? <div className="ps-pick-list" data-pick-list="">{fixes.map((fix) =>
          <label key={fix.id} className="ps-pick"><input type="checkbox" checked={picks.has(fix.id)} onChange={() => toggle(fix.id)} data-pick={fix.id} />
            <span><span className="ps-pick-name">{fix.name}</span><span className="ps-row-meta"><span className="ps-file">{fix.where}</span><PlusMinus add={fix.add} rm={fix.rm} /></span></span>
          </label>)}</div>
        : !loading && !failure && <p className="ps-now">No fix is ready. <a href={href({ tab: "problems" })}>See the problems</a></p>}
      {fixes.length > 0 && <>
        <label className="ps-field"><span>Name</span>
          <input type="text" value={shownName} onChange={(event) => setName(event.target.value)} placeholder="Name of the version" autoComplete="off" maxLength={80} />
        </label>
        <p className="ps-now">{chosen.length ? <><ChangeLine changes={sum} />.</> : "Pick at least one fix."}</p>
      </>}
      <Act>
        <Btn onClick={() => void save()} disabled={!chosen.length || saving} data={{ "data-new-save": "" }}>{saving ? "Saving" : "Save as a draft"}</Btn>
        <Btn ghost href={href({ tab: "versions" })}>Cancel</Btn>
        <Cost>No model calls.</Cost>
      </Act>
      {error && <p className="ps-error" role="alert">{error}</p>}
    </Panel>
  </>;
}

// ---------- compare two versions ----------

function Compare() {
  const { data, place, href, replace } = useScreen();
  const [showSame, setShowSame] = useState(false);
  const list = newestFirst(data.versions.list);
  const pair = defaultPair(data);
  const byId = (id: string | undefined) => list.find((version) => version.id === id);
  const back = href({ tab: "versions", open: byId(place.open)?.id });
  const va = byId(place.a) ?? byId(pair?.[0]);
  const vb = byId(place.b) ?? byId(pair?.[1]);
  const { diff, error: diffError } = useVersionDiff(va?.id ?? null, vb?.id ?? null);
  if (!va || !vb) return <>
    <a className="ps-back" href={back}><Icon name="back" />Versions</a>
    <p className="ps-view-intro">Two saved versions are needed to compare.</p>
  </>;
  const tests = data.tests.list;
  const ran = (test: Test, id: string) => { const result = resultOn(test, id); return !!result && result.verdict !== "waiting"; };
  const sameFilesChangedGrade = (test: Test) => {
    const a = resultOn(test,va.id), b = resultOn(test,vb.id);
    return a?.grade && a.revision && a.revision === b?.revision && a.grade !== b.grade;
  };
  const both = tests.filter(test => ran(test,va.id) && ran(test,vb.id) &&
    resultOn(test,va.id)?.method === resultOn(test,vb.id)?.method && resultOn(test,va.id)?.rev === resultOn(test,vb.id)?.rev && !sameFilesChangedGrade(test));
  const ta = totals(both, va.id), tb = totals(both, vb.id);
  // With as many passes on both sides, the cost decides, as for one test: only over the tests that pass on both, because
  // a missed answer has no cost to compare. Why: the cost of misses made a version "better" while no row differed.
  const passedBoth = both.filter((test) => resultOn(test, va.id)?.verdict === "found" && resultOn(test, vb.id)?.verdict === "found");
  const [ca, cb] = ta.found !== tb.found ? [ta, tb] : [totals(passedBoth, va.id), totals(passedBoth, vb.id)];
  const win = ta.found !== tb.found ? (ta.found > tb.found ? -1 : 1) : betterCost(ca, cb);
  const winner = win < 0 ? va : win > 0 ? vb : null;
  const [tw, tl] = win < 0 ? [ta, tb] : [tb, ta];
  const [cw, cl] = win < 0 ? [ca, cb] : [cb, ca];
  const bits: string[] = [];
  if (winner) {
    if (tw.found !== tl.found) bits.push(`${tw.found} of ${both.length} pass instead of ${tl.found}`);
    if (cw.seconds != null && cl.seconds != null && cw.seconds !== cl.seconds) bits.push(cw.seconds < cl.seconds ? `${fmtTime(cl.seconds - cw.seconds)} faster` : `${fmtTime(cw.seconds - cl.seconds)} slower`);
    if (cw.tokens != null && cl.tokens != null && cw.tokens !== cl.tokens) bits.push(cw.tokens < cl.tokens ? `${fmtTok(cl.tokens - cw.tokens)} fewer tokens` : `${fmtTok(cw.tokens - cl.tokens)} more tokens`);
  }
  const same = va.id === vb.id;
  const verdict = same ? "Pick two different versions."
    : !both.length ? (tests.some(test => done(resultOn(test, va.id)) && done(resultOn(test, vb.id))) ? null : "No test ran on both versions yet.")
    : winner ? <><strong>{winner.name} is better</strong>{bits.length ? `: ${bits.join(", ")}.` : "."}</>
    : `No real difference on the ${plural(both.length, "test")} run on both.`;
  const differs = (test: Test) => !both.includes(test) || better(resultOn(test, va.id), resultOn(test, vb.id)) !== 0;
  const rows = tests.filter((test) => differs(test) && (resultOn(test, va.id) || resultOn(test, vb.id)));
  const sameRows = both.filter((test) => !differs(test));
  const pick = (side: "a" | "b", id: string) => replace({ ...place, a: side === "a" ? id : va.id, b: side === "b" ? id : vb.id });
  const option = (version: Version) => <option key={version.id} value={version.id}>{version.draft ? `Draft: ${version.name}` : version.name}</option>;
  const cell = (test: Test, id: string, win: boolean) => {
    const result = resultOn(test, id);
    return <div className={`ps-cmp-cell${win ? " win" : ""}`}>
      {done(result)
        ? <>{result.grade || result.fileCheck || result.status === "needs-decision" ? <StatusWord result={result} /> : <ResultWord verdict={result.verdict} />}<span className="ps-cmp-cost"><CostLine result={result} /></span>{win && <span className="ps-better">Better</span>}</>
        : <span className="ps-faint">Not run</span>}
    </div>;
  };
  const row = (test: Test) => { const w = better(resultOn(test, va.id), resultOn(test, vb.id)); return <div key={test.id} className="ps-cmp-row"><div className="ps-cmp-q">{test.question}{sameFilesChangedGrade(test) && <small>one run each</small>}{done(resultOn(test,va.id)) && done(resultOn(test,vb.id)) && resultOn(test,va.id)?.method !== resultOn(test,vb.id)?.method && <small>Run both versions with the same check.</small>}</div>{cell(test, va.id, w < 0)}{cell(test, vb.id, w > 0)}</div>; };
  const total = (t: typeof ta, w: boolean) => <div className={`ps-cmp-cell${w ? " win" : ""}`}>
    <strong>{t.found} of {both.length} pass</strong>{sumLine(t) && <span className="ps-cmp-cost">{sumLine(t)}</span>}{w && <span className="ps-better">Better</span>}
  </div>;
  const untested = same ? [] : [va, vb].filter((version) => notRunOn(data, version.id) > 0);
  return <>
    <a className="ps-back" href={back}><Icon name="back" />Versions</a>
    <div className="ps-cmp-pick">
      <label>Compare <select value={va.id} onChange={(event) => pick("a", event.target.value)} data-cmp="a">{list.map(option)}</select></label>
      <label>with <select value={vb.id} onChange={(event) => pick("b", event.target.value)} data-cmp="b">{list.map(option)}</select></label>
    </div>
    {verdict && <p className="ps-verdict" data-verdict="">{verdict}</p>}
    {!same && diffError && <p className="ps-error" role="alert">The change could not be read: {diffError}</p>}
    {!same && diff && <p className="ps-now">Between them: <ChangeLine changes={diff.changes} />{diff.changes.length > 0 && <> (<FewFiles paths={diff.changes.map((change) => change.path)} max={3} />)</>}.</p>}
    {!same && <>
      <CardList className="ps-cmp">
        <div className="ps-cmp-row ps-cmp-head">
          <div className="ps-cmp-q">Test</div>
          {[va, vb].map((version, index) => <div key={index} className="ps-cmp-cell"><a href={href({ tab: "versions", open: version.id })}>{version.name}</a><span className="ps-faint">{when(version.at)}</span></div>)}
        </div>
        {rows.map(row)}
        {showSame && sameRows.map(row)}
        {both.length > 0 && <div className="ps-cmp-row ps-cmp-total"><div className="ps-cmp-q">The {plural(both.length, "test")} run on both</div>{total(ta, win < 0)}{total(tb, win > 0)}</div>}
      </CardList>
      {sameRows.length > 0 && <p className="ps-now ps-same-line">{sameRows.length === 1 ? "1 test gave" : `${sameRows.length} tests gave`} the same result in both. <TextBtn tight onClick={() => setShowSame((now) => !now)}>{showSame ? "Hide" : "Show"} {sameRows.length === 1 ? "it" : "them"}</TextBtn></p>}
      {untested.map((version) => { const n = notRunOn(data, version.id); return <RunTests key={version.id} versionId={version.id} versionName={version.name} primary={!totals(tests, version.id).run} label={`Run the ${plural(n, "test")} not run on ${version.name}`} />; })}
    </>}
  </>;
}
