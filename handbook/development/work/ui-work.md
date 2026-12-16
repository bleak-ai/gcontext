# UI work on the viewer

## A ui-night run

- Its files are in `.ui-night/`: `REPORT.md`, `report.html` with before and after screenshots, `log.md`, and `morning-questions.md`.
- Take the screenshots with `node .ui-night/shoot.mjs <folder>`.
- The run works on its own branch, `ui-night/<date>`. It does not push and does not touch main.
- A reviewer undoes one cycle with `git revert <hash>`.
- A run alternates fix cycles with fresh reviewer agents on new screenshots: a design review, a technical audit, round reviews, and at the end a review of the full diff. The diff review finds side effects of earlier cycles, such as a disabled Accept that stayed amber. Test interactions without saving: it found real bugs, such as the caret of the rule editor starting at the start of the text.

## The demo viewer

- UI work runs against a demo viewer with fixture data in temporary folders. It serves on port 4391.
- Capture each page at phone width (390 px) and at desktop width, and also at 820 px and 1024 px to find layout breaks in between.
