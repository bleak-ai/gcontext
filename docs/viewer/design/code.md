# The look of the viewer in code

- Tokens and all page styles: `viewer/src/inspection.css` (`--background #161719`, `--card #1c1d20`, `--popover #202125`, text `--foreground`, `--muted-foreground`, `--faint`, borders `--line`, `--line-strong`, state `--ok`, `--bad`, `--warn`, `--new`). It loads after `viewer/src/style.css` and wins. `style.css` still holds an old light set and a comment that says "One light theme". Do not use those values.
- Font: Geist and Geist Mono. Base 14 px. Icons from lucide-react.
- The pages of a project (the Dashboard, a session, the Context map, the History, the first screen of a handbook) share their pieces. The components are in `viewer/src/page-kit.tsx`, and the styles are the `page-*` rules of `inspection.css`, under the comment "The pages of a project: what they share". The table below lists them. A new page uses them first and adds only what is its own, with its own prefix (`dash-`, `ctx-`, `sess-`). Why: the pages were built one by one, each with its own copy of a list, a panel, and an error, and they did not look like one product.
- Small parts: `viewer/src/components/ui/`.
- `viewer/.design-sync/` is the old sync of the components to claude.ai/design. Its `conventions.md` says light only, which is not true. It is not a source for the look.

## The shared pieces of a page

| Piece | Class or component | Its form |
| --- | --- | --- |
| The frame | `page-main` | 1280 px at most, 28 px over the title, 26 px at the sides (16 px in a narrow window). `--page-gap` (40 px) is the space between two parts |
| The title and the line under it | `h1`, `page-where` | The title is 24 px, weight 600. The line under it says where the page is (a path in mono), the time of its data, and the ways to its other pages |
| The buttons | `page-act`, `page-main-act`, `page-quiet` | The small button with a border (32 px high), the one filled button of a state (36 px), and the quiet button of words only ("5 more", "Older", "Show the whole message") |
| A link to another page | `ArrowLink`, `page-link`, `AllProjects`, `page-back` | Quiet words with an arrow that moves on hover. The way back is a small line over the title |
| The head of a part | `page-head` | The name (14 px, weight 600) at the left, a few words or one small action at the right. The action adds no height |
| The panel | `page-panel` | The one card of a page, at its top. Hairlines divide its parts. No card in it |
| The numbers | `page-number`, `page-facts`, `page-grades` | One number of 72 px, and the numbers of 24 px with their words under them. Tabular digits |
| The bar of shares | `page-bar` | 10 px high. Each page gives its parts their colors |
| A list | `page-list` | One hairline over the list and one under each row. In the panel the last row has none |
| A mark in a row | `page-mark`, `Word` (`page-word`), `page-heavy` | One family of three, with one meaning each. A green dot of 6 px: the session is in the score, on its row of the Dashboard and before "In the score" in the head of its page. A word in warn, weight 550: more than usual (Heavy, Never needed, the tokens of a heavy read). A calm word of 12 px in the muted color: a state or a kind (Not ended yet, Newer than the report, context file, project file, a change that names a gone file). No mark has a frame or a fill. Why: Heavy and Open had frames and looked like buttons, and three faint notes in three sizes looked alike and meant different things. A state of a whole part has a dot of 8 px |
| A closed part | `page-more` (a `details`) | Its words with a small arrow that turns. How this is scored on the Dashboard, How these are counted on the page of a session, and the saved changes that no longer fit are closed parts |
| A button for more rows | `page-quiet` | It says how many rows it adds and what they are when the list does not say it: "5 more", "30 more messages", "6 older". On the Dashboard it also says of how many, only when some are left after it: "Show 16 more of 59", "Show 5 more" |
| A phone | `usePhone`, `Fold` (`page-fold`) | A window of 560 px or less. A list shows fewer rows at first (3 changes, 4 sessions, 4 heaviest reads, 3 rows of a list of the map, 4 versions), with its button for more. A part that is not the point of the page is closed, and its name is the handle with the arrow of a closed part: Context files and Start a handbook on the Dashboard, Loaded at the start on the page of a session, Sessions by week on the History. Wider, these parts are always open. Why: the Dashboard was 4,200 px long on a phone. Everything stays one tap away, and a part that the person opened is open again on the way back |
| The first screen of a phone | the `order` of the parts of `dash-hero` | It says what the page is, how good it is, and what to do, with no scroll. On the Dashboard the next step comes right after the score and its sentence, and the routes come after it |
| The unit of a number column | the `span` of `page-head`, `ctx-unit` | "tokens" at the right of the head of the part. A head that has a button there has the unit in a small line over the column |
| A part with nothing | `Empty`, `page-empty` | One calm sentence. Never an empty frame |
| An error of a page | `PageError`, `page-error` | The title of the page, one sentence, then Try again when a new try can help, and All projects |
| A sentence for the agent | `CopyLine`, `page-copy`, `agentLine` | The sentence in mono in a frame, and "Copy for your agent". The words live in `viewer/src/agent-lines.md` (the setup sentence, the install sentences, the sentence that opens the viewer again), read by `agentLine` of `page-kit.tsx`: no sentence for the agent is written in code |
| While a page loads | `PageLoading` | The title of the page and the spinner. The top bar has only the brand until the project is known |
| Numbers and dates | `count`, `plural`, `reportTime` | 1,234. "24 Nov, 12:34", "today, 12:34" |
| The word of a session that has not ended | `NOT_ENDED` | "Not ended yet", read from `viewer/src/session-states.md`: the same word in the list of Review, in its meta line, on the row of the Dashboard, and in the head of the page of a session |
| The name of a handbook | `shortName` | The folder of the project. The long name (`local-<folder>-<12 hex>`) is an ID: it shows only in a tooltip and in the address. The browser tab names the folder too (`pageTitle` of `app.tsx`) |
| A part that stays open | `usePlaceState` of `keep-place.ts` | A part that the person opened is open again when the person comes back to the page |
