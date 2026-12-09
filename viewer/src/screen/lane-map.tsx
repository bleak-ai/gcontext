// The lane map: every file of the handbook in a lane by how many links the agent follows from the start to reach it.
// A card shows the folder, the name, the tokens, the intents whose home it is, a mark when an open problem names it,
// and "Changed in this version" when the person looks at another version. Pick an intent to light its home files.
// Lines show only for the file under the pointer, or for the homes of the picked intent, or for a marked file.
// The form came from viewer/src/simple-map.tsx (lanes by steps), drawn with cards as in the prototype.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { workspace } from "../workspace.tsx";
import { useScreen } from "./index.tsx";
import { Icon, PlusMinus, placeName, plural, shortPath } from "./kit.tsx";
import type { Change, Intent, MapFile, Problem, ScreenMap } from "./types.ts";

type Lane = "0" | "1" | "2" | "3" | "none";
const LANES: Array<{ key: Lane; label: string }> = [
  { key: "0", label: "Read at the start" }, { key: "1", label: "1 link away" }, { key: "2", label: "2 links away" },
  { key: "3", label: "3 or more" }, { key: "none", label: "No link reaches it" },
];
const laneOf = (steps: number | null): Lane => steps === null ? "none" : steps >= 3 ? "3" : String(steps) as Lane;
const away = (steps: number | null) => steps === null ? "no link reaches it" : steps === 0 ? "read at the start" : `${plural(steps, "link")} from the start`;

// The map and the changes of the version the person looks at. The handbook needs no call: its map is in the screen.
function useVersionMap(): { map: ScreenMap | null; changes: Change[]; loading: boolean; error: string | null } {
  const { data, project, viewed, atHandbook } = useScreen();
  const [state, setState] = useState<{ id: string; map: ScreenMap | null; changes: Change[]; error: string | null } | null>(null);
  useEffect(() => {
    if (atHandbook || !viewed) return;
    let live = true;
    const id = viewed;
    Promise.allSettled([
      workspace<ScreenMap>("screen-version-map", { project, versionId: id }),
      workspace<{ changes: Change[] }>("screen-version-diff", { project, a: "handbook", b: id }),
    ]).then(([map, diff]) => {
      if (!live) return;
      setState({
        id,
        map: map.status === "fulfilled" && Array.isArray(map.value?.files) ? map.value : null,
        changes: diff.status === "fulfilled" && Array.isArray(diff.value?.changes) ? diff.value.changes : [],
        error: map.status === "rejected" ? (map.reason instanceof Error ? map.reason.message : String(map.reason)) : null,
      });
    });
    return () => { live = false; };
  }, [atHandbook, viewed, project]);
  if (atHandbook || !viewed) return { map: data.map, changes: [], loading: false, error: null };
  if (!state || state.id !== viewed) return { map: null, changes: [], loading: true, error: null };
  return { map: state.map, changes: state.changes, loading: false, error: state.error };
}

