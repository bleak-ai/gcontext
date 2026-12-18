# The site gcontext.ai

The public site of gcontext. It is not in this repo.

## Where it is

- The repo is `gcontext-site`, next to the product repo.
- It is an Astro site with a landing page and a how-it-works page.
- Coolify deploys the site only from `main`: a push of another branch changes nothing public. Site work that shows a new dashboard waits on a branch until the npm release that carries it ([release.md](release.md)), so the site never shows screens that a new user cannot open.
- The setup steps of the site install the latest npm release, so an older release lacks what the page shows. Check with `npm view @bleak-ai/gcontext version`, then merge the branch into `main` of the site repo and push.

## Goal

- A visitor understands what gcontext is and how it is used, with no other reading.
- The maintainer found the first site too basic. It had no sentence that says what gcontext is, placeholder examples, and hand-drawn light windows that did not look like the app. It did not show the main feature: the score, Problems, fixes, Intents, Tests, Versions, and Map.

## The story

- The headline is "Stop telling your agent the same thing twice."
- The page explains the check: gcontext reads each finished session, shows where the agent ignored notes or made the user explain again, and gives the fix.
- The story is fixing context that already exists, not creating notes from zero: a plain CLAUDE.md can already hold new notes. gcontext finds where existing notes fail the agent and fixes them. Only "You explained" adds a new line.
- The handbook is the main action of the hero: the edition that keeps what each session learned. Check-only setup is lower, in the Setup section.
- Examples on the site are generic, not personal, for example the test command and a migrations rule of a generic web app. A Python `uv run` example was rejected as too personal.
- The hero does not open with a product screenshot, because the first thing must say what gcontext does. It is a headline, a two-line lede, a Copy box, and a small HTML figure of one before and after fix. Product screenshots are lower, on how-it-works.
- The hero figure shows one case: a stale `npm test` line in docs/testing.md rewritten to `npm run test:unit`, in at most 45 words. The maintainer judged the earlier two-case hero as too much. The headline fits 2 lines. The hero links to the demo with "Fix this line yourself" and does not repeat it.
- The how-it-works page stays as the reference for careful readers.
- The site lists macOS, Linux and Windows as supported systems. Its how-it-works page says Windows is tested only for the check.

## The screenshots

- The landing page has an interactive demo. Real screenshots of the dashboard, not drawings, are on the how-it-works page.
- A seed script in the product repo builds a made-up demo project, "tides". It runs the real dashboard on a temporary data folder with the fake model: no model call, and no real handbook is touched.
- `npm run shots` in the site repo takes the screenshots with Playwright.
- The page says once, in small text, that the demo sessions are made up and the app is real.
- The demo is plain JS without React, labelled as a simulation with no model calls, and works with the keyboard and without JS.
- The demo writes check results with the product's own functions and turns off later automatic runs: the automatic check run failed with no error, and the cause was not found without editing product code. It may be a real product bug.
- The demo lets a visitor play with the loop: the left side shows the repo note files with line numbers, the right side is a small copy of the light Problems page of 0.5.0: the score row, the table with status chips, and the panel of the picked problem with its proposed change. Apply change edits the line with Undo, run the next session, and the fix is confirmed. Since 0.5.0 the whole Try it section sits on paper, not on a dark band.

## The look

- The look is a warm paper tone with the amber of the app as the only accent. Amber marks only what gcontext marked or wrote. Headings use weight 500. The page has no AI tells: pill badges, uppercase labels, circled numbers, equal card rows, a blurred sticky header.
- Motion follows `ui-feel`: two strong easing curves, durations of 120 to 200 ms and never over 300 ms, a 0.97 press scale on buttons, hover rules inside a hover media query, and no decoration motion. The verify script rejects `ease-in`, `transition: all`, `scale(0)`, and durations over 300 ms.

## Design review

- Judge site design with three skills: `ui-feel` for motion, `unslop:unslop` to remove AI tells, and impeccable for scored critique. The maintainer wants a site that does not look like Claude made it.
- `ui-feel` was made from two images of the maintainer and lives in `~/.agents/skills/ui-feel/SKILL.md`.
- The unslop plugin is installed as `unslop@heydamir`, because a writing skill named `unslop` already exists.
