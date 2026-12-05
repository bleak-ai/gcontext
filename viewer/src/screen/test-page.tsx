// The page of one test (#/project/<key>/test/<id>): the report of the prototype tests-v1, with the expected answer
// next to what the agent did. One format: cards made of bands and cells. No paragraph stands outside a cell.
//
// Parts (the short form of the Tests list uses them too)
//   ReportCard   the card with depth that holds bands and cells.
//   Band         a small label in mono, and a note at its right ("0 of 2 in the answer"). ask: a question as head.
//   Cells        two cells side by side: expected and actual. On a phone one under the other, each with its side
//                label. kind "head": the head row of a card. kind "point": a point and its mark, side by side also on a
//                phone. wide: one cell over the whole width.
//   CellKey      the small label at the top of a cell ("from your words").
import type { ReactNode } from "react";
import "./test-page.css";

// The color of a cell that differs: miss (red, missing), other (orange, another file or an opposite line), hit (green,
// the same file), old (muted, what was before).
export type CellTone = "miss" | "other" | "hit" | "old";
export type BandTone = "ok" | "bad" | "warn";

export const ReportCard = ({ children, className, data = {} }: { children: ReactNode; className?: string; data?: Record<`data-${string}`, string> }) =>
  <section className={`ps-rc${className ? ` ${className}` : ""}`} {...data}>{children}</section>;

export function Band({ label, note, tone, ask, data = {} }: { label: ReactNode; note?: ReactNode; tone?: BandTone; ask?: boolean; data?: Record<`data-${string}`, string> }) {
  return <div className={`ps-band${ask ? " ask" : ""}`} {...data}>
    <span className="ps-band-label">{label}</span>
    {note ? <span className={`ps-band-note${tone ? ` ${tone}` : ""}`}>{note}</span> : null}
  </div>;
}

export function Cells({ left, right, tones = [], sides = ["expected", "actual"], kind, wide, data = {} }: {
  left: ReactNode; right?: ReactNode; tones?: [CellTone?, CellTone?]; sides?: [string, string] | null;
  kind?: "head" | "point"; wide?: boolean; data?: Record<`data-${string}`, string>;
}) {
  const cell = (content: ReactNode, tone: CellTone | undefined, side: string | undefined, which: "l" | "r") => {
    const empty = content === null || content === undefined || content === false || content === "";
    return <div className={`ps-cell${tone && !empty ? ` ${tone}` : ""}${empty ? " empty" : ""}`} data-cell={which}>
      {!empty && side && kind !== "point" && kind !== "head" ? <span className="ps-cell-side">{side}</span> : null}
      {empty ? null : content}
    </div>;
  };
  if (wide) return <div className={`ps-cells wide${kind ? ` ${kind}` : ""}`} {...data}>{cell(left, tones[0], undefined, "l")}</div>;
  return <div className={`ps-cells${kind ? ` ${kind}` : ""}`} {...data}>
    {cell(left, tones[0], sides?.[0], "l")}
    {cell(right, tones[1], sides?.[1], "r")}
  </div>;
}

export const CellKey = ({ children }: { children: ReactNode }) => <span className="ps-cell-key">{children}</span>;

export function TestPage({ id }: { id: string }): ReactNode {
  void id;
  return null;
}
