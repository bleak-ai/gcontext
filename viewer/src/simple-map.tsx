// The context map of the project screen: every context file in a lane by its distance from the start files, the links
// that lead from one lane to the next, and a numbered pin on each file of a failing item (the numbers of the Failing
// list). With a saved map from before the fixes, a switch shows that map, and each file slides to its lane there.
import { useEffect, useMemo, useRef, useState } from "react";

export type MapFile = { path: string; steps: number | null; tokens: number };
export type MapLink = { from: string; to: string; via: string };
export type MapData = { entries: string[]; files: MapFile[]; links: MapLink[] };
export type MapChanges = {
  added: string[]; removed: string[]; closer: Array<{ path: string; from: number | null; to: number | null }>; farther: Array<{ path: string; from: number | null; to: number | null }>;
  linksAdded: number; linksRemoved: number; reached: { before: number; now: number }; files: { before: number; now: number }; average: { before: number | null; now: number | null };
};
export type ScreenMap = { now: MapData; before: MapData | null; beforeName: string | null; beforeAt: string | null; changes: MapChanges | null };

const LANE_W = 172, GAP = 48, NODE_H = 38, NODE_GAP = 8, TOP = 34;
type Lane = "0" | "1" | "2" | "3" | "none";
const LANES: Array<{ key: Lane; label: string }> = [
  { key: "0", label: "Loaded at the start" }, { key: "1", label: "1 link away" }, { key: "2", label: "2 links away" },
  { key: "3", label: "3 or more links away" }, { key: "none", label: "No link reaches it" },
];
const laneOf = (steps: number | null): Lane => steps === null ? "none" : steps >= 3 ? "3" : String(steps) as Lane;
const linksAway = (steps: number | null) => steps === null ? "not reached" : steps === 0 ? "at the start" : `${steps} link${steps === 1 ? "" : "s"} away`;
const short = (text: string, max: number) => text.length > max ? `${text.slice(0, max - 1)}…` : text;

type Placed = { file: MapFile; x: number; y: number };
function layout(map: MapData, lanes: Lane[]) {
  const placed = new Map<string, Placed>();
  const heights: number[] = [];
  lanes.forEach((lane, index) => {
    const files = map.files.filter((file) => laneOf(file.steps) === lane).sort((a, b) => a.path.localeCompare(b.path));
    files.forEach((file, row) => placed.set(file.path, { file, x: index * (LANE_W + GAP), y: TOP + row * (NODE_H + NODE_GAP) }));
    heights.push(TOP + files.length * (NODE_H + NODE_GAP));
  });
  return { placed, height: Math.max(...heights, TOP + NODE_H) };
}

