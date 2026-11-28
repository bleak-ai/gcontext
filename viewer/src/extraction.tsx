import { useContext, type ReactNode } from "react";
import { Kind, Mono, Muted, PieceContext, onActivate } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { Facts, ListEmpty, ListRow, useRowTarget } from "./list.tsx";
import { clock, type CaptureView, type Paragraph, type PieceRec, type StepResult, type StepView } from "./loader.ts";
import { PanelSection, usePanel } from "./shell.tsx";
import { discardWhy } from "./step-lines.ts";
import type { StepFrameProps } from "./step-page.tsx";

// The lists of the extraction steps (templates/design_handoff_capture 2): 1.1 the source and 1.2 what was kept. The
// gateway rules are their own page, and the discards are the Discarded filter of 1.2. The pieces that the gateway code
// check refused (src/gateway/extraction/evidence.ts) are the Refused filter: they are discards with the rule as reason.

type Of<K extends StepResult["kind"]> = Extract<StepResult, { kind: K }>;
type ListProps = Pick<StepFrameProps, "filters" | "segmented" | "children">;

// The filter of 1.2 that shows the discards. An old link to the discards step opens 1.2 on it.
export const DISCARDED = "discarded";
// The filter of 1.2 that shows the pieces refused by the gateway rules.
export const REFUSED = "refused";
// The filter of pieces that have no keep line.
export const NO_KEEP_LINE = "no-keep-line";

// The list of an extraction step for the step frame. null for any other step, or a step with no result.
export function extractionList(step: StepView, capture: CaptureView): ListProps | null {
  if (step.status !== "done") return null;
  const r = step.result;
  switch (r.kind) {
    case "source": {
      const left = r.excluded.reduce((sum, group) => sum + group.origins.length, 0);
      return {
        segmented: true,
        filters: [{ value: "read", label: "Read", count: r.paragraphs.length }, { value: "left", label: "Left out", count: left }],
        children: ({ filter }) => filter === "left" ? <LeftOut r={r} /> : <SourceList r={r} />,
      };
    }
    case "kept": {
      // Kept, then each type with its count in the order the pieces first have it, then Refused and Discarded.
      const types = [...new Set(r.pieces.map((piece) => piece.type ?? "no type"))];
      const noKeepLine = r.pieces.filter((piece) => piece.line === null);
      const discards = capture.discards;
      const refused = discards?.filter((item) => item.refused) ?? [];
      return {
        filters: [
          { value: "kept", label: "Kept", count: r.pieces.length },
          ...types.map((type) => ({ value: `type:${type}`, label: type, count: r.pieces.filter((piece) => (piece.type ?? "no type") === type).length })),
          ...(noKeepLine.length ? [{ value: NO_KEEP_LINE, label: "No keep line", count: noKeepLine.length }] : []),
          ...(refused.length ? [{ value: REFUSED, label: "Refused", count: refused.length, tone: "warn" as const }] : []),
          ...(discards ? [{ value: DISCARDED, label: "Discarded", count: discards.length - refused.length }] : []),
        ],
        children: ({ filter }) => filter === DISCARDED ? <DiscardList capture={capture} refused={false} /> : filter === REFUSED ? <DiscardList capture={capture} refused /> : <KeptList r={r} filter={filter} />,
      };
    }
    default: return null;
  }
}

// ---------- 1.1 the source ----------

// Read: the parts of the source as on the load of the session, each with its kind and origin. A click opens the part
// in the side panel.
export function SourceList({ r }: { r: Pick<Of<"source">, "paragraphs"> }) {
  if (!r.paragraphs.length) return <ListEmpty>The source has no entries</ListEmpty>;
  return r.paragraphs.map((paragraph) => <PartRow key={paragraph.index} paragraph={paragraph} />);
}

// One part: the index, the first line with the kind and the origin under it, then the time.
function PartRow({ paragraph }: { paragraph: Paragraph }) {
  const panel = usePanel();
  const key = `source:${paragraph.index}`;
  const open = () => panel.show({ key, title: `#${paragraph.index}`, body: <SourcePanel paragraph={paragraph} /> });
  const { ref, selected } = useRowTarget(key, open);
  return (
    <div ref={ref} id={`para-${paragraph.index}`} role="button" tabIndex={0} aria-pressed={selected} data-row={key} data-selected={selected || undefined}
      onClick={open} onKeyDown={(event) => { if (event.target === event.currentTarget) onActivate(open)(event); }}
      className={cn("-mx-3 grid cursor-pointer grid-cols-[44px_minmax(0,1fr)_auto] items-baseline gap-x-3.5 rounded-[10px] border-t border-line px-3 py-2.5 first:border-t-0 hover:bg-card",
        selected && "bg-muted hover:bg-muted")}>
      <span className="font-mono text-[12px] text-faint tabular-nums">#{paragraph.index}</span>
      <span className="flex min-w-0 flex-col gap-[3px]">
        <span className="truncate">{paragraph.firstLine || <Muted>empty</Muted>}</span>
        {(paragraph.kind || paragraph.origin) && (
          <span className="flex min-w-0 gap-2.5 text-[12px] text-faint" data-row-details>
            {paragraph.kind && <span className="shrink-0">{paragraph.kind}</span>}
            {paragraph.origin && <span className="min-w-0 truncate font-mono" title={paragraph.origin}>{paragraph.origin}</span>}
          </span>
        )}
      </span>
      <span className="text-[13px] text-faint tabular-nums">{clock(paragraph.at) || "no time"}</span>
    </div>
  );
}

