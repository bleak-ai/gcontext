# Color, surfaces, and badges

These rules hold for each screen of the viewer.

- Dark only. Use the tokens of `inspection.css`. No light theme, no other hex in a component.
- Two surface levels. Hairlines between rows, no card in a card.
- State color is a dot or a word, never a filled slab. Four colors, one job each: ok, bad, warn, new. A control has a lighter grey border on focus, never a colored ring. The keyboard outline (`:focus-visible`) stays for access: on each page of a project and on the list of projects it is 2 px and light grey, the same on every control. The pages of `gcontext serve` keep the green one.
- No colored strip on the edge or the top of a card: "this looks very AI". Put the accent in an icon, a dot, an arrow, or a word.
- No uppercase labels. Sentence case for the UI. Data values keep their own case.
- A badge is only for a status. Kinds, counts, and reasons are plain words. The only badges now are "auto" and "Request" in a row.
- IDs and paths in mono, never underlined or blue.
- Text is the foreground or the muted color. Faint is for helper text, never for the words of the point.
