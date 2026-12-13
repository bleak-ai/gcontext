# Add or change a built-in display

A built-in display is one file in `viewer/src/displays/` and one line in its `index.ts`. Show the maintainer a prototype first ([design/before.md](../design/before.md)). The folder names are not fixed: build the folders from the paths. The frame of the page (title, Find a file, side panel) is in `viewer/src/handbook-mode.tsx`, not in a display.

The visuals: the parts and their texts are in `viewer/server/visual-catalogue.ts` (raise its version when an id, a text, or a meaning changes), the drawings in `viewer/src/displays/visual-parts.ts`, the prompts in `viewer/server/visual-base.md` and `visual-addition.md`. Only drawn parts are in the catalogue.

Proofs: `npm run e2e:displays`, `npm run e2e:visuals`.
