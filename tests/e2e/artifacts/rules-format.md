# The rules format proof

Phase 1 of the Rules page and the new form as the only form: the lines of gcontext, Writing as a list, and the refusal of each old form of rules.md.

Repeat: `node --import tsx tests/e2e/rules-format.ts`

The stub runner gives fixed answers. No model call and no browser run. The data folder is a new temporary folder under tests/e2e/runs/.

## The parser

- PASS: a ## Rules section: the parser refuses it with "rules.md has a ## Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing." (failures 1, 2).
- PASS: a ### Handling Rules section: the parser refuses it with "rules.md has a ### Handling Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing." (failures 1, 2).
- PASS: a ## Ban section: the parser refuses it with "rules.md has a ## Ban section. Rename it to ## Drop." (failures 1, 2).
- PASS: the line in-handbook in Drop: the parser refuses it with "in-handbook is a line of gcontext. Remove it from rules.md." (failures 1, 2).
- PASS: the line secret in Drop: the parser refuses it with "secret is a line of gcontext. Remove it from rules.md." (failures 1, 2).
- PASS: the line data-elsewhere in Keep: the parser refuses it with "data-elsewhere is a line of gcontext. Remove it from rules.md." (failures 1, 2).
- PASS: a Writing paragraph: the parser refuses it with "## Writing has text that is not a list item. Write each rule as - <text>." (failures 1, 2).
- PASS: the full old form: the parser refuses it with "in-handbook is a line of gcontext. Remove it from rules.md." (failures 1, 2).
- PASS: The template has the new form: no ## Rules, no line of gcontext, task-steps in Drop.
- PASS: A Writing list gives one Writing line for each item, with no list mark.
- PASS: A Writing rule with a second line indented under it reads as one rule (failure 7).
- PASS: Two handbook lines with the same ID are still there twice.

## rules-old: each old form is refused

- PASS: The preview of the new form reads, and gives a revision for the captures below.
- PASS: a ## Rules section: the preview is refused with the message "rules.md has a ## Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing.".
- PASS: a ## Rules section: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: a ## Rules section: doctor names it as a FAIL line with the message.
- PASS: a ### Handling Rules section: the preview is refused with the message "rules.md has a ### Handling Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing.".
- PASS: a ### Handling Rules section: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: a ### Handling Rules section: doctor names it as a FAIL line with the message.
- PASS: a ## Ban section: the preview is refused with the message "rules.md has a ## Ban section. Rename it to ## Drop.".
- PASS: a ## Ban section: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: a ## Ban section: doctor names it as a FAIL line with the message.
- PASS: the line in-handbook in Drop: the preview is refused with the message "in-handbook is a line of gcontext. Remove it from rules.md.".
- PASS: the line in-handbook in Drop: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: the line in-handbook in Drop: doctor names it as a FAIL line with the message.
- PASS: the line secret in Drop: the preview is refused with the message "secret is a line of gcontext. Remove it from rules.md.".
- PASS: the line secret in Drop: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: the line secret in Drop: doctor names it as a FAIL line with the message.
- PASS: the line data-elsewhere in Keep: the preview is refused with the message "data-elsewhere is a line of gcontext. Remove it from rules.md.".
- PASS: the line data-elsewhere in Keep: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: the line data-elsewhere in Keep: doctor names it as a FAIL line with the message.
- PASS: a Writing paragraph: the preview is refused with the message "## Writing has text that is not a list item. Write each rule as - <text>.".
- PASS: a Writing paragraph: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: a Writing paragraph: doctor names it as a FAIL line with the message.
- PASS: the full old form: the preview is refused with the message "in-handbook is a line of gcontext. Remove it from rules.md.".
- PASS: the full old form: the capture is refused with the same message, with no model call and no capture folder (failure 3).
- PASS: the full old form: doctor names it as a FAIL line with the message.

## rules-new

- PASS: The preview reads the rules.
- PASS: The preview gives the lines of gcontext first in its drop lines, then the drop lines of the handbook, each ID once.
- PASS: The capture makes a proposal.
- PASS: The capture makes one extraction call with no correction, and one proposal call.
- PASS: The extraction input has each line of gcontext once: in ban only (failure 6).
- PASS: ban starts with the lines of gcontext, then the drop lines of the handbook.
- PASS: brief has no line of gcontext, and no line with a built-in ID.
- PASS: brief keeps the handbook text without its Writing section.
- PASS: keep has the keep lines of the handbook.
- PASS: The system text has the two sentences of gcontext once, and no blank.
- PASS: units.json keeps the discards that name data-elsewhere, secret, and in-handbook (failure 4).
- PASS: units.json saves the drop lines of the capture with the lines of gcontext, so the viewer finds their text.
- PASS: The proposal prompt has the Writing rules as clean sentences on one line, with no list marks (failure 5).

## doctor

- PASS: doctor reads the new rules.md: its keep lines and its drop lines, and no FAIL line of the rules.

## The refusals

- a ## Rules section: rules.md has a ## Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing.
- a ### Handling Rules section: rules.md has a ### Handling Rules section. Move each sentence into a line under ## Keep, ## Drop, or ## Writing.
- a ## Ban section: rules.md has a ## Ban section. Rename it to ## Drop.
- the line in-handbook in Drop: in-handbook is a line of gcontext. Remove it from rules.md.
- the line secret in Drop: secret is a line of gcontext. Remove it from rules.md.
- the line data-elsewhere in Keep: data-elsewhere is a line of gcontext. Remove it from rules.md.
- a Writing paragraph: ## Writing has text that is not a list item. Write each rule as - <text>.
- the full old form: in-handbook is a line of gcontext. Remove it from rules.md.

## What the captures sent

### rules-new

- ban of the extraction: in-handbook, secret, data-elsewhere, code-path, run-number, general-knowledge, task-steps
- keep of the extraction: product-decision, technical-decision, architecture, connection, future-plan
- the Writing line of the proposal prompt: `change nothing for it. A new subject gets its own file, with headings, lists, and tables. Put related lines together under a heading. Write each fact in the fewest words, in the form of the file. Never write a fact ID in the text.`
- capture folder: <run>/home/.gcontext/rules-new/traces/rules-new-session/capture-2026-11-16T11-45-18

51 of 51 checks pass.
