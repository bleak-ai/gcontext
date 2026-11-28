# remove_file proof

Run by `npm run e2e:remove-file`. One test handbook with an up-to-date fact index in a temporary data folder
(`/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-remove-file-Qede5m`). The model runner is the stub runner: one fixed answer for each request, no model call. The embeddings run
with the local model of embed.py.

Result: all checks pass. Ways checked: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16.

## Checks

- PASS: The fact index of the test handbook is up to date, so a capture makes no build call
- PASS [14]: The operations of the prompt list remove_file, the empty update, and the line for a subject that goes
- PASS [14]: The request prompt names the empty update for a line with no fact id
- PASS [15]: The capture of the request makes exactly one model call, the request call, and no claude -p call (request)
- PASS [1, 2, 13]: The two remove_file, the empty update of the root index.md, and the supersede apply (remove_file modules/wifi-fix/index.md; update index.md; remove_file old/wifi-notes.md; supersede notes.md; add modules/wifi-fix/index.md refused: The add to modules/wifi-fix/index.md: The file modules/wifi-fix/index.md is removed by an earlier change of this proposal.)
- PASS [11, 13]: The add to the removed modules/wifi-fix/index.md after its remove_file is refused, and the operations before it stay (The add to modules/wifi-fix/index.md: The file modules/wifi-fix/index.md is removed by an earlier change of this proposal.)
- PASS [3]: The proposal is proposed and changes the root index.md, the two removed files, and notes.md (proposed, ["index.md","modules/wifi-fix/index.md","notes.md","old/wifi-notes.md"])
- PASS [3]: changes.diff shows the removed guide as a deleted file with all its old lines, and the link line as removed
- PASS [3, 4]: The proposal files name the removed guide by its path, and its changes are one complete removal with the whole old text (index.md, modules/wifi-fix/index.md, notes.md, old/wifi-notes.md; 1 passages, complete true, 38 blocks)
- PASS [4]: The review of the server gives the remove_file as applied, with the old text of the file and no new line ({"op":"remove_file","file":"modules/wifi-fix/index.md","id":null,"text":null,"old":"# Wi-Fi fix\n\nThe steps to fix the Wi-Fi of the laptop.\n\n- Step 1: check )
- PASS [4]: The viewer shows the removed guide as a removed document, with its old text as removed content (removed true, 7505 characters)
- PASS [4]: The viewer markup holds the old lines of the removed guide
- PASS [5]: Nothing in the handbook changes before Accept
- PASS [5]: The facts and the file records of the fact index do not change before Accept: the facts of the removed files stay until Accept
- PASS [4]: The marks of the review work on a removed file: with every block Bad it is not written (it stays), with no mark it is written (removed) (not written, written)
- PASS [16]: The Accept panel says Removed for the removed guide (the whole file) and for the removed link line, never Written (Removed index.md - [Wi-Fi fix](modules/wifi-fix/index.md): how to fix the Wi-Fi of the laptop. Deprecated. | Removed modules/wifi-fix/index.md The whole file | Removed notes.md - The wifi-fix module is deprecated since November. | Removed old/wifi-notes.md The whole file)
- PASS [6]: Accept removes modules/wifi-fix/index.md and its empty folder, and old/wifi-notes.md and its empty folder (["modules/wifi-fix/index.md","old/wifi-notes.md"])
- PASS [6]: Accept removes the link line from the root index.md, and leaves its other lines with no extra blank line ("# removes\n\nThe guides of this handbook.\n\n- [notes.md](notes.md): the notes of the team.\n- [Printer](modules/printer/index.md): how to use the printer of the office.\n- [keep.md](keep.md): the lines that stay.\n")
- PASS [8]: Accept keeps the folder modules/ with the printer guide, and every file the proposal did not change
- PASS [6]: status.json of the proposal names the removed files
- PASS [7]: The fact index has no fact and no file record of the removed files, and keeps the other facts (n1 notes.md superseded | n2 notes.md current | n3 notes.md current | k1 keep.md current)
- PASS [7]: The fact index stays up to date after Accept, so the next capture makes no build call
- PASS [10]: A remove_file of a missing file, of ../x.md, of an absolute path, of the root index.md, of a hidden file, of an excluded file, and of a file with a protected line is refused with its reason (The removal of the file missing.md: The file missing.md does not exist. | The removal of the file ../x.md: ../x.md is not a Markdown file that gcontext may change. | The removal of the file /etc/hosts: /etc/hosts is not a Markdown file that gcontext may change. | The removal of the file index.md: The root index.md is the guide of the handbook. It cannot be removed. | The removal of the file .hidden.md: .hidden.md is not a Markdown file that gcontext may change. | The removal of the file private/secret.md: private/secret.md is not a Markdown file that gcontext may change. | The removal of the file keep.md: The file holds a line that the rules of the handbook protect: "- Keep: the office opens at 8:00.".)
- PASS [12]: An update by fact id with empty text stays refused, and its fact stays (The update of n2: The change has no new text. A fact that goes is a supersede.)
- PASS [11, 13]: The first remove_file of the printer guide and the empty update of its link apply; the second remove_file of it is refused (null | The removal of the file modules/printer/index.md: The file modules/printer/index.md is removed by an earlier change of this proposal. | null)
- PASS [3, 5]: The second proposal shows the printer guide as removed, and the handbook does not change before Reject (proposed, ["index.md","modules/printer/index.md"])
- PASS [9]: Reject changes nothing: the printer guide, its folder, its link, and the fact index stay (rejected)
- PASS [15]: No claude -p call in the whole proof, and the captures, the handbook, and the state folder are under the temporary folder

The model calls of the stub runner, by label: request, request.

## The wifi-fix request

Request: `remove the entries for the wifi-fix, id deprecated`. The fixed answer:

```json
{
  "operations": [
    {
      "op": "remove_file",
      "file": "modules/wifi-fix/index.md"
    },
    {
      "op": "update",
      "file": "index.md",
      "span": "\n- [Wi-Fi fix](modules/wifi-fix/index.md): how to fix the Wi-Fi of the laptop. Deprecated.",
      "new_text": ""
    },
    {
      "op": "remove_file",
      "file": "old/wifi-notes.md"
    },
    {
      "op": "supersede",
      "id": "n1"
    },
    {
      "op": "add",
      "file": "modules/wifi-fix/index.md",
      "text": "- One more step."
    }
  ],
  "summary": "The Wi-Fi fix module and its notes are gone, with the link to them."
}
```

The operations as they applied: remove_file modules/wifi-fix/index.md; update index.md; remove_file old/wifi-notes.md; supersede notes.md; add modules/wifi-fix/index.md refused: The add to modules/wifi-fix/index.md: The file modules/wifi-fix/index.md is removed by an earlier change of this proposal..

## changes.diff of the wifi-fix proposal

```diff
diff --git a/before/index.md b/after/index.md
index 539c37e..7dae154 100644
--- a/before/index.md
+++ b/after/index.md
@@ -3,6 +3,5 @@
 The guides of this handbook.
 
 - [notes.md](notes.md): the notes of the team.
-- [Wi-Fi fix](modules/wifi-fix/index.md): how to fix the Wi-Fi of the laptop. Deprecated.
 - [Printer](modules/printer/index.md): how to use the printer of the office.
 - [keep.md](keep.md): the lines that stay.
diff --git a/before/modules/wifi-fix/index.md b/before/modules/wifi-fix/index.md
deleted file mode 100644
index 0db4a01..0000000
--- a/before/modules/wifi-fix/index.md
+++ /dev/null
@@ -1,40 +0,0 @@
-# Wi-Fi fix
-
-The steps to fix the Wi-Fi of the laptop.
-
-- Step 1: check the Wi-Fi setting number 1.
-- Step 2: check the Wi-Fi setting number 2.
-- Step 3: check the Wi-Fi setting number 3.
-- Step 4: check the Wi-Fi setting number 4.
-- Step 5: check the Wi-Fi setting number 5.
-- Step 6: check the Wi-Fi setting number 6.
-- Step 7: check the Wi-Fi setting number 7.
-- Step 8: check the Wi-Fi setting number 8.
-- Step 9: check the Wi-Fi setting number 9.
-- Step 10: check the Wi-Fi setting number 10.
-- Step 11: check the Wi-Fi setting number 11.
-- Step 12: check the Wi-Fi setting number 12.
-- Step 13: check the Wi-Fi setting number 13.
-- Step 14: check the Wi-Fi setting number 14.
-- Step 15: check the Wi-Fi setting number 15.
-- Step 16: check the Wi-Fi setting number 16.
-- Step 17: check the Wi-Fi setting number 17.
-- Step 18: check the Wi-Fi setting number 18.
-- Step 19: check the Wi-Fi setting number 19.
-- Step 20: check the Wi-Fi setting number 20.
-- Step 21: check the Wi-Fi setting number 21.
-- Step 22: check the Wi-Fi setting number 22.
-- Step 23: check the Wi-Fi setting number 23.
-- Step 24: check the Wi-Fi setting number 24.
-- Step 25: check the Wi-Fi setting number 25.
-- Step 26: check the Wi-Fi setting number 26.
-- Step 27: check the Wi-Fi setting number 27.
-- Step 28: check the Wi-Fi setting number 28.
-- Step 29: check the Wi-Fi setting number 29.
-- Step 30: check the Wi-Fi setting number 30.
-- Step 31: check the Wi-Fi setting number 31.
-- Step 32: check the Wi-Fi setting number 32.
-- Step 33: check the Wi-Fi setting number 33.
-- Step 34: check the Wi-Fi setting number 34.
-- Step 35: check the Wi-Fi setting number 35.
-- Step 36: check the Wi-Fi setting number 36.
diff --git a/before/notes.md b/after/notes.md
index 3f4451d..3e61fa5 100644
--- a/before/notes.md
+++ b/after/notes.md
@@ -1,5 +1,4 @@
 # Notes
 
-- The wifi-fix module is deprecated since November.
 - The printer guide is old.
 - The standup is on Monday at 9:00.
diff --git a/before/old/wifi-notes.md b/before/old/wifi-notes.md
deleted file mode 100644
index 5b55bb9..0000000
--- a/before/old/wifi-notes.md
+++ /dev/null
@@ -1,4 +0,0 @@
-# Wi-Fi notes
-
-- The Wi-Fi router restarts at night.
-- The Wi-Fi password is in the vault.
```

## The handbook files before and after Accept

Before:

```
.hidden.md
index.md
keep.md
modules/
modules/printer/
modules/printer/index.md
modules/wifi-fix/
modules/wifi-fix/index.md
notes.md
old/
old/wifi-notes.md
private/
private/secret.md
```

After:

```
.hidden.md
index.md
keep.md
modules/
modules/printer/
modules/printer/index.md
notes.md
private/
private/secret.md
```

The root index.md after Accept:

```markdown
# removes

The guides of this handbook.

- [notes.md](notes.md): the notes of the team.
- [Printer](modules/printer/index.md): how to use the printer of the office.
- [keep.md](keep.md): the lines that stay.
```

## The refusals of the second request (then Reject)

- `{"op":"remove_file","file":"missing.md"}`: The removal of the file missing.md: The file missing.md does not exist.
- `{"op":"remove_file","file":"../x.md"}`: The removal of the file ../x.md: ../x.md is not a Markdown file that gcontext may change.
- `{"op":"remove_file","file":"/etc/hosts"}`: The removal of the file /etc/hosts: /etc/hosts is not a Markdown file that gcontext may change.
- `{"op":"remove_file","file":"index.md"}`: The removal of the file index.md: The root index.md is the guide of the handbook. It cannot be removed.
- `{"op":"remove_file","file":".hidden.md"}`: The removal of the file .hidden.md: .hidden.md is not a Markdown file that gcontext may change.
- `{"op":"remove_file","file":"private/secret.md"}`: The removal of the file private/secret.md: private/secret.md is not a Markdown file that gcontext may change.
- `{"op":"remove_file","file":"keep.md"}`: The removal of the file keep.md: The file holds a line that the rules of the handbook protect: "- Keep: the office opens at 8:00.".
- `{"op":"update","file":"notes.md","id":"n2"}`: The update of n2: The change has no new text. A fact that goes is a supersede.
- `{"op":"remove_file","file":"modules/printer/index.md"}`: applied
- `{"op":"remove_file","file":"modules/printer/index.md"}`: The removal of the file modules/printer/index.md: The file modules/printer/index.md is removed by an earlier change of this proposal.
- `{"op":"update","file":"index.md"}`: applied
