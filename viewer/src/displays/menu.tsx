import { useState, type ReactNode } from "react";
import { ChevronDown, Plus, X } from "lucide-react";
import type { SavedDisplay } from "../../server/contract.js";
import { Button } from "../components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover.tsx";
import { Input } from "../components/ui/input.tsx";
import { SidePanel } from "../shell.tsx";
import { exampleOf } from "./compile.ts";
import guide from "./guide.md?raw";
import { BUILT_IN } from "./index.ts";
import { compileOnce } from "./person.tsx";

const PERSON_PREVIEW = <svg viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">
  <text x="60" y="40" textAnchor="middle" fontFamily="var(--font-mono)" fontSize="20" fill="currentColor" opacity=".7">{"</>"}</text>
</svg>;

// One tile of the menu: its preview picture, its name, and its short line. A display of a person has a remove ×.
function Tile({ id, name, short, preview, current, onPick, onRemove }: { id: string; name: string; short: string; preview: ReactNode; current: boolean; onPick: () => void; onRemove?: () => void }) {
  return <div className="relative min-w-0">
    <button type="button" className="display-tile" aria-current={current} data-display-option={id} onClick={onPick}>
      <span className="display-tile-preview">{preview}</span>
      <b className="text-[13px] font-semibold">{name}</b>
      <small className="text-[12px] leading-[1.35] text-muted-foreground">{short}</small>
    </button>
    {onRemove && <button type="button" className="display-tile-remove" aria-label={`Remove ${name}`} title="Remove" data-display-remove={id} onClick={onRemove}><X size={12} aria-hidden="true" /></button>}
  </div>;
}

// The Display button and its menu: the built-in displays, then the displays of the person with the New display tile.
export function DisplayMenu({ current, mine, onPick, onRemove, onNew }: {
  current: { id: string; name: string }; mine: SavedDisplay[] | null; onPick: (id: string) => void; onRemove: (id: string) => void; onNew: () => void;
}) {
  const [open, setOpen] = useState(false);
  const pick = (id: string) => { onPick(id); setOpen(false); };
  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" className="display-button" data-display-button={current.id}>
        <span className="text-faint">Display</span><b className="font-semibold">{current.name}</b><ChevronDown size={14} className="text-muted-foreground" aria-hidden="true" />
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" className="w-[min(560px,calc(100vw-32px))] rounded-xl p-3" data-display-menu>
      <h3 className="mx-1 mt-1 mb-2.5 text-[12px] font-medium text-faint">Displays</h3>
      <div className="display-tiles">
        {BUILT_IN.map((display) => <Tile key={display.id} id={display.id} name={display.name} short={display.short} preview={display.preview} current={display.id === current.id} onPick={() => pick(display.id)} />)}
      </div>
      <h3 className="mx-1 mt-3.5 mb-2.5 text-[12px] font-medium text-faint">Yours</h3>
      <div className="display-tiles">
        {(mine ?? []).map((display) => <Tile key={display.id} id={display.id} name={display.name} short="Your display" preview={PERSON_PREVIEW} current={display.id === current.id} onPick={() => pick(display.id)} onRemove={() => onRemove(display.id)} />)}
        <button type="button" className="display-tile display-tile-new" data-display-new onClick={() => { setOpen(false); onNew(); }}>
          <Plus size={24} aria-hidden="true" /><b className="text-[13px] font-semibold">New display</b><small className="text-[12px] text-muted-foreground">Paste your own React code</small>
        </button>
      </div>
    </PopoverContent>
  </Popover>;
}

// Copy a text. A page on a plain http address of another host has no clipboard API: the text is copied through a hidden
// field then.
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const field = document.createElement("textarea");
    field.value = text;
    document.body.append(field);
    field.select();
    document.execCommand("copy");
    field.remove();
  }
}

// New display: the guide with a copy button, a name, the code, and Add this display. The code compiles before the save.
// A compile error shows under the button, and nothing is saved.
export function NewDisplay({ open, onClose, onAdd }: { open: boolean; onClose: () => void; onAdd: (name: string, code: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const close = () => { setError(""); onClose(); };
  const add = async () => {
    if (!name.trim()) { setError("Give the display a name."); return; }
    if (!code.trim()) { setError("Paste the code of the display."); return; }
    setBusy(true); setError("");
    try { await compileOnce(code); await onAdd(name.trim(), code); setName(""); setCode(""); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  };
  return <SidePanel open={open} title="New display" onClose={close} width={1080} bare>
    <div className="p-5" data-new-display>
      <div className="mb-3.5 flex items-center gap-3">
        <h2 className="flex-1 text-[17px] font-semibold">New display</h2>
        <Button variant="outline" size="sm" onClick={close}>Cancel</Button>
      </div>
      <div className="grid grid-cols-1 gap-5 min-[800px]:grid-cols-2">
        <div className="min-w-0">
          <h4 className="mb-1.5 text-[13px] font-semibold">1. Get the code</h4>
          <p className="mb-2.5 text-[13px] text-muted-foreground">Copy these instructions and give them to an AI with your idea, for example "a timeline of the folders" or "a map of the cities". Or write the code yourself.</p>
          <Button variant="outline" size="sm" className="mb-2" data-copy-guide onClick={() => { void copyText(guide).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }); }}>{copied ? "Copied" : "Copy the instructions"}</Button>
          <pre className="max-h-[460px] overflow-y-auto rounded-lg bg-card px-3.5 py-3 font-mono text-[12px] leading-[1.55] whitespace-pre-wrap" data-display-guide>{guide}</pre>
        </div>
        <div className="min-w-0">
          <h4 className="mb-1.5 text-[13px] font-semibold">2. Paste the code</h4>
          <p className="mb-2.5 text-[13px] text-muted-foreground">One React component named Display.{" "}
            <button type="button" className="cursor-pointer text-new underline underline-offset-[3px]" onClick={() => { setCode(exampleOf(guide)); if (!name) setName("Chips"); }}>Paste the example</button>
          </p>
          <Input autoFocus aria-label="Name of the display" placeholder="Name of the display" maxLength={40} value={name} onChange={(event) => setName(event.target.value)} className="mb-2 h-9 text-[13px]" />
          <textarea aria-label="Code of the display" spellCheck={false} value={code} onChange={(event) => setCode(event.target.value)} placeholder={"function Display({ files, openFile }) {\n  return ...\n}"}
            className="mb-2 min-h-[380px] w-full resize-y rounded-md border border-input bg-background px-2.5 py-2 font-mono text-[12px] leading-[1.55] [tab-size:2]" />
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => void add()} disabled={busy} data-add-display>{busy ? "Adding" : "Add this display"}</Button>
          </div>
          {error && <p className="mt-2 font-mono text-[12px] whitespace-pre-wrap text-bad" role="alert" data-new-display-error>{error}</p>}
        </div>
      </div>
    </div>
  </SidePanel>;
}