// marked: a file to show, from "Show on the map" of an item: it gets a ring and comes into view.
export function ContextMap({ map, pins, outside, marked, onPin }: {
  map: ScreenMap; pins: Map<string, number[]>; outside: Array<{ path: string; numbers: number[] }>; marked?: string | null; onPin: (number: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!marked) return;
    box.current?.querySelector(`[data-file="${CSS.escape(marked)}"]`)?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
  }, [marked]);
  const [chosen, setView] = useState<"now" | "before">("now");
  // A reload can take the map from before away: the view then falls back to now.
  const view = map.before ? chosen : "now";
  const [focus, setFocus] = useState<string | null>(null);
  const shown = view === "before" && map.before ? map.before : map.now;
  const other = view === "before" ? map.now : map.before;
  // The same lanes for both maps, so a file that moves changes lane and nothing else moves with it.
  const lanes = useMemo(() => {
    const used = new Set([...map.now.files, ...(map.before?.files ?? [])].map((file) => laneOf(file.steps)));
    return LANES.filter((lane) => used.has(lane.key) || lane.key === "0");
  }, [map]);
  const { placed, height } = useMemo(() => layout(shown, lanes.map((lane) => lane.key)), [shown, lanes]);
  const width = lanes.length * (LANE_W + GAP) - GAP;
  const otherSteps = useMemo(() => new Map((other?.files ?? []).map((file) => [file.path, file.steps])), [other]);
  const near = focus ? new Set(shown.links.filter((link) => link.from === focus || link.to === focus).flatMap((link) => [link.from, link.to])) : null;
  const links = shown.links.filter((link) => {
    const from = placed.get(link.from), to = placed.get(link.to);
    if (!from || !to) return false;
    if (focus) return link.from === focus || link.to === focus;
    // At rest, only the links that make the distance: from one lane to the next.
    return to.x > from.x && to.x - from.x <= LANE_W + GAP;
  });
  const changes = map.changes;
  const beforeDay = map.beforeAt ? new Date(map.beforeAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "";

  return <div className="m-wrap" data-map={view} ref={box}>
    <div className="m-bar">
      {map.before ? <div className="m-switch" role="group" aria-label="Which map">
        <button type="button" aria-pressed={view === "before"} onClick={() => setView("before")}>Before your fixes</button>
        <button type="button" aria-pressed={view === "now"} onClick={() => setView("now")}>Now</button>
      </div> : <p className="s-muted s-small">The map from before your fixes shows here after you apply a fix.</p>}
      <ul className="m-key" aria-label="Map key">
        <li><i className="m-key-pin" />Failing, numbered as in the list below</li>
        <li><i className="m-key-new" />{view === "now" ? "New since" : "Gone by now"}{map.before ? "" : " (with a map from before)"}</li>
        <li><i className="m-key-link" />Link from the lane before</li>
      </ul>
    </div>
    {changes && <p className="m-summary" data-map-changes>
      Since <b>{map.beforeName}</b> ({beforeDay}): {changes.added.length} files added, {changes.removed.length} removed, {changes.linksAdded} links added, {changes.linksRemoved} taken out.
      {" "}Files a link reaches: <b>{changes.reached.before} of {changes.files.before}</b> before, <b>{changes.reached.now} of {changes.files.now}</b> now.
      {changes.average.before !== null && changes.average.now !== null && <> Average distance: {changes.average.before} links before, {changes.average.now} now.</>}
    </p>}
    <div className="m-scroll">
      <svg className="m-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img"
        aria-label={`Context map ${view === "before" ? "before your fixes" : "now"}: ${shown.files.length} files`}>
        {lanes.map((lane, index) => <g key={lane.key} className={`m-lane m-lane-${lane.key}`}>
          <rect x={index * (LANE_W + GAP) - 10} y={0} width={LANE_W + 20} height={height} rx={10} />
          <text x={index * (LANE_W + GAP)} y={20}>{lane.label} <tspan className="m-count">{shown.files.filter((file) => laneOf(file.steps) === lane.key).length}</tspan></text>
        </g>)}
        {links.map((link) => {
          const from = placed.get(link.from)!, to = placed.get(link.to)!;
          const x1 = from.x + LANE_W, y1 = from.y + NODE_H / 2, x2 = to.x, y2 = to.y + NODE_H / 2;
          const back = x2 <= from.x;
          const d = back ? `M ${from.x} ${y1} C ${from.x - 40} ${y1}, ${x2 + LANE_W + 40} ${y2}, ${x2 + LANE_W} ${y2}`
            : `M ${x1} ${y1} C ${x1 + GAP / 2} ${y1}, ${x2 - GAP / 2} ${y2}, ${x2} ${y2}`;
          return <path key={`${link.from}>${link.to}`} className={focus ? "m-link m-link-focus" : "m-link"} d={d} />;
        })}
        {[...placed.values()].map(({ file, x, y }) => {
          const numbers = pins.get(file.path) ?? [];
          const was = otherSteps.get(file.path);
          const isNew = Boolean(other) && !otherSteps.has(file.path);
          const moved = !isNew && other && was !== undefined && was !== file.steps;
          const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/") + 1) : "";
          const name = file.path.slice(folder.length);
          const classes = ["m-node", shown.entries.includes(file.path) && "is-start", numbers.length && "is-fail", isNew && (view === "now" ? "is-new" : "is-gone"),
            near && !near.has(file.path) && "is-dim", focus === file.path && "is-focus", marked === file.path && "is-marked"].filter(Boolean).join(" ");
          return <g key={file.path} className={classes} style={{ transform: `translate(${x}px, ${y}px)` }} data-file={file.path}
            onMouseEnter={() => setFocus(file.path)} onMouseLeave={() => setFocus(null)} onFocus={() => setFocus(file.path)} onBlur={() => setFocus(null)}
            tabIndex={0} role="button" aria-label={`${file.path}, ${linksAway(file.steps)}${numbers.length ? `, failing item ${numbers.join(", ")}` : ""}`}
            onClick={() => numbers[0] && onPin(numbers[0])} onKeyDown={(event) => { if (event.key === "Enter" && numbers[0]) onPin(numbers[0]); }}>
            <title>{`${file.path}\n${linksAway(file.steps)}, about ${file.tokens.toLocaleString("en-US")} tokens${moved ? `\n${view === "now" ? "Before your fixes" : "Now"}: ${linksAway(was ?? null)}` : ""}`}</title>
            <rect className="m-box" width={LANE_W} height={NODE_H} rx={7} />
            {folder && <text className="m-folder" x={10} y={14}>{short(folder, numbers.length ? 22 : 27)}</text>}
            <text className="m-name" x={10} y={folder ? 29 : 23}>{short(name, numbers.length > 1 ? 15 : numbers.length ? 19 : 23)}</text>
            {moved && <text className="m-was" x={LANE_W - 8} y={14} textAnchor="end">{view === "now" ? "was" : "now"} {was === null ? "unreached" : was}</text>}
            {numbers.slice(0, 3).map((number, i) => <g key={number} className="m-pin" transform={`translate(${LANE_W - 14 - i * 22}, ${NODE_H / 2 + (moved ? 5 : 0)})`}>
              <circle r={9.5} /><text y={4} textAnchor="middle">{number}</text>
            </g>)}
          </g>;
        })}
      </svg>
    </div>
    {[{ label: "Outside the project, so not on the map:", list: outside.filter((item) => item.path.startsWith("~")) },
      { label: "Not a context file now (moved or removed):", list: outside.filter((item) => !item.path.startsWith("~")) }].filter((group) => group.list.length).map((group) =>
      <p key={group.label} className="m-outside">{group.label}{" "}
        {group.list.map((item) => <span key={item.path}><code>{item.path}</code>{item.numbers.map((number) =>
          <button key={number} type="button" className="m-pin-button" onClick={() => onPin(number)} aria-label={`Failing item ${number}`}>{number}</button>)}</span>)}
      </p>)}
  </div>;
}
