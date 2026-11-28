// The drawings of the folder visuals, ported from the approved
// mockups ("Own part" mode). The texts of the parts
// (description, topic, prefix) are in viewer/server/visual-catalogue.ts. This file holds only the shapes, the palettes,
// and the code that puts them together as SVG text.
import { ADDITIONS, BASES, FALLBACK_BASE } from "../../server/visual-catalogue.js";

export type Palette = { ink: string; mid: string; pale: string; accent: string };
type Outline = { d: string; fill?: "mid"; extra?: (c: Palette) => string };
// outline: the silhouette paths. face: [x, y, r] of the disc of the first addition. corner: the centre of the badge of the second.
type BaseDrawing = { outline: Outline[]; details: (c: Palette) => string; face: [number, number, number]; corner: [number, number] };

const paper = "#fff9e9";
// The colour family of each top folder, in the order of the branch hues of the Branches display (--map-1 to --map-4).
export const PALETTES: Palette[] = [
  { ink: "#365b73", mid: "#7b9eb3", pale: "#e3edf0", accent: "#a87a3b" }, // blue
  { ink: "#315b45", mid: "#759b79", pale: "#e5ecd9", accent: "#ae7b39" }, // green
  { ink: "#76561f", mid: "#c19c5c", pale: "#f4e8cf", accent: "#4f6b7a" }, // ochre
  { ink: "#5b3f5d", mid: "#9c7f9d", pale: "#efe5ee", accent: "#b0803d" }, // plum
];

