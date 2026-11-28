# The look of the viewer in code

- Tokens and all page styles: `viewer/src/inspection.css` (`--background #161719`, `--card #1c1d20`, `--popover #202125`, text `--foreground`, `--muted-foreground`, `--faint`, borders `--line`, `--line-strong`, state `--ok`, `--bad`, `--warn`, `--new`). It loads after `viewer/src/style.css` and wins. `style.css` still holds an old light set and a comment that says "One light theme". Do not use those values.
- Font: Geist and Geist Mono. Base 14 px. Icons from lucide-react.
- Small parts: `viewer/src/components/ui/`.
- `viewer/.design-sync/` is the old sync of the components to claude.ai/design. Its `conventions.md` says light only, which is not true. It is not a source for the look.
