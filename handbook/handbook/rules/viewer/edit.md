# Edit the rules in the viewer

The page **Rules** of the viewer, tab **This handbook**, shows the purpose, then the steps of a capture: A session ends, Keep or drop, How it writes, and The handbook. Each line shows its name and its text. The name is the ID with spaces. The maintainer cares about what the rules are: "I care more about WHAT the rules are and edit them, not so much about the specific examples."

- Click a line to change its text in place. Save writes `rules.md`. Close drops the change. Remove takes the line out. A Writing line works the same, with no name.
- **Add**, at the end of each list, makes a new line. The page refuses a name that exists, and the name of a line of gcontext.
- **Edit the file** opens the whole `rules.md`. On the right, the page shows what gcontext reads as you type, each line it skips, and each problem it refuses, with its fix. Save (Cmd+S or Ctrl+S) writes the file. Cancel (Esc) drops the changes.
- The lines of gcontext show first in What it drops, with a lock.
- A double line separates the lines of gcontext from the own lines of the handbook. It is on purpose.
- When gcontext cannot read `rules.md`, the page shows the message and one button, **Edit**.
- The page asks before a switch of tab or page drops an unsaved change.
- A save writes a new file and renames it over `rules.md`, so a crash never leaves half a file. The save is refused, and the file stays, when a capture runs, when `rules.md` changed in another place (press Reload), or when gcontext cannot read the new text: a wrong form, an ID twice, or a list line of Keep or Drop that is not a line.

Code: `src/gateway/state/rules-text.ts` (the parser), `src/gateway/extraction/gcontext-rules.ts`, `src/gateway/server/rules-route.ts`, `viewer/server/rules.ts`.
