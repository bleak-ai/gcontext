# Color, surfaces, type, and badges

These rules hold for each screen of the viewer. The owner chose one plain light look on 2026-12-16 ([plain-shell.md](../choices/approved/plain-shell.md)).

- Light only. The tokens are in `viewer/src/tokens.css`: white page `#ffffff`, side surface `#f7f8fa`, border `#e3e6ea`, soft line `#eef0f3`, text `#1b1f24`, muted `#5e6673`, faint `#8a929c`. No dark theme, no theme switch, no other hex in a component.
- One blue for actions: `#2f5bd3` (`--primary`), hover `#1f45a8`, soft `#f3f6fd`. It marks a filled primary action, a link, a switch that is on, and what is selected. A disabled filled button is plain grey, not a dim blue. Data, such as chart bars, does not use the blue of actions or the green of done.
- Status colors, one job each: ok `#1d7a46` on `#e8f5ee` (done, added), warn `#8a5300` on `#fff4e0`, bad `#b42318` on `#fdecea`. They show as a word, a dot, or a small square badge, never as a filled slab.
- A badge is only for a status: Open, Fixed, waiting, Confirmed, Dismissed, "auto", "Request". Kinds, counts, and reasons are plain words. The badge is `Badge` of `page-kit.tsx`.
- Two surface levels: the page and the side surface. Hairlines between rows, no card in a card. A table has a header row on the side surface and soft lines between rows.
- Numbers in a table or a row of numbers use tabular figures.
- Type: Inter for text, 13 px base, bundled from `@fontsource-variable/inter`, never from the network. Geist Mono for IDs, paths, and code. Page titles 22 px, weight 600.
- The keyboard outline (`:focus-visible`) stays for access: 2 px on every control, also in dialogs. A control has a darker border on focus, and a text input has no ring on top of that border.
- No colored strip on the edge or the top of a card: "this looks very AI". Put the accent in an icon, a dot, an arrow, or a word. One named exception: a marked paragraph of a file on the Files page (added today, or the place of a problem) has a 2 px left edge in its status color, as in the approved board E-Handbook.
- No uppercase labels. Sentence case for the UI. One named exception: the group labels of the sidebar (Work, Handbook) are small uppercase labels, as in the approved prototype. Data values keep their own case: folder and file names too. Approved product words such as Preanalyse stay. A meta line uses the normal font in sentence case, not the code font.
- IDs and paths in mono, never underlined or blue.
- Text is the foreground or the muted color. Faint is for helper text, never for the words of the point.
