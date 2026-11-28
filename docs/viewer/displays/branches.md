# The Branches display

Branches is the default display. Its rule: the first view shows the whole structure, with no scroll to see where the branches start. Focus comes after ("from the first view we need to see this structure"). See the [rejected forms](../design/choices/rejected.md).

- A parent sits at the top of its children. Each column is as wide as its widest folder, so a folder name is never cut.
- A folder is a box in the color of its top folder. A file is its own line, after the subfolders. A list of more than 6 files shows 5 and "+N more files". `index.md` and `README.md` are no rows: the folder stands for them, and a button on it opens its guide.
- One click on a closed folder opens it and puts its branch in the light: the rest goes dim. A click on an open folder out of the light puts it in the light. A click on the open folder in the light closes it. The arrow is only a sign.
- A click on an empty place or Esc puts the whole tree in the light again.
- A dot marks a file or a folder with a proposal to review.
- The copy button of a folder or a file (on hover) copies one line, `<handbook>: <path>`, with "/" after a folder. A connected agent reads it with one call. A path line works for any client; an @ reference works only in Claude Code, so he chose the path line.
- The settings row: Files (Show, Hide), Levels down (1 to All), Visuals (Show, Hide). Under More: Names (File name, Title), Sizes (Show, Hide), Sort (Biggest first, Last changed, A to Z). The browser keeps the settings. Sizes are hidden by default.
- Find a file opens the folders with matches.
