# Handbook displays proof

Repeat:

```text
npm run e2e:displays
```

Two fixture handbooks and a large one (3000 files) in a temporary data folder, the workspace route of the viewer, and the display code of the viewer loaded through its Vite config. No browser and no model call.

## Latest run: 40 of 40 checks pass

### The data of every display: handbook-files

- PASS: handbook-files lists the 4 fixture files. Saw: 200, connections/harborline/guide.md, index.md, modules/parser/long.md, modules/parser/notes.md
- PASS: Every file has path, size, date, title, lead, sections, and pending. Saw: {"path":"index.md","size":85,"date":"2026-12-08","title":"Tides handbook","lead":"What the tides project knows.","sections":1,"pending":[]}
- PASS: index.md: title, the first line under it, 1 section. Saw: Tides handbook | What the tides project knows. | 1
- PASS: Front matter is skipped, the list mark is dropped from the lead, a code fence counts no title or section. Saw: Harborline | The tide source for Europe. | 2
- PASS: A file with no title: title "", the lead is its first line, the date is its last change. Saw: "" | No title here, only text. | 1 | 2026-03-04
- PASS: A long first line is cut at 200 characters. Saw: 200 characters
- PASS: A file that changed today has the date of today. Saw: 2026-12-08

### Speed on a large handbook

- PASS: The large handbook lists every file with its summary. Saw: 3000 files
- PASS: handbook-files of 3000 files answers in under 1500 ms. Saw: 67 ms

### Your displays: displays, display-save, display-remove

- PASS: A handbook starts with no display of its own. Saw: {"displays":[]}
- PASS: display-save makes a safe id itself and trims the name. Saw: 200 my-mxfasmx1535386 Chips
- PASS: The display is one file in the state folder: <state folder>/displays/<id>.json with id, name, code, created. Saw: <run>/data/alpha/displays/my-mxfasmx1535386.json
- PASS: The handbook folder does not change. Saw: connections, index.md, modules
- PASS: displays lists the saved display. Saw: Chips
- PASS: The second handbook does not see it. Saw: {"displays":[]}
- PASS: A save with no name or no code is refused. Saw: 400: Give the display a name.; 400: Paste the code of the display.
- PASS: A bad id is refused, and rules.md stays. Saw: 400: This is not the id of a display.
- PASS: An id with no display is refused. Saw: 400: This handbook has no display with this id.
- PASS: display-remove removes the file, and displays is empty again. Saw: {"displays":[]}
- PASS: handbook-files runs in the server process. Saw: ["process"]
- PASS: displays runs in the server process. Saw: ["process"]
- PASS: display-save runs in the server process. Saw: ["process"]
- PASS: display-remove runs in the server process. Saw: ["process"]

### Compile in the browser: the function of the viewer

- PASS: The guide has one example, the function Display. Saw: function Display({ files, openFile }) {
- PASS: The example compiles and renders the file titles. Saw: 1524 characters of HTML, 4 buttons
- PASS: Code with no function Display gives the clear error. Saw: No function named Display. Write: function Display({ files, openFile }) { ... }
- PASS: A syntax error gives the error of the transform. Saw: Unexpected token, expected "," (1:33)
- PASS: Import lines, export default, another name, and type marks still compile. Saw: <ul><li>connections/harborline/guide.md</li><li>index.md</li><li>modules/parser/long.md</l

### The built-in displays render the files

- PASS: The menu order is Branches, Map, Tree, Columns, Recent, Folders, and Branches is the default. Saw: Branches, Map, Tree, Columns, Recent, Folders; default branches
- PASS: Branches shows every folder in the first view: the top, connections, harborline, modules, parser. Saw: (top), connections, connections/harborline, modules, modules/parser
- PASS: Branches shows each file as its own row, and the root index.md as a row marked guide. Saw: connections/harborline/guide.md, index.md, modules/parser/long.md, modules/parser/notes.md
- PASS: Branches shows no description line of a file. Saw: 10813 characters
- PASS: Branches has a copy button with "<handbook>: <path>" for each folder and file, with a / after a folder. Saw: data-branches-copy="alpha: (the top of the handbook)", data-branches-copy="alpha: modules/", data-branches-copy="alpha: modules/parser/"
- PASS: Branches has a short settings row: Files, Levels down, Visuals, and a More button; Names, Sizes, and Sort wait behind More. Saw: Show, All, Show
- PASS: Tree keeps its rows and data attributes. Saw: 5 rows
- PASS: Recent shows each file by its day, with its title. Saw: 2 days
- PASS: Folders shows the top index line and a shelf for each top folder. Saw: 3 cards
- PASS: Map renders its frame and legend before it knows its size. Saw: 628 characters
- PASS: Columns renders the first column. Saw: 3 rows
- PASS: Find a file matches the title as well as the path. Saw: harbor: connections/harborline/guide.md

## Timing on this machine

| Measure | Value |
| --- | --- |
| handbook-files, 3000 files of about 3 KB, best of 3, ms | 67 |
| handbook-files, the 3 runs, ms | 71, 67, 67 |

Temporary run: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-displays-AGdk8t
