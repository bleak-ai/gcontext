import { useLayoutEffect, useMemo, useRef, useState } from "react";
import type { HandbookFile } from "../../server/contract.js";
import { age, longDate, size, titleOf } from "./shared.tsx";
import type { BuiltInDisplay, DisplayProps } from "./types.ts";

// Squarified treemap: rows of rectangles whose aspect ratio stays near 1.
type Box = { x: number; y: number; w: number; h: number };
export function squarify<T extends { value: number }>(items: T[], x: number, y: number, w: number, h: number): Array<T & Box> {
  const total = items.reduce((sum, item) => sum + item.value, 0);
  if (!total || w <= 0 || h <= 0) return [];
  const scale = (w * h) / total;
  const rest = items.map((item) => ({ item, area: item.value * scale })).sort((a, b) => b.area - a.area);
  const out: Array<T & Box> = [];
  let row: typeof rest = [];
  const worst = (list: typeof rest, side: number) => {
    const sum = list.reduce((a, b) => a + b.area, 0);
    const most = Math.max(...list.map((i) => i.area)), least = Math.min(...list.map((i) => i.area));
    return Math.max((side * side * most) / (sum * sum), (sum * sum) / (side * side * least));
  };
  const lay = () => {
    const sum = row.reduce((a, b) => a + b.area, 0);
    if (w >= h) { const cw = sum / h; let cy = y; for (const i of row) { const ih = i.area / cw; out.push({ ...i.item, x, y: cy, w: cw, h: ih }); cy += ih; } x += cw; w -= cw; }
    else { const rh = sum / w; let cx = x; for (const i of row) { const iw = i.area / rh; out.push({ ...i.item, x: cx, y, w: iw, h: rh }); cx += iw; } y += rh; h -= rh; }
    row = [];
  };
  while (rest.length) {
    const side = Math.min(w, h);
    const next = rest[0]!;
    if (!row.length || worst(row.concat(next), side) <= worst(row, side)) { row.push(next); rest.shift(); } else lay();
  }
  if (row.length) lay();
  return out;
}

// The group of a file: its first two folders, its folder, or the top of the handbook.
const groupOf = (path: string) => { const parts = path.split("/"); return parts.length > 2 ? parts.slice(0, 2).join("/") : parts.length === 2 ? parts[0]! : "(top)"; };
const HUES = ["var(--map-1)", "var(--map-2)", "var(--map-3)", "var(--map-4)"];

// The Map display: each tile is one file, its area is its size. The tiles of a group share one color by their top folder.
// A strong color: changed in the last days. Pale: changed long ago.
function MapDisplay({ files, openFile }: DisplayProps) {
  const box = useRef<HTMLDivElement>(null);
  const [area, setArea] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setArea((now) => (now.w === element.clientWidth && now.h === element.clientHeight ? now : { w: element.clientWidth, h: element.clientHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // One hue for each top folder, in the order of the paths.
  const tops = useMemo(() => [...new Set(files.map((file) => file.path.includes("/") ? file.path.split("/")[0]! : "(top)"))].sort(), [files]);
  const hue = (key: string) => HUES[Math.max(0, tops.indexOf(key.split("/")[0]!)) % HUES.length]!;
  const groups = useMemo(() => {
    const map = new Map<string, HandbookFile[]>();
    for (const file of files) { const key = groupOf(file.path); map.set(key, [...(map.get(key) ?? []), file]); }
    return squarify([...map].map(([key, list]) => ({ key, list, value: list.reduce((sum, file) => sum + Math.max(1, file.size), 0) })), 0, 0, area.w, area.h);
  }, [files, area]);
  return <div data-display-map>
    <div ref={box} className="display-map">
      {groups.map((group) => {
        const tiles = squarify(group.list.map((file) => ({ file, value: Math.max(1, file.size) })), group.x + 2, group.y + 18, Math.max(0, group.w - 4), Math.max(0, group.h - 20));
        return <div key={group.key}>
          <div className="display-map-group" style={{ left: group.x, top: group.y, width: group.w, height: group.h }}><b title={group.key}>{group.key.split("/").pop()}</b></div>
          {tiles.map((tile) => {
            const strength = Math.max(25, 100 - age(tile.file.date) * 1.2);
            const small = tile.w < 46 || tile.h < 22;
            return <button key={tile.file.path} type="button" className="display-map-tile" data-display-file={tile.file.path} title={`${tile.file.path} (${size(tile.file.size)}, ${longDate(tile.file.date)})`}
              onClick={() => openFile(tile.file.path)}
              style={{ left: tile.x, top: tile.y, width: tile.w, height: tile.h, background: `color-mix(in oklch, ${hue(group.key)} ${strength}%, var(--card))`, color: strength >= 55 ? "var(--popover)" : "var(--foreground)" }}>
              {!small && <><span>{titleOf(tile.file)}</span>{tile.h > 40 && <span className="opacity-75">{size(tile.file.size)}</span>}</>}
              {tile.file.pending.length > 0 && <span className="display-map-pending" aria-label="A proposal to review changes this file" />}
            </button>;
          })}
        </div>;
      })}
    </div>
    <div className="mt-2.5 flex flex-wrap gap-x-[18px] gap-y-1.5 text-[12px] text-muted-foreground">
      {tops.map((top) => <span key={top}><i className="mr-1.5 inline-block size-2.5 rounded-[2px] align-[-1px]" style={{ background: hue(top) }} />{top}</span>)}
      <span>Area: file size. Strong color: changed in the last days. Pale: changed long ago.</span>
    </div>
  </div>;
}

export const map: BuiltInDisplay = {
  id: "map", name: "Map", short: "Tiles sized by file size",
  about: "Each tile is one file, its area is its size. Strong color: changed in the last days. Shows where the weight of the handbook is.",
  preview: <svg viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">
    <rect x="4" y="4" width="62" height="56" rx="3" fill="var(--map-2)" /><rect x="68" y="4" width="48" height="30" rx="3" fill="var(--map-1)" />
    <rect x="68" y="36" width="22" height="24" rx="3" fill="color-mix(in oklch, var(--map-2) 45%, var(--card))" /><rect x="92" y="36" width="24" height="24" rx="3" fill="color-mix(in oklch, var(--map-1) 55%, var(--card))" />
  </svg>,
  Component: MapDisplay,
};