// Bases, in the box 0 0 240 200.
export const BASE_DRAWINGS: Record<string, BaseDrawing> = {
  ticket: {
    outline: [{ d: 'M48 29H188Q201 29 201 42V78C180 78 180 104 201 104V145Q201 158 188 158H48Q35 158 35 145V104C56 104 56 78 35 78V42Q35 29 48 29Z' }],
    details: c => `<path d="M176 46V142" stroke="${c.ink}" stroke-width="2" stroke-dasharray="3 5"/><path d="M86 134H142M98 143H130" stroke="${c.ink}" stroke-width="3" stroke-linecap="round"/>`,
    face: [114, 84, 32], corner: [196, 152] },
  connector: {
    outline: [
      { d: 'M43 30H112V75H128a15 15 0 0 1 0 30H112V156H43Q30 156 30 143V43Q30 30 43 30Z' },
      { d: 'M149 30H201Q214 30 214 43V143Q214 156 201 156H149V109H129a19 19 0 0 0 0-38H149Z', fill: 'mid' }],
    details: c => `<path d="M48 136H96M164 136H198" stroke="${c.ink}" stroke-width="3" stroke-linecap="round"/>`,
    face: [72, 90, 28], corner: [206, 152] },
  terminal: {
    outline: [{ d: 'M52 38H188Q200 38 200 50V150Q200 162 188 162H52Q40 162 40 150V50Q40 38 52 38Z' }],
    details: c => `<path d="M52 38H188Q200 38 200 50V62H40V50Q40 38 52 38Z" fill="${c.mid}" stroke="${c.ink}" stroke-width="3"/><circle cx="56" cy="50" r="3.5" fill="${paper}"/><circle cx="68" cy="50" r="3.5" fill="${paper}"/><circle cx="80" cy="50" r="3.5" fill="${paper}"/><path d="M58 86L72 97L58 108M80 108H104" fill="none" stroke="${c.ink}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M58 132H96M58 146H84" stroke="${c.mid}" stroke-width="3" stroke-linecap="round"/>`,
    face: [152, 112, 30], corner: [196, 158] },
  database: {
    outline: [{ d: 'M50 52a70 18 0 0 1 140 0V140a70 18 0 0 1-140 0Z' }],
    details: c => `<path d="M50 82a70 18 0 0 0 140 0M50 112a70 18 0 0 0 140 0" fill="none" stroke="${c.mid}" stroke-width="3"/><ellipse cx="120" cy="52" rx="70" ry="18" fill="${paper}" stroke="${c.ink}" stroke-width="3"/>`,
    face: [120, 120, 26], corner: [186, 152] },
  server: {
    outline: [{ d: 'M62 32H178Q190 32 190 44V150Q190 162 178 162H62Q50 162 50 150V44Q50 32 62 32Z' }],
    details: c => `<path d="M50 75H190M50 119H190" stroke="${c.ink}" stroke-width="3"/><circle cx="66" cy="54" r="4.5" fill="${c.accent}"/><circle cx="66" cy="97" r="4.5" fill="${c.accent}"/><circle cx="66" cy="141" r="4.5" fill="${c.accent}"/><path d="M152 50H174M152 58H174M152 93H174M152 101H174M152 137H174M152 145H174" stroke="${c.mid}" stroke-width="3" stroke-linecap="round"/>`,
    face: [112, 97, 28], corner: [188, 158] },
  calendar: {
    outline: [{ d: 'M56 42H184Q196 42 196 54V150Q196 162 184 162H56Q44 162 44 150V54Q44 42 56 42Z' }],
    details: c => {
      let dots = '';
      for (const x of [62, 78, 162, 178]) for (const y of [94, 112, 130, 148]) dots += `<circle cx="${x}" cy="${y}" r="3.2" fill="${c.mid}"/>`;
      return `<path d="M56 42H184Q196 42 196 54V74H44V54Q44 42 56 42Z" fill="${c.mid}" stroke="${c.ink}" stroke-width="3"/><path d="M82 30V54M158 30V54" stroke="${c.ink}" stroke-width="6" stroke-linecap="round"/>` + dots;
    },
    face: [120, 118, 30], corner: [192, 158] },
  building: {
    outline: [{ d: 'M56 164V58L120 30L184 58V164Z' }],
    details: c => {
      let w = '';
      for (const y of [76, 104, 132]) for (const x of [66, 158]) w += `<rect x="${x}" y="${y}" width="16" height="14" rx="2" fill="${paper}" stroke="${c.ink}" stroke-width="2"/>`;
      return w + `<path d="M106 164V142Q106 136 112 136H128Q134 136 134 142V164" fill="${c.mid}" stroke="${c.ink}" stroke-width="3"/>`;
    },
    face: [120, 94, 28], corner: [184, 158] },
  envelope: {
    outline: [{ d: 'M52 50H188Q200 50 200 62V146Q200 158 188 158H52Q40 158 40 146V62Q40 50 52 50Z' }],
    details: c => `<path d="M44 56L120 112L196 56" fill="none" stroke="${c.ink}" stroke-width="3" stroke-linejoin="round"/><path d="M44 154L100 106M196 154L140 106" stroke="${c.mid}" stroke-width="3" stroke-linecap="round"/>`,
    face: [120, 112, 26], corner: [194, 152] },
  'chat-bubble': {
    outline: [
      { d: 'M146 84H188Q202 84 202 98V134Q202 148 188 148H184V166L166 148H146Q132 148 132 134V98Q132 84 146 84Z', fill: 'mid' },
      { d: 'M58 36H156Q172 36 172 52V104Q172 120 156 120H96L72 142V120H58Q42 120 42 104V52Q42 36 58 36Z' }],
    details: c => `<circle cx="152" cy="134" r="3.5" fill="${paper}"/><circle cx="166" cy="134" r="3.5" fill="${paper}"/><circle cx="180" cy="134" r="3.5" fill="${paper}"/>`,
    face: [107, 78, 28], corner: [184, 54] },
  toolbox: {
    outline: [{ d: 'M46 80H194Q200 80 200 86V158Q200 166 192 166H48Q40 166 40 158V86Q40 80 46 80Z' }],
    details: c => `<path d="M90 80V60Q90 52 98 52H142Q150 52 150 60V80" fill="none" stroke="${c.ink}" stroke-width="7" stroke-linecap="round"/><path d="M40 104H200" stroke="${c.ink}" stroke-width="3"/><rect x="110" y="96" width="20" height="16" rx="3" fill="${c.accent}" stroke="${c.ink}" stroke-width="2"/>`,
    face: [120, 138, 22], corner: [196, 160] },
  coins: {
    outline: [
      { d: 'M116 96a40 10 0 0 1 80 0V150a40 10 0 0 1-80 0Z',
        extra: c => `<path d="M116 114a40 10 0 0 0 80 0M116 132a40 10 0 0 0 80 0" fill="none" stroke="${c.mid}" stroke-width="2.5"/><ellipse cx="156" cy="96" rx="40" ry="10" fill="${paper}" stroke="${c.ink}" stroke-width="3"/>` },
      { d: 'M44 54a40 10 0 0 1 80 0V150a40 10 0 0 1-80 0Z',
        extra: c => `<path d="M44 72a40 10 0 0 0 80 0M44 90a40 10 0 0 0 80 0M44 108a40 10 0 0 0 80 0M44 126a40 10 0 0 0 80 0" fill="none" stroke="${c.mid}" stroke-width="2.5"/><ellipse cx="84" cy="54" rx="40" ry="10" fill="${paper}" stroke="${c.ink}" stroke-width="3"/>` }],
    details: () => '', face: [84, 104, 24], corner: [190, 158] },
  shield: {
    outline: [{ d: 'M120 30L188 52V100C188 136 160 156 120 168C80 156 52 136 52 100V52Z' }],
    details: c => `<path d="M120 30L188 52V100C188 136 160 156 120 168Z" fill="${c.mid}" opacity=".4"/><path d="M120 44L176 62V100C176 128 154 145 120 155C86 145 64 128 64 100V62Z" fill="none" stroke="${c.ink}" stroke-width="2"/>`,
    face: [120, 96, 30], corner: [182, 150] },
  cloud: {
    outline: [{ d: 'M70 150Q40 150 40 124Q40 98 68 94Q70 58 106 54Q138 50 152 78Q162 70 176 74Q198 82 196 104Q212 112 208 130Q204 150 180 150Z' }],
    details: c => `<path d="M80 138H170" stroke="${c.mid}" stroke-width="3" stroke-linecap="round"/>`,
    face: [124, 106, 28], corner: [196, 150] },
  box: {
    outline: [{ d: 'M46 78H194V158Q194 166 186 166H54Q46 166 46 158Z' }],
    details: c => `<path d="M46 78L30 54H98L112 78Z M194 78L210 54H142L128 78Z" fill="${c.mid}" stroke="${c.ink}" stroke-width="3" stroke-linejoin="round"/><path d="M96 148H144" stroke="${c.mid}" stroke-width="3" stroke-linecap="round"/>`,
    face: [120, 116, 26], corner: [192, 160] }
};