export function LaneMapView() {
  const { data, place, viewed, atHandbook, replace, href } = useScreen();
  const { map, changes, loading, error } = useVersionMap();
  const version = data.versions.list.find((item) => item.id === viewed);
  const intents = data.intents.status === "ok" ? data.intents.list : [];
  const picked = intents.find((intent) => intent.id === place.intent) ?? null;
  const marked = place.mark ?? null;
  const [focus, setFocus] = useState<string | null>(null);

  // The problems still open on the version the person looks at: a draft has fixed the ones it holds.
  const fixedHere = new Set(version?.draft ? version.fixes.map((fix) => fix.id) : []);
  const problems = data.oldProblems.open.filter((problem) => !fixedHere.has(problem.id));
  // A problem marks only the file it names: in where, or the file of its fix.
  const problemsOf = (path: string) => problems.filter((problem) => problem.files.includes(path)
    && (problem.where.includes(path) || ("file" in problem.fix && problem.fix.file === path) || ("target" in problem.fix && problem.fix.target === path)));
  const homesOf = (intent: Intent) => intent.homes.filter((home) => !home.missing).map((home) => home.path);
  const lit = new Set(picked ? homesOf(picked) : marked ? [marked] : []);

  const pick = (intent: Intent) => replace({ tab: "lanes", intent: picked?.id === intent.id ? undefined : intent.id });

  if (loading) return <p className="ps-view-intro ps-working" role="status">Loading the map of {version?.name ?? "this version"}.</p>;
  const shownMap = map ?? (error ? data.map : null);
  if (!shownMap || !shownMap.files.length) return <p className="ps-view-intro">No map yet. The map shows after the first check of the {placeName(data)}.</p>;

  let note = null;
  if (picked) {
    const homes = homesOf(picked).map((path) => shownMap.files.find((file) => file.path === path) ?? { path, steps: null, tokens: 0 });
    note = <p className="ps-map-note" data-map-note>
      {homes.length ? <>Written in {homes.map((file, index) => <span key={file.path}>{index ? ", and in " : ""}<span className="ps-file">{shortPath(file.path)}</span>, {away(file.steps)}</span>)}.</>
        : <>Not written in the {placeName(data)}.</>}
      {" "}<a href={href({ open: picked.id, tab: undefined })}>Open this intent</a>
    </p>;
  } else if (marked) {
    const file = shownMap.files.find((item) => item.path === marked);
    note = <p className="ps-map-note" data-map-note>
      <span className="ps-file">{marked}</span>{file ? <>, {away(file.steps)}.</> : <> is not in the map of this version.</>}
    </p>;
  }

  return <>
    {!atHandbook && error && <p className="ps-map-note ps-faint">The map of {version?.name ?? "this version"} did not load, so this is the map of the {placeName(data)}.</p>}
    {intents.length > 0 && <div className="ps-intent-picks" role="group" aria-label="Pick an intent">
      {intents.map((intent) => <button key={intent.id} type="button" className="ps-intent-pick" aria-pressed={picked?.id === intent.id} onClick={() => pick(intent)}>{intent.name}</button>)}
    </div>}
    {note}
    <Lanes map={shownMap} intents={intents} changes={!atHandbook && version ? changes : []} lit={lit} focus={focus} setFocus={setFocus} problemsOf={problemsOf} />
  </>;
}