export function SourcePanel({ paragraph }: { paragraph: Paragraph }) {
  return (
    <>
      <PanelSection>
        <p className="leading-relaxed break-words whitespace-pre-wrap">{paragraph.text || <Muted>empty</Muted>}</p>
      </PanelSection>
      <PanelSection>
        <PartFacts paragraph={paragraph} />
      </PanelSection>
    </>
  );
}

// The facts of one part. The kind is a word of the adapter, shown as a muted data word. A part with no kind has no kind row.
export function PartFacts({ paragraph }: { paragraph: Paragraph }) {
  const kind: [string, ReactNode][] = paragraph.kind ? [["Kind", <Kind kind={paragraph.kind} />]] : [];
  return (
    <Facts rows={[
      ...kind,
      ["Time", clock(paragraph.at) || <Muted>no time</Muted>],
      ["Origin", paragraph.origin ? <Mono>{paragraph.origin}</Mono> : <Muted>no origin</Muted>],
    ]} />
  );
}

// How many origins a rule of Left out shows before "and N more".
const ORIGINS_SHOWN = 3;

// Left out: one row per rule of the adapter, its first origins and "and N more", the count on the right.
export function LeftOut({ r }: { r: Pick<Of<"source">, "excluded"> }) {
  if (!r.excluded.length) return <ListEmpty>The reader left nothing out</ListEmpty>;
  return r.excluded.map((group) => (
    <div key={group.rule} data-left-out={group.rule}
      className="-mx-3 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 rounded-[10px] border-t border-line px-3 py-3 first:border-t-0">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="text-pretty">{group.rule}</span>
        <span className="flex min-w-0 flex-col gap-0.5 font-mono text-[12px] text-faint">
          {group.origins.slice(0, ORIGINS_SHOWN).map((origin) => <span key={origin} className="truncate" title={origin}>{origin}</span>)}
          {group.origins.length > ORIGINS_SHOWN && <span className="font-sans">and {group.origins.length - ORIGINS_SHOWN} more</span>}
        </span>
      </div>
      <span className="text-[13px] text-faint tabular-nums">{group.origins.length}</span>
    </div>
  ));
}

// ---------- 1.2 what was kept ----------

// filter: "kept" for every piece, or "type:<type>" for the pieces of one type.
function KeptList({ r, filter }: { r: Of<"kept">; filter: string }) {
  const openPiece = useContext(PieceContext);
  if (!r.pieces.length) return <ListEmpty>No pieces</ListEmpty>;
  const shown = filter === NO_KEEP_LINE ? r.pieces.filter((piece) => piece.line === null)
    : filter.startsWith("type:") ? r.pieces.filter((piece) => `type:${piece.type ?? "no type"}` === filter) : r.pieces;
  return shown.map((piece) => <KeptRow key={piece.id} piece={piece} open={() => openPiece(piece.id)} />);
}

// One piece: its full text and its ID, its type on the right. The rest (its keep line, the words of the source it rests
// on, and what the addition did with it) is in the piece modal: a click opens it.
function KeptRow({ piece, open }: { piece: PieceRec; open: () => void }) {
  return (
    <ListRow stack rowKey={`piece:${piece.id}`} open={open} data={{ "data-kept-piece": piece.id }}
      right={<span className="text-[13px] whitespace-nowrap">{piece.type ?? "no type"}</span>}>
      <span className="leading-[1.5] text-pretty break-words whitespace-pre-line">{piece.text || "no text"}</span>
      <span className="truncate font-mono text-[12px] text-faint">{piece.id}</span>
    </ListRow>
  );
}

// Discarded: each discard with why it was dropped, in the words of the rules or of the call. Refused: the pieces that
// the gateway code check refused, each with the rule. Not clickable.
export function DiscardList({ capture, refused }: { capture: CaptureView; refused: boolean }) {
  const discards = (capture.discards ?? []).filter((item) => item.refused === refused);
  if (!discards.length) return <ListEmpty>{refused ? "No piece refused by the rules" : "No discards"}</ListEmpty>;
  return discards.map((item, index) => (
    <div key={index} data-discard={item.refused ? "refused" : item.line ?? "no ban"} className="-mx-2.5 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 rounded-[10px] border-t border-line px-2.5 py-3.5 first:border-t-0">
      <div className="flex min-w-0 flex-col gap-1">
        <span className="leading-[1.5] text-pretty break-words whitespace-pre-line">{item.what || "no text"}</span>
        <span className={cn("text-[13px] text-pretty", item.refused ? "text-warn" : "text-muted-foreground")}>{discardWhy(capture, item)}</span>
      </div>
      <span className="text-[13px] whitespace-nowrap text-faint">{item.refused ? "refused" : item.line ? "drop line" : "no drop line"}</span>
    </div>
  ));
}