export const ADDITION_ICONS: Record<string, string> = {
  headset: '<path d="M-19 3V-3a19 19 0 0 1 38 0V7"/><rect x="-23" y="0" width="8" height="16" rx="4"/><rect x="15" y="0" width="8" height="16" rx="4"/><path d="M19 16v4a7 7 0 0 1-7 7H4"/><path d="M-1 27H5" stroke-width="5"/>',
  check: '<circle cx="-4" cy="-4" r="14"/><path d="M6 6L20 20" stroke-width="5"/>',
  fix: '<path d="M-3-20a12 12 0 0 0-10 18L-24 12a6 6 0 0 0 9 8L-2 5a12 12 0 0 0 14-16L5-4L-3-12Z"/>',
  escalate: '<circle cx="-14" cy="-3" r="6"/><path d="M-27 26V18a13 13 0 0 1 26 0V26Z"/><circle cx="13" cy="-16" r="6"/><path d="M2 5a11 11 0 0 1 22 0V13H7"/><path d="M28-7V1M24-3H32"/>',
  plug: '<path d="M-14-9H14V0a14 14 0 0 1-28 0ZM-8-23V-9M8-23V-9M0 14V24M-20-9H20"/>',
  maintain: '<path d="M-20-2A21 21 0 0 1 13-18M20 3A21 21 0 0 1-13 19M-21-13V-1H-9M21 14V2H9"/><path d="M-1-12a7 7 0 0 0-7 10L-15 8a4 4 0 0 0 6 5L0 3a7 7 0 0 0 9-10L4-3L-1-7Z"/>',
  secure: '<rect x="-15" y="-4" width="30" height="24" rx="4"/><path d="M-9-4V-11a9 9 0 0 1 18 0V-4M0 5V11"/>',
  launch: '<path d="M0-24C11-15 13 0 8 10H-8C-13 0-11-15 0-24Z"/><circle cx="0" cy="-7" r="4"/><path d="M-8 2L-17 11V17L-8 12M8 2L17 11V17L8 12M-4 15L0 23L4 15"/>',
  debug: '<ellipse cx="0" cy="5" rx="10" ry="13"/><path d="M-6-9a6 6 0 0 1 12 0M0-8V18M-10 1H-19M10 1H19M-9 11L-16 17M9 11L16 17M-9-4L-16-10M9-4L16-10"/>',
  notify: '<path d="M-15 10C-12 6-12 1-12-5a12 12 0 0 1 24 0c0 6 0 11 3 15Z"/><path d="M-5 15a5 5 0 0 0 10 0M0-17V-21"/>',
  price: '<path d="M-21-7V-21H-7L21 7L7 21Z"/><circle cx="-13" cy="-13" r="3"/>',
  history: '<path d="M-18 0A18 18 0 1 0-12.7-12.7"/><path d="M-13-21V-12H-4M0-9V0L8 5"/>',
  track: '<path d="M-21-21V19H21"/><path d="M-14 9L-4-1L4 5L17-9M9-9H17V-1"/>',
  write: '<path d="M-17 17L-15 7L8-16L16-8L-7 15Z"/><path d="M3-11L11-3"/>',
  plan: '<path d="M-20-13L-16-9L-9-17M-20 1L-16 5L-9-3M-2-12H20M-2 2H20M-2 16H20M-20 16H-11"/>',
  incident: '<path d="M0-21L21 17H-21Z"/><path d="M0-6V5M0 10V11"/>',
  automate: '<path d="M5-23L-13 3H0L-5 23L13-3H0Z"/>',
  schedule: '<rect x="-19" y="-14" width="38" height="33" rx="4"/><path d="M-19-4H19M-9-20V-9M9-20V-9M-8 8L-2 13L9 3"/>',
  pay: '<path d="M8-9C5-13-8-13-8-6C-8 2 8-2 8 6C8 13-5 13-9 9M0-17V-12M0 12V17"/>',
  backup: '<path d="M-19-19H10L19-10V19H-19Z"/><path d="M-11-19V-7H6V-19"/><rect x="-11" y="4" width="22" height="15"/>'
};

