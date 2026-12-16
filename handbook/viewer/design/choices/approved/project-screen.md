# Approved: the project screen

Replaced on 2026-12-16 by [plain-shell.md](plain-shell.md): the head, its score chip, the six cards and the dark `.ps` tokens are gone. The sidebar and the path bar of the shell hold the navigation, and the version chip sits in the path bar on Tests, Versions and Map. The rows below that are not about the head, the cards, or the look still hold until the later phases of the plain redesign change them.

The maintainer approved this form on 2026-12-05, after many rounds. The reference is the prototype `gcontext-prototypes/project-screen-v5/` (`prototype.html`, the screenshots `d-*.png`, the briefs v3, v4, v5, and `intent-brief-v2.md`). Build to match it. The code is `viewer/src/screen/` ([pages/dashboard.md](../../../pages/dashboard.md)).

| Part | The approved form | Why |
| --- | --- | --- |
| First view | The project in one line, "N things the agent had to learn again and again", then the intents in two groups, "What <project> is" and "How to work on it". A row: name, meaning now, "asked in N sessions" | "The list of intents is the overview of the project" |
| Opened intent | Dated quotes that open their session, one sentence about the handbook, one button, small links | Show little, open on demand |
| Head | The project at the left, the version chip and the score chip at the right. No viewing band and no mode: the chip says which version you look at | "a version chip, no viewing band" |
| Cards | Six small cards with a line icon, the name, and one fact. The current one has the amber border | Brief v4: small cards with icons |
| One place to fix | Every write of a fix is in Problems. An intent links there with "See the fix" | Review of 2026-12-05 |
| Look | The dark tokens of the prototype, scoped to `.ps` in `screen.css`: `--bg #161719`, `--surface #1d1f22`, `--surface-2 #24272b`, one amber accent `oklch(0.83 0.13 85)`, green and red only for passed, missed, added, and removed. Cards and lists with depth (an inset line and a soft shadow), 240 ms rows that open in place, the amber focus ring. Motion is off with reduced motion | "bleak, low contrast, boring" was the verdict on the grey version |
| Actions | Each button says what it does, what it costs, and what happens after. A cost line names the model calls and the model when the count is known: "One agent run (Sonnet)", "4 model calls (Sonnet).", "No model calls." | "Actions say what they do, what they cost (model calls), and what happens after" |

The owner's words, from the README of the prototype: "Clarity first. No labels, badges, counters or text that do not answer a question the user has." "Show little, open on demand. Plain short English." "Dark theme with good contrast, one accent, small icon cards, cards with depth, small purposeful motion."

The check status from the problems-v2 design is approved and built in stage 1 of the one-trigger work. It replaces Check again with the automatic status, the project switch, Check now, Retry, and Read them. The rest of problems-v2 waits.

Two rules of [always/](../../always/index.md) do not hold on this screen, by this approval: the tokens are those of the prototype, scoped to `.ps`, not of `inspection.css` ([color.md](../../always/color.md)), and a cost line names the model calls and the model ([words.md](../../always/words.md)). The other pages keep those rules. Since 5 Dec 2026 the other pages take the same amber accent and the same warn in `inspection.css`, so the app has one accent (the wish of the owner for one accent). To take it back, change the one token block at the top of `inspection.css`.
