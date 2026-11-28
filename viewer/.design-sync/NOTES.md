# design-sync notes: gcontext trace viewer

- The viewer is an app, not a library. No dist and no types build. `.design-sync/entry.ts` re-exports `src/components/ui/*` as the bundle entry (`cfg.entry`).
- Component discovery finds nothing on its own (no .d.ts tree). `componentSrcMap` lists all 18 exports, and `dtsPropsFor` holds hand-written props. Add both when a component is added to `src/components/ui`.
- `buildCmd` also runs `.design-sync/mark-kind.mjs`: it marks the generated `--tw-*`, `--ease-*`, `--animate-*`, `--default-transition-*` properties `@kind other` (asked by the design agent), in the sync copy only.
- CSS: Tailwind v4 source in `src/style.css`. `buildCmd` compiles it with the Tailwind CLI (staged in `.ds-sync/`) into `.design-sync/.cache/tailwind.css`, which is `cssEntry`. The CLI scans the whole app, so the compiled CSS holds every class the pages use. Run `buildCmd` before each sync.
- Fonts come from `@fontsource-variable/geist` and `geist-mono` through `extraFonts`.
- 2026-10-21: light only (warm paper) applied from the claude.ai/design handoff; no dark theme. Page briefs live in `briefs/` and upload as `guidelines/briefs/` (`guidelinesGlob`).
- Render check: Playwright 1.64.1 in `.ds-sync/` matches the cached chromium-1248.
- First sync took the fast path: floor cards, except 4 small authored previews (Badge, Button, Input, DropdownMenuLabel) that rendered blank as floor cards.
- The page patterns (top bar, list row, side panel, filter, facts) live inline in `src/shell.tsx` and `src/list.tsx`. They are described in `conventions.md` only. They become components during the page redesigns.

## Known render warns

- `[FONT_MISSING] "Geist", "Geist Mono"`: harmless. The font stack is "Geist Variable", "Geist", ...; "Geist Variable" ships, "Geist" is only a fallback name.

## Re-sync risks

- `dtsPropsFor` is hand-written. It goes stale when a component's props change in `src/components/ui`.
- `conventions.md` names classes from the compiled CSS. A page rewrite can drop a class; re-run the class check against `_ds_bundle.css`.
- The Playwright pin depends on the local browser cache.
