# Approved: the plain shell and the light theme

The owner approved this on 2026-12-16. He asked for a plain, professional business-app look: "like Stripe, plain, clear, boring". He approved the prototype boards Home, Review and Files (`.handoff/redesign-prototype/A-Home.dc.html`, `D-Review.dc.html`, `E-Handbook.dc.html`) and chose one light theme. The plan of the build is `.handoff/redesign-plan.md`. Phase 1 (the tokens and the shell) is built: the code is `viewer/src/tokens.css` and `viewer/src/app-shell.tsx`. Phase 2 (Home and Problems) is built: `viewer/src/project-home.tsx` from the board A-Home, and `viewer/src/problems/` from the Problems table and panel of the board `Main.dc.html`.

| Part | The approved form | Why |
| --- | --- | --- |
| Theme | One light theme: white page, side surface `#f7f8fa`, border `#e3e6ea`, text `#1b1f24`. One blue `#2f5bd3` for actions. Status in small square badges ([color.md](../../always/color.md)) | "plain, clear, boring" |
| Type | Inter 13 px for text, Geist Mono for IDs and paths. Both bundled, never from the network | The prototype |
| Sidebar | 216 px on the side surface with a line at its right. The brand gcontext (the way to the list of projects), the project switcher (a box with the name in mono), the groups Overview (Home), Work (Review, Problems, Relearning, Tests) and Handbook (Files, Versions, Rules, Agents) with small uppercase labels, items of 13 px with a count at the right, the current item on `#e9ecf1`. At the bottom "Automatic checks: On" with its switch, only when the page already knows it | The prototype boards |
| Path bar | 52 px, "project / page". The project name leads to the project. The version chip sits at its right on Tests, Versions and Map | The prototype boards |
| Narrow windows | Under 1024 px the sidebar is a drawer behind a menu button in the path bar. At 1024 px and wider it is fixed | No prototype for phones; the owner chose the drawer |
| Counts | A count shows only when the shell already knows it: Review from the catalog, Problems from the list of projects or the loaded screen, the others after a page loaded them. The shell never asks for the slow screen data | Speed (`.handoff/viewer-slow-load.md`) |
| gcontext serve | Keeps its own top bar and gets no sidebar. It gets the light tokens | A served handbook has no project and no health data |
| Home | The first page of a project: four numbers (score, sessions checked, open problems, fixes waiting), Needs your attention, Checks, Problems that cost the most, Activity. Activity shows only data that exists: the last check, no history of checks, and no "All activity" link | The board A-Home; the owner on 2026-12-16 |
| Problems | A table (Problem, Kind, Handbook file, Sessions, Costs, Status), the filters Open, Fixed, waiting, Confirmed, Dismissed, All, and a side panel per row with the proof, the change, Apply change, Edit and Not a problem. The status Confirmed is the held fix | The board Main; the owner on 2026-12-16 |
| Words | "Relearning" is the page name of the intents (the address `#/project/<key>/i` stays). "Files" is the page of the handbook files. "Problems", never "Findings"; "Costs N points", never "Impact"; kinds as words. No prices anywhere, only call counts and the model | The owner |

Not decided yet: a Settings page (no link in the sidebar for now).

Two named exceptions of [color.md](../../always/color.md): the uppercase group labels of the sidebar, and, from phase 4, a colored left edge on a marked paragraph of a file.
