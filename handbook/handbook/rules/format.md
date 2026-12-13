# The format of rules.md

```markdown
# Rules of the handbook myproject

Agents: the coding agents that develop myproject.
Purpose: keep what a later development session needs to understand the product and the system.

## Keep

- product-decision: A product decision, with its reason.
- connection: A third-party service: what it does and how the project reaches it.

## Drop

- code-path: An exact file path, function name, or code detail.
- task-steps: How one task was done.

## Writing

- A new subject gets its own file, with headings, lists, and tables.
- Never write a fact ID in the text.

## Folders

### product/

- keep: Product decisions, their reasons, and confirmed product behavior.
- drop: Work status and implementation investigation.
```

| Part | Meaning | Read by |
| --- | --- | --- |
| The text at the top | The purpose and the agents of the handbook. | The steps that keep or drop |
| `## Keep` | One line for each kind of information: `- <id>: <one sentence>`. | The same |
| `## Drop` | One line for each kind to drop, in the same form. A Drop line wins over a Keep line. | The same |
| `## Writing` | How the proposal writes: one list item for each rule. | The proposal |
| `## Folders` | Optional. One `### <folder path>/` for each folder, with `- keep: <text>`, `- drop: <text>`, or both. | The `shortlist` mode only |

**A Keep line is a guide, not a whitelist**. An extracted piece names the Keep line that fits best, or none. A piece with no Keep line shows as such: it is a hint for a new line. Rules with no Keep line are valid ("Purpose is enough"). The Drop lines stay the hard limit.

**`## Folders`** exists because one list of rules for the whole handbook is "at the wrong level probably" and costly to match (the maintainer). With it, the shortlist mode chooses a folder for each passage. Without it, the mode chooses one folder for the whole session. See [capture/modes/shortlist/](../../capture/modes/shortlist/index.md).

Rules of the form:

- An ID is small words with hyphens, and does not repeat.
- Do not use an ID that looks like a kind of piece (`fact`, `decision`, `rule`, `open`, `outcome`) or `plan`: the model can confuse the two. Use `future-plan`.
- Do not use the ID of a line of gcontext (`in-handbook`, `secret`, `data-elsewhere`).
- gcontext reads only this form. When it cannot read the file, it says the problem and the fix: for example, text under `## Writing` that is not a list item. Until you fix it, a capture stops before any model call, and `gcontext doctor` shows a FAIL line. The old form (`## Rules`, `## Ban`, `## Handling rules`) is refused: "no backwards compatibility".