function Lanes({ map, intents, changes, lit, focus, setFocus, problemsOf }: {
  map: ScreenMap; intents: Intent[]; changes: Change[]; lit: Set<string>; focus: string | null; setFocus: (path: string | null) => void; problemsOf: (path: string) => Problem[];
}) {
  const canvas = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [near, setNear] = useState<Set<string> | null>(null);
  const litKey = [...lit].join("|");

  // Lines only for the file under the pointer, or for the lit files. Drawn from the places of the cards.
  useLayoutEffect(() => {
    const node = canvas.current;
    if (!node) return;
    const draw = () => {
      const bounds = node.getBoundingClientRect();
      const lanes = node.querySelector<HTMLElement>(".ps-lanes");
      const halfGap = lanes ? parseFloat(getComputedStyle(lanes).columnGap) / 2 || 28 : 28;
      const cards = new Map([...node.querySelectorAll<HTMLElement>(".ps-file-card")].map((el) => [el.dataset.file ?? "", el]));
      const set = new Set(focus ? [focus] : [...lit]);
      const close = new Set(set);
      const out: string[] = [];
      for (const { from, to } of map.links) {
        if (!set.has(from) && !set.has(to)) continue;
        const source = cards.get(from), target = cards.get(to);
        if (!source || !target) continue;
        close.add(from); close.add(to);
        const a = source.getBoundingClientRect(), b = target.getBoundingClientRect();
        const lane = Math.abs(a.left - b.left) < 2, forward = a.left < b.left;
        const x1 = (forward || lane ? a.right : a.left) - bounds.left, y1 = a.top + a.height / 2 - bounds.top;
        const x2 = (forward && !lane ? b.left : b.right) - bounds.left, y2 = b.top + b.height / 2 - bounds.top;
        const k = forward || lane ? halfGap : -halfGap;
        out.push(`M ${x1} ${y1} C ${x1 + k} ${y1}, ${x2 + (lane ? k : -k)} ${y2}, ${x2} ${y2}`);
      }
      setPaths(out);
      setSize({ width: bounds.width, height: bounds.height });
      setNear(set.size ? close : null);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(node);
    return () => observer.disconnect();
  }, [map, focus, litKey]);

  // On a narrow screen the map scrolls sideways: bring the first lit file into view.
  useEffect(() => {
    const box = scroller.current;
    const card = box?.querySelector<HTMLElement>(".ps-file-card.selected");
    if (!box || !card || box.scrollWidth <= box.clientWidth) return;
    box.scrollLeft += card.getBoundingClientRect().left - box.getBoundingClientRect().left - 24;
  }, [litKey]);

  const homes = (path: string) => intents.filter((intent) => intent.homes.some((home) => !home.missing && home.path === path));
  return <div className="ps-map-scroll" ref={scroller}>
    <div className={`ps-map-canvas${near ? " has-focus" : ""}`} ref={canvas} onPointerLeave={() => setFocus(null)}>
      <svg className="ps-map-lines" width={size.width} height={size.height} viewBox={`0 0 ${size.width || 1} ${size.height || 1}`} aria-hidden="true">
        {paths.map((d) => <path key={d} className="hot" d={d} />)}
      </svg>
      <div className="ps-lanes">{LANES.map((lane) => {
        const files = map.files.filter((file) => laneOf(file.steps) === lane.key).sort((a, b) => a.path.localeCompare(b.path));
        return <section key={lane.key} className="ps-lane" aria-label={lane.label}>
          <div className="ps-lane-head">{lane.label}</div>
          {files.map((file) => <FileCard key={file.path} file={file} homes={homes(file.path)} problems={problemsOf(file.path)}
            change={changes.find((item) => item.path === file.path)} selected={lit.has(file.path)} dim={Boolean(near) && !near!.has(file.path)}
            onFocus={() => setFocus(file.path)} />)}
        </section>;
      })}</div>
    </div>
  </div>;
}

function FileCard({ file, homes, problems, change, selected, dim, onFocus }: {
  file: MapFile; homes: Intent[]; problems: Problem[]; change?: Change; selected: boolean; dim: boolean; onFocus: () => void;
}) {
  const { href } = useScreen();
  const cut = file.path.lastIndexOf("/");
  const folder = cut < 0 ? "" : file.path.slice(0, cut + 1).replace(/^handbook\//, "");
  return <div className={`ps-file-card${selected ? " selected" : ""}${dim ? " dim" : ""}`} tabIndex={0} data-file={file.path}
    onPointerEnter={onFocus} onFocus={onFocus} title={`${file.path}, ${away(file.steps)}`}>
    <div className="ps-file-folder">{folder}</div>
    <div className="ps-file-name">{shortPath(file.path)}</div>
    <div className="ps-file-tokens">{file.tokens.toLocaleString("en-US")} tokens</div>
    {change && <div className="ps-file-chg">Changed in this version <PlusMinus add={change.add} rm={change.rm} /></div>}
    {homes.map((intent) => <div key={intent.id} className="ps-file-intent">{intent.name}</div>)}
    {problems.length > 0 && <a className="ps-problem-mark" href={href({ tab: "problems", open: problems[0]!.id })}
      title={problems.map((problem) => problem.title).join("\n")} aria-label={`${plural(problems.length, "problem")}: ${problems[0]!.title}`}><Icon name="problems" /></a>}
  </div>;
}
