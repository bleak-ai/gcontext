import { useContext, useEffect, useRef, type ReactNode } from "react";
import { TargetContext, onActivate } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { usePanel } from "./shell.tsx";

// The lists of the step pages. Every row shows its full information: there is no Details switch. The one exception is
// the kept row of 1.2: the piece text and ID only, its reasons and quotes are in the side panel.

export type ListRowProps = {
  // The key of the record in the side panel. The row is selected while its record is open, and a link
  // from another step opens the row by this key.
  rowKey?: string;
  // Opens the full record. A row with no open is plain text.
  open?: () => void;
  // The main text. It wraps.
  children: ReactNode;
  // A short value on the right, for example the type of a piece.
  right?: ReactNode;
  // Small lines under the text, for example the origin of a part.
  extra?: ReactNode[];
  // An amber row: something to look at, for example a keep line that no piece uses.
  warn?: boolean;
  id?: string;
  data?: Record<`data-${string}`, string>;
  // The children are lines under each other, each with its own clamp, for example the text and the ID of a piece.
  stack?: boolean;
};

// A row that a link can ask for: when the target of the page is its key, the row opens its record and comes on
// screen. It gives the ref of the row and whether its record is open in the side panel.
export function useRowTarget(rowKey: string | undefined, open: (() => void) | undefined) {
  const panel = usePanel();
  const { target, done } = useContext(TargetContext);
  const ref = useRef<HTMLDivElement>(null);
  // A link asked for this row: open it, then bring it on screen once the page is at its place.
  useEffect(() => {
    if (!target || !rowKey || target.key !== rowKey || !open) return;
    open();
    done();
    const row = ref.current;
    window.requestAnimationFrame(() => row?.scrollIntoView({ block: "center" }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, rowKey]);
  return { ref, selected: !!rowKey && panel.current === rowKey };
}

// One row of a list: the text and a short value on the right, the small lines under them. A click or Enter opens the
// side panel.
export function ListRow({ rowKey, open, children, right, extra, warn, id, data, stack }: ListRowProps) {
  const { ref, selected } = useRowTarget(rowKey, open);
  const shown = (extra ?? []).filter((item) => item !== null && item !== undefined && item !== false && item !== "");
  return (
    <div ref={ref} id={id} {...data}
      role={open ? "button" : undefined} tabIndex={open ? 0 : undefined} aria-pressed={open ? selected : undefined}
      onClick={open} onKeyDown={open ? (event) => { if (event.target === event.currentTarget) onActivate(open)(event); } : undefined} data-row={rowKey ?? ""} data-selected={selected || undefined}
      className={cn("-mx-2.5 grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 rounded-[10px] border-t border-line px-2.5 py-3.5 first:border-t-0",
        open && "cursor-pointer hover:bg-card", selected && "bg-muted hover:bg-muted", warn && "text-warn")}>
      <span className={cn("min-w-0", stack ? "flex flex-col gap-1" : "break-words whitespace-pre-line")}>{children}</span>
      <span className={cn("min-w-[80px] text-right tabular-nums", warn ? "text-warn" : "text-faint")}>{right}</span>
      {shown.length > 0 && (
        <span className="col-span-2 mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-faint" data-row-details>
          {shown.map((item, index) => <span key={index} className="min-w-0">{item}</span>)}
        </span>
      )}
    </div>
  );
}

// A group of rows under a title, with its count after it.
export function ListGroup({ title, count, note, warn, children, data }: {
  title: ReactNode; count?: number; note?: ReactNode; warn?: boolean; children: ReactNode; data?: Record<`data-${string}`, string>;
}) {
  return (
    <section className="mt-10 first:mt-1" {...data}>
      <h3 className="flex flex-wrap items-baseline gap-x-2 pb-1.5 text-[13px] font-medium text-faint">
        <span className={cn(warn && "text-warn")}>{title}</span>
        {count !== undefined && <span className={cn("font-normal tabular-nums", warn ? "text-warn" : "text-faint")}>{count}</span>}
        {note && <span className="font-normal text-faint">{note}</span>}
      </h3>
      {children}
    </section>
  );
}

// The filter above a list: a small segmented control, one option on. The first option is the default.
// text: plain text options with no track, the selected one on bg-muted, for the filter of a step by type.
// optional: no option has to be on. A click on the option that is on turns it off, and the value is "" (every row).
export type FilterOption = { value: string; label: string; count?: number; tone?: "warn" };
export function Filter({ options, value, onChange, text, optional }: { options: FilterOption[]; value: string; onChange: (value: string) => void; text?: boolean; optional?: boolean }) {
  const pick = (next: string) => onChange(optional && next === value ? "" : next);
  if (text) {
    return (
      <div role="radiogroup" aria-label="filter the list" className="flex flex-wrap items-center gap-0.5" data-list-filter>
        {options.map((item) => (
          <button key={item.value} type="button" role="radio" aria-checked={value === item.value} onClick={() => pick(item.value)} data-filter={item.value}
            className={cn("h-[26px] cursor-pointer rounded-[7px] px-[9px] text-[13px] text-muted-foreground hover:text-foreground", value === item.value && "bg-muted text-foreground")}>
            {item.label}{item.count !== undefined && <span className="ml-1.5 text-faint tabular-nums">{item.count}</span>}
          </button>
        ))}
      </div>
    );
  }
  return (
    <div role="radiogroup" aria-label="filter the list" className="flex items-center gap-0.5 rounded-[9px] bg-muted p-[3px]" data-list-filter>
      {options.map((item) => (
        <button key={item.value} type="button" role="radio" aria-checked={value === item.value} onClick={() => pick(item.value)} data-filter={item.value}
          className={cn("h-7 cursor-pointer rounded-[7px] px-3 text-[13px] text-muted-foreground hover:text-foreground", value === item.value && "bg-popover text-foreground shadow-[0_1px_2px_rgba(31,29,26,0.08)]")}>
          {item.label}{item.count !== undefined && <span className={cn("ml-1.5 tabular-nums", item.tone === "warn" ? "text-warn" : "text-faint")}>{item.count}</span>}
        </button>
      ))}
    </div>
  );
}

// A list with no row.
export const ListEmpty = ({ children }: { children: ReactNode }) => <p className="py-2.5 text-muted-foreground" data-list-empty>{children}</p>;

// The facts of a record in the side panel: a muted name, then the value.
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <div className="grid grid-cols-[90px_minmax(0,1fr)] gap-x-3 gap-y-1.5">
      {rows.map(([name, value]) => (
        <span key={name} className="contents">
          <span className="text-muted-foreground">{name}</span>
          <span className="min-w-0 break-words">{value}</span>
        </span>
      ))}
    </div>
  );
}
