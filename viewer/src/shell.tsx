import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { routeHash } from "./common.tsx";
import { Button } from "./components/ui/button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./components/ui/tooltip.tsx";
import { cn } from "./lib/utils.ts";

// ---------- the top bar ----------

export type Crumb = { label: string; href?: string; title?: string };

// One bar on every screen: the logo goes to the handbooks, the breadcrumbs, then the actions of the screen.
export function TopBar({ crumbs, actions }: { crumbs: Crumb[]; actions?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-3.5 border-b border-line-strong bg-background px-7" data-top-bar>
      <a href={routeHash({ screen: "instances" })} className="flex shrink-0 items-center gap-2 rounded-sm font-semibold">
        <i aria-hidden className="inline-block size-[18px] rounded-[5px] bg-[conic-gradient(from_200deg,#8fa3ff,#b9c6ff,#6f86f0,#8fa3ff)]" />
        gcontext
      </a>
      <nav aria-label="breadcrumbs" className="flex min-w-0 items-center gap-2 text-muted-foreground">
        {crumbs.map((crumb, index) => (
          <span key={index} className="flex min-w-0 items-center gap-2">
            <span aria-hidden className="text-faint">/</span>
            {crumb.href ? <a href={crumb.href} title={crumb.title} className="truncate rounded-sm hover:text-foreground">{crumb.label}</a>
              : <span title={crumb.title ?? crumb.label} className="truncate text-foreground">{crumb.label}</span>}
          </span>
        ))}
      </nav>
      <span className="flex-1" />
      <div className="flex shrink-0 items-center gap-1">
        {actions}
      </div>
    </header>
  );
}

// ---------- small parts ----------

// An icon button with its name in a tooltip.
export function IconButton({ label, onClick, children, className, ...rest }: { label: string; onClick?: () => void; children: ReactNode; className?: string } & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} className={className} onClick={(event) => { event.stopPropagation(); onClick?.(); }} {...rest}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{label}</TooltipContent>
    </Tooltip>
  );
}

// An on and off switch with its label on the right. pill: the label first, then a 28 by 16 pill. On is the calm amber of
// every switch of the app (a soft amber track with an amber edge and knob).
export function Switch({ on, onChange, label, pill }: { on: boolean; onChange: (on: boolean) => void; label: string; pill?: boolean }) {
  if (pill) {
    return (
      <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} data-switch={label}
        className="inline-flex h-7 cursor-pointer items-center gap-2 rounded-sm px-1 text-[13px] text-muted-foreground select-none hover:text-foreground">
        {label}
        <i aria-hidden className={cn("relative h-4 w-7 rounded-full transition-colors duration-150", on ? "bg-primary/15 shadow-[inset_0_0_0_1px_var(--primary)]" : "bg-line-strong")}>
          <i className={cn("absolute top-[2px] size-3 rounded-full transition-[left] duration-150", on ? "left-[14px] bg-primary" : "left-[2px] bg-popover")} />
        </i>
      </button>
    );
  }
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} data-switch={label}
      className="inline-flex cursor-pointer items-center gap-2 rounded-sm text-muted-foreground select-none hover:text-foreground">
      <i aria-hidden className={cn("relative h-4 w-7 rounded-full border transition-colors", on ? "border-primary bg-primary/15" : "bg-muted")}>
        <i className={cn("absolute top-[2px] size-2.5 rounded-full transition-[left]", on ? "left-[14px] bg-primary" : "left-[2px] bg-muted-foreground")} />
      </i>
      {label}
    </button>
  );
}

// Puts a text on the clipboard: an icon with a tooltip. The icon is a check for two seconds after the copy.
export function CopyText({ text, label, className, ...rest }: { text: string; label: string; className?: string } & Record<`data-${string}`, string | boolean | undefined>) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch { return; }
    setCopied(true);
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  };
  return (
    <IconButton label={copied ? "Copied" : label} onClick={() => void copy()} className={className} {...rest}>
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
    </IconButton>
  );
}

// ---------- the side panel ----------

// Any row of a step can open the side panel with its full record. A piece goes in the URL and shows the
// piece panel. Any other record is a key, a title, and its content; a new show swaps the content.
// current: the key of the open record, "piece:<id>" for a piece, so its row shows as selected.
export type PanelContent = { key: string; title: string; body: ReactNode };
export type PanelState = { show: (content: PanelContent) => void; close: () => void; current: string | null };
export const PanelContext = createContext<PanelState>({ show: () => {}, close: () => {}, current: null });
export const usePanel = () => useContext(PanelContext);

// The full record of one row, in a modal centered on the page (viewer/mockups/piece-modal-2.html of the tag
// before-cleanup): a scrim over the page, the card on it. A click on another row needs a close first. Escape or a click on the scrim outside the card closes it.
// actions: the controls of the record in the head, for example Edit.
// heading: what the head shows in place of the title text, for example a mono part index with a dot. The title stays the name of the modal.
// width: the width of the card in px. bare: no head, the content draws the whole card (the piece modal).
export function SidePanel({ open, title, onClose, children, actions, heading, width = 640, bare }: {
  open: boolean; title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; heading?: ReactNode; width?: number; bare?: boolean;
}) {
  const card = useRef<HTMLDivElement>(null);
  // A click closes only when it starts and ends on the scrim: a text selection dragged out of the card does not close it.
  const downOnScrim = useRef(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      // A menu or a popover that is open closes first: it marks the key as handled.
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  // The card takes the focus when it opens, unless a field in it took it first.
  useEffect(() => {
    if (open && card.current && !card.current.contains(document.activeElement)) card.current.focus({ preventScroll: true });
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(31,29,26,.32)] p-4" data-scrim
      onPointerDown={(event) => { downOnScrim.current = event.target === event.currentTarget; }}
      onClick={(event) => { if (downOnScrim.current && event.target === event.currentTarget) onClose(); downOnScrim.current = false; }}>
      <div ref={card} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} data-side-panel style={{ width }}
        className={cn("modal-in max-h-[86vh] max-w-[92vw] rounded-xl border border-line-strong bg-popover shadow-[0_24px_64px_rgba(31,29,26,.18)] outline-none",
          bare ? "flex flex-col overflow-y-auto" : "flex flex-col")}>
        {bare ? children : (
          <>
            <div className="flex items-center gap-3 px-7 pt-6 pb-2">
              <h2 className="text-[16px] font-semibold text-foreground">{heading ?? title}</h2>
              <span className="flex-1" />
              {actions}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-7">{children}</div>
            <div className="px-7 pt-2 pb-5"><EscHint /></div>
          </>
        )}
      </div>
    </div>
  );
}

// The faint hint of how a modal closes.
export function EscHint() {
  return (
    <span className="text-[12px] text-faint" data-esc-hint>
      <kbd className="rounded-[4px] border border-line-strong bg-background px-[5px] font-mono text-[11px]">esc</kbd> or click outside to close
    </span>
  );
}

// One section of the side panel: a line above, a faint title, the content.
export function PanelSection({ title, children, id }: { title?: string; children: ReactNode; id?: string }) {
  return (
    <section data-section={id} className="space-y-1.5 border-t border-line pt-5 pb-5 first:border-t-0">
      {title && <h3 className="text-[13px] font-medium text-faint">{title}</h3>}
      {children}
    </section>
  );
}
