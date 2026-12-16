# Color, surfaces, and badges

These rules hold for each screen of the viewer.

- Dark only. Use the tokens of `inspection.css`. No light theme, no other hex in a component. One accent in the whole app: the amber `oklch(0.83 0.13 85)` of the project screen (`--primary`, `--ring`), with dark ink `#1a1609` on a filled button. It marks actions and what is selected. Green (`--ok`) is only for done and added, and warn is a deeper orange (`oklch(0.8 0.13 65)`), so a warning never looks like the accent.
- Each filled primary action and each switch that is on uses that amber. A disabled filled button is plain grey, not dimmed amber. Data, such as chart bars, uses neither the action amber nor the green of done. Text selection is amber everywhere.
- Two surface levels. Hairlines between rows, no card in a card.
- State color is a dot or a word, never a filled slab. Four colors, one job each: ok, bad, warn, new. A control has a lighter grey border on focus, never a colored ring, and a text input has no outline ring on top of that border. The keyboard outline (`:focus-visible`) stays for access: on each page of a project and on the list of projects it is 2 px and light grey, the same on every control, also in dialogs. The pages of `gcontext serve` keep the colored one, now in the amber accent.
- No colored strip on the edge or the top of a card: "this looks very AI". Put the accent in an icon, a dot, an arrow, or a word.
- No uppercase labels. Sentence case for the UI. Data values keep their own case: folder and file names too, on phone and on desktop. Approved product words such as Preanalyse stay. A meta line uses the normal font in sentence case, not the code font.
- A badge is only for a status. Kinds, counts, and reasons are plain words. The only badges now are "auto" and "Request" in a row.
- IDs and paths in mono, never underlined or blue.
- Text is the foreground or the muted color. Faint is for helper text, never for the words of the point.