// A composed visual: the base of the top folder, the addition of a subfolder, the addition of a sub-subfolder.
export type Composed = { base: string; a1?: string; a2?: string };

// true: every part of the catalogue has its drawing. The proof checks it.
export const drawsEveryPart = () => [...BASES, FALLBACK_BASE].every((part) => BASE_DRAWINGS[part.id]) && ADDITIONS.every((part) => ADDITION_ICONS[part.id]);
export const hasBase = (id: string) => !!BASE_DRAWINGS[id];
export const hasAddition = (id: string) => !!ADDITION_ICONS[id];

function drawBase(b: BaseDrawing, c: Palette): string {
  let s = "";
  for (const o of b.outline) {
    s += `<path d="${o.d}" fill="${o.fill === "mid" ? c.mid : c.pale}" stroke="${c.ink}" stroke-width="3" stroke-linejoin="round"/>`;
    if (o.extra) s += o.extra(c);
  }
  return s + b.details(c);
}
const iconGroup = (icon: string, colour: string) => `<g class="vis-icon" fill="none" stroke="${colour}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round">${icon}</g>`;

// The inner SVG of a composed visual. small: the tree size, with a larger disc and badge so they stay readable.
function compose(v: Composed, c: Palette, small: boolean): string {
  const b = BASE_DRAWINGS[v.base];
  if (!b) return "";
  let s = drawBase(b, c);
  const a1 = v.a1 && ADDITION_ICONS[v.a1], a2 = v.a2 && ADDITION_ICONS[v.a2];
  if (a1) {
    const [x, y, r0] = b.face; const r = small ? r0 * 1.3 : r0;
    s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${paper}" stroke="${c.ink}" stroke-width="2.5"/><g transform="translate(${x} ${y}) scale(${(r / 31).toFixed(3)})">${iconGroup(a1, c.ink)}</g>`;
  }
  if (a2) {
    let [x, y] = b.corner; const r = small ? 44 : 25;
    if (small) { x -= 22; y -= 18; }
    s += `<circle cx="${x}" cy="${y}" r="${r}" fill="${c.ink}" stroke="${paper}" stroke-width="3"/><g transform="translate(${x} ${y}) scale(${(r / 35).toFixed(3)})">${iconGroup(a2, paper)}</g>`;
  }
  return s;
}

// The large visual of the side panel: the whole composition.
export const bigVisual = (v: Composed, c: Palette) => `<svg viewBox="0 0 240 200" xmlns="http://www.w3.org/2000/svg">${compose(v, c, false)}</svg>`;

// The own part of a folder at tree size, width w: a top folder its base, a subfolder its addition on a light tile in
// the branch colour, a sub-subfolder its addition on a dark tile. "" when the part has no drawing.
export function ownPart(slot: "base" | "a1" | "a2", part: string, c: Palette, w: number): string {
  const h = Math.round(w * 0.82);
  if (slot === "base") return BASE_DRAWINGS[part] ? `<svg class="vis-small" width="${w}" height="${h}" viewBox="18 10 220 180" xmlns="http://www.w3.org/2000/svg">${compose({ base: part }, c, true)}</svg>` : "";
  const icon = ADDITION_ICONS[part];
  if (!icon) return "";
  const dark = slot === "a2";
  return `<svg class="vis-small" width="${w}" height="${h}" viewBox="-40 -33 80 66" xmlns="http://www.w3.org/2000/svg"><rect x="-38" y="-31" width="76" height="62" rx="12" fill="${dark ? c.ink : c.pale}" stroke="${c.ink}" stroke-width="2"/><g transform="scale(.95)">${iconGroup(icon, dark ? paper : c.ink)}</g></svg>`;
}
