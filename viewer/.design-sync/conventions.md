# gcontext trace viewer: how to build with it

A local developer tool that shows how gcontext captures sessions into stored context. Light only (warm paper), airy, quiet. Text carries the meaning; color is rare and each color has one job.

## Setup

- Components are on `window.GcontextUI` (`Button`, `Badge`, `Input`, `DropdownMenu*`, `Popover*`, `ScrollArea`, `Tooltip*`).
- Wrap the app once in `TooltipProvider`. Without it, every `Tooltip` throws.
- Light is the only theme. There is no dark theme, no theme switch, and no `dark:` classes.
- Page briefs are in `guidelines/briefs/`: one file for each page. Read the brief of a page before you design it, and do not invent fields, statuses, or actions it does not list.
- The stylesheet already styles `body`: page background, Geist, 14px, line height 1.5. Secondary text is 13px (`text-[13px]`), small text 12px. Page roots add `bg-background text-foreground`.

## Styling idiom: Tailwind classes on the tokens

The compiled stylesheet (`_ds_bundle.css`) holds only the classes the viewer already uses. Prefer those classes. For anything else, use inline `style` with `var(--token)`, never raw hex.

| Job | Classes | Token |
|---|---|---|
| Page | `bg-background` | `--background` |
| Rail | `bg-rail` | `--rail` |
| Side panel, menus, popovers, inputs | `bg-popover` | `--popover` |
| Hover | `bg-card` | `--card` |
| Selected row, segmented track | `bg-muted` | `--muted` |
| Text: main, second, third | `text-foreground`, `text-muted-foreground`, `text-faint` | |
| Edge of a surface | `border` (uses `--line-strong`) | `--line-strong` |
| Line between rows | `border-line` | `--line` |
| Good, bad, attention, new | `bg-ok`, `text-bad` `bg-bad`, `text-warn` `bg-warn`, `text-new` `bg-new` (green text: `style={{color: 'var(--ok)'}}`) | `--ok` `--bad` `--warn` `--new` |

Rules: the page is `bg-background`; panels are `bg-popover` (lighter than the page, never pure white). No shadows on panels, no colored edge strips or accent bars. No uppercase labels. A `Badge` is a status only: a 7px dot (`size-[7px] rounded-full bg-ok`) plus a lowercase word in `text-muted-foreground`; never a value, never colored text. Numbers use `tabular-nums`. Group labels are `text-[13px] font-medium text-faint`; panel titles `text-[16px] font-semibold`. Buttons: primary `Button` (foreground fill), secondary `variant="outline"`, 8px radius, 32px tall.

## Page patterns (built inline in the pages, not components yet)

- Top bar: `sticky top-0 h-14 flex items-center gap-3.5 border-b border-line-strong bg-background px-7`: logo, breadcrumbs (`text-muted-foreground`, `/` in `text-faint`, last crumb `text-foreground`), then actions on the right as `Button variant="ghost" size="icon"` with a `Tooltip`.
- List row: `grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 rounded-[10px] border-t border-line px-2.5 py-3.5 first:border-t-0`; text truncates on the left, a short value in `text-faint tabular-nums` on the right; clickable rows add `cursor-pointer hover:bg-card`, the open row `bg-muted`.
- List group: a `text-[13px] font-medium text-faint` title with its count, rows under it; groups `mt-10` apart.
- Filter: segmented control, track `rounded-[9px] bg-muted p-[3px]`, options `h-7 rounded-[7px] px-3 text-[13px] text-muted-foreground`, the active one `bg-popover text-foreground` with a 1px soft shadow.
- Side panel: fixed on the right under the top bar (`top-14`), `w-[420px] border-l border-line-strong bg-popover`, padding `px-7 pt-6`, title `text-[16px] font-semibold`, close icon button, sections split by `border-t border-line pt-5 pb-5`. It does not block the page.
- Facts: `grid grid-cols-[90px_minmax(0,1fr)] gap-x-3 gap-y-1.5`, name in `text-muted-foreground`, value after it.

## Example

```jsx
const { Button, Badge, TooltipProvider } = window.GcontextUI;
<TooltipProvider>
  <div className="bg-background text-foreground p-5">
    <h3 className="pb-1.5 text-[13px] font-semibold">Sessions <span className="font-normal text-faint tabular-nums">12</span></h3>
    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 rounded-md border-t border-line px-2.5 py-2.5 cursor-pointer hover:bg-card">
      <span className="truncate">Rename the parts of the viewer</span>
      <Badge><span className="size-[7px] rounded-full bg-ok" />new</Badge>
    </div>
    <Button variant="outline" size="sm">Open source</Button>
  </div>
</TooltipProvider>
```
