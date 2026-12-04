# Direct changes proof

Run by `npm run e2e:edit`. One test handbook with an up-to-date fact index in a temporary data folder, and two agents:
claude.ai (a connector that reads and sends) and a script that only sends. The MCP door runs on a local server on
127.0.0.1; the viewer actions run in the proof process. No model call: the stub runner has no answer, and a fake claude
command records any call.

Result: all checks pass. Ways checked: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14.

## Checks

- PASS: The two agents register: claude.ai (reads and sends) and a script that only sends (200, 200)
- PASS [1]: tools/list of the door of the agent has the three read tools and the four write tools (list, read, search, report, write, edit, move, remove)
- PASS [1]: The descriptions of the write tools say: only for an agent with Change files on (h are made. It works only for an agent with Change files on.)
- PASS [2]: The door with no agent refuses each write tool with the line that it needs a connected agent (This door of the handbook edits names no agent, so | This door of the handbook edits names no agent, so | This door of the handbook edits names no agent, so | This door of the handbook edits names no agent, so)
- PASS [2]: The door of an agent with Change files off refuses each write tool with the line of the switch (Change files is off for this agent of the handbook | Change files is off for this agent of the handbook | Change files is off for this agent of the handbook | Change files is off for this agent of the handbook)
- PASS [2]: An agent that only sends reaches the door, and a write tool answers that reading is off (200 Reading is off for this agent. Turn on Read on its card in gcontext, Agents tab.)
- PASS [2]: The handbook did not change, and no record was written
- PASS [3]: The card of claude.ai has the switch Change files, off by default; the card of the script that only sends has it off, and its Read is off, so the card shows it grey ({"on":false})
- PASS [3]: agent-change-files refuses the agent that only sends: its Read is off (Read is off for this agent. Turn on Read to use this.)
- PASS [3]: agent-change-files turns it on: the agent file has changeFiles: true, and the card says on
- PASS [3]: A new register of the agent keeps the switch on
- PASS [4]: The seven changes pass: two writes, one edit, two moves, two removes
- PASS [4]: write makes a new file in a new folder, and write gives a file its whole new text
- PASS [4]: edit replaces the exact text
- PASS [4]: move takes a file to its new path with the same text
- PASS [4]: move takes a folder with its files, and the old folder is gone
- PASS [4]: remove takes a file, and its folder goes when it is empty
- PASS [4]: remove takes a folder with all its files
- PASS [4]: The hidden entry and the excluded file did not change
- PASS [4]: Each change made exactly one record in <state folder>/changes/, in time order, with its kind, paths, from and to, and folder files ([{"kind":"new","path":"places/index.md","paths":["places/index.md"]},{"kind":"changed","path":"index.md","paths":["index.md"]},{"kind":"changed","path":"nomad/van.md","paths":["nomad/van.md"]},{"kind":"moved","from":"nomad/cafes.md","to":"places/cafes.md","paths":["nomad/cafes.md","places/cafes.md"])
- PASS [4]: Each record names the agent, has a time, and is done
- PASS [4]: The before and after copies: the new file has only an after copy, the changed file both, the moved file both at their paths, the removed folder only its before copies
- PASS [9]: The records of the moves and the removes say the fact index took them (updated); a write or an edit leaves it to the build
- PASS [9]: The facts of a moved file go to its new path, with the same IDs: nomad/cafes.md to places/cafes.md, team/notes.md to people/notes.md
- PASS [9]: The facts and the records of the removed files go: crisis/norway.md and the three files of house/
- PASS [9]: Every other fact stays as it was, nomad/van.md too: the build reads its change
- PASS [9, 13]: The changes made no model call
- PASS [5]: Each of the 18 bad calls is refused with its reason: protect, exclude, a path outside, a hidden path, an old text two times or missing, an existing target, a move into itself, a missing path
- PASS [5]: The refusals changed no file and wrote no record
- PASS [4, 12]: direct-changes gives the edit prompt of the mock, the agents that reach the door with their switch (claude.ai on; not the agent that only sends), and the seven changes newest first, none blocked
- PASS [4]: The texts of a row: the changed file before and after, and the files of a removed folder
- PASS [6, 8]: Undo of the newest change, the removed folder house/, puts its three files back exactly
- PASS [6]: The change is marked undone with its time, and the history shows it undone
- PASS [6]: A second Undo of the same change is refused (This change is undone already.)
- PASS [7]: Undo of the older edit of nomad/van.md is refused while a newer change touched the file, with the text of the mock, and the file stays (Changed again later. Undo the newer change first.)
- PASS [6, 7]: After the Undo of the newer change, the Undo of the older one works, and the file has its first text
- PASS [8]: Undo of the moved folder: team/ is back with its files, people/ is gone
- PASS [8]: Undo of the moved file: nomad/cafes.md is back, places/cafes.md is gone
- PASS [9]: The Undo of a move moves the facts back by code: nomad/cafes.md and team/notes.md have their facts again
- PASS [8]: After the Undo of every change, the handbook is exactly as at the start: every file, every folder, the empty folder, and the hidden entry (20 entries compared)
- PASS [10]: The fact index is behind, and the Handbook tab line counts the 4 files of the direct changes that it does not know: house/a.md, house/b.md, house/c.md, crisis/norway.md (4)
- PASS [10]: The dry run of the build plans the work needed for the changed files (1 calls for 4 files)
- PASS [10, 13]: The dry run makes no model call and does not change the fact index
- PASS [10]: The viewer action index-cost gives the same count
- PASS [10]: With a fact index that knows every file again, the line goes (0 files)
- PASS [9]: With the lock of the handbook busy, the move and the remove still change the files at once and do not wait (Moved nomad/van.md to van.md. | Removed crisis/ with 1 files.)
- PASS [9]: The fact index did not change, and the records say skipped (skipped, skipped)
- PASS [10]: The skipped move and remove are behind: the line counts the moved file one time and the removed file (2)
- PASS [8]: Their Undo puts the files back
- PASS [11]: Accept works while claude.ai has Change files on: the proposal is accepted and its file is written ({"status":"accepted","written":["accepted.md"],"leftOut":[]})
- PASS [14]: Changes lists the accepted capture first, as you accepted, with accepted.md +3, its session, and no direct change of it ({"key":"capture:<run>/data/edits/traces/s1/capture-1","time":"2026-12-02THH:MM:16.653Z","who":"you","files":[{"path":"accepted.md","added")
- PASS [14]: Changes lists every direct change with its agent and its record, newest first (10 of 10)
- PASS [14]: A changed file of a direct change has its added and removed lines ([{"path":"nomad/van.md","added":1,"removed":1}])
- PASS [12]: The switch row under You allow: Change files directly off, The agent only reads the handbook. Its changes come as proposals. (You allow Change files directly off The agent only reads the handbook. Its changes come as proposals.)
- PASS [12, 14]: The switch row on: it says where the Undo is now, Handbook, Changes (You allow Change files directly on The agent writes handbook files at once, with no proposal. Each change has an Undo in Handbook, Changes.)
- PASS [12, 14]: The Change dialog: the text, then the link Edit with an agent, then Cancel and Propose changes. No link Direct changes (Change the handbook Edit with an agent Cancel Propose changes)
- PASS [12]: Edit with an agent opens inside the Change dialog, under its buttons (Change the handbook Edit with an agent Cancel Propose changes the panel)
- PASS [14]: The Changes row of the accepted capture: the time, you accepted, the file with +3, the link to its session, and no Undo (Today HH:MM you accepted accepted.md +3 s1)
- PASS [14]: The who of each row: gcontext, automatic; you asked; claude.ai, direct with its Undo. Only the direct row has an Undo (Today HH:MM gcontext, automatic modules/mac-disk-space/machine.md +10 -2 Recurring almost full warning HH:MM you asked modules/index.md +1 add this information HH:MM claude.ai, direct nomad/van.md +2 -1 Undo)
- PASS [14]: The filter Direct shows only the direct row (Today HH:MM claude.ai, direct nomad/van.md +2 -1 Undo)
- PASS [14]: No change yet: one line (No change yet. An accepted proposal or a direct change of an agent shows here.)
- PASS [12]: Edit with an agent: the agents that reach the door, each with its switch; with one on, the line that names it, the prompt, and Copy (These agents can change the files. Turn one on, then paste the prompt into it. claude.ai Chat app, connector Change files directly laptop-agent Claude Code Change files directly Paste it into a conver)
- PASS [12]: With every switch off, no prompt shows (These agents can change the files. Turn one on, then paste the prompt into it. claude.ai Chat app, connector Change files directly laptop-agent Claude Code Change files directly)
- PASS [12]: With no agent that reaches the door, one line says so (No agent reaches the gcontext tools of this handbook. Add an agent that reads it on the Agents tab.)
- PASS [12]: The history rows: the day, the time, the kind, the path with the agent under it, Undo; an undone row says when; a row that a newer change touched says so (Today HH:MM Changed nomad/van.md claude.ai Undo HH:MM Removed house/ (3 files) claude.ai, undone at HH:MM HH:MM Moved nomad/cafes.md → places/cafes.md Changed again later. Undo the newer change first. Undo)
- PASS [12]: The whole history renders every record, all undone now, with no Undo button (10 records)
- PASS [12]: The days: Today, Yesterday, then the date (Today, Yesterday, 1 November 2026)
- PASS [12]: The empty history: No direct change yet.
- PASS [12]: The Handbook tab line: N files changed directly, with an explanation and a button to update the fact index (3 files changed directly. Update reads changed files so captures can find the latest facts. Update the fact index)
- PASS [13]: No model call in the whole run, and no claude -p call
- PASS [13]: The handbook and the state folder are under the temporary folder

## The handbook at the start

- .git/
- .git/HEAD
- crisis/
- crisis/norway.md
- empty-folder/
- house/
- house/a.md
- house/b.md
- house/c.md
- index.md
- keep.md
- nomad/
- nomad/cafes.md
- nomad/van.md
- secret/
- secret/plan.md
- team/
- team/index.md
- team/notes.md
- team/verify.py

## The records of the seven changes

- new: places/index.md
- changed: index.md
- changed: nomad/van.md
- moved: nomad/cafes.md -> places/cafes.md
- moved: team/ -> people/ (3 files)
- removed: crisis/norway.md
- removed: house/ (3 files)

## The fact index

- Moved and removed by code with the lock free: updated, updated, updated, updated. The facts dropped: 4.
- With the lock busy: skipped, skipped.
- After the Undo of every change: 4 files behind, and the dry run plans 1 calls: "Update the fact index".

## The door calls

```
/mcp/edits write {"path":"new.md","text":"# New\n"}
  refused: This door of the handbook edits names no agent, so it does not change files. Only a connected agent with Change files on can change them, through the door /mcp/edits/<agent>.
/mcp/edits edit {"path":"nomad/van.md","old":"two","new":"three"}
  refused: This door of the handbook edits names no agent, so it does not change files. Only a connected agent with Change files on can change them, through the door /mcp/edits/<agent>.
/mcp/edits move {"from":"nomad/van.md","to":"van.md"}
  refused: This door of the handbook edits names no agent, so it does not change files. Only a connected agent with Change files on can change them, through the door /mcp/edits/<agent>.
/mcp/edits remove {"path":"house"}
  refused: This door of the handbook edits names no agent, so it does not change files. Only a connected agent with Change files on can change them, through the door /mcp/edits/<agent>.
/mcp/edits/claude-ai write {"path":"new.md","text":"# New\n"}
  refused: Change files is off for this agent of the handbook edits, so the door does not change its files; turn it on in the viewer: Connection, the card of the agent, Change files.
/mcp/edits/claude-ai edit {"path":"nomad/van.md","old":"two","new":"three"}
  refused: Change files is off for this agent of the handbook edits, so the door does not change its files; turn it on in the viewer: Connection, the card of the agent, Change files.
/mcp/edits/claude-ai move {"from":"nomad/van.md","to":"van.md"}
  refused: Change files is off for this agent of the handbook edits, so the door does not change its files; turn it on in the viewer: Connection, the card of the agent, Change files.
/mcp/edits/claude-ai remove {"path":"house"}
  refused: Change files is off for this agent of the handbook edits, so the door does not change its files; turn it on in the viewer: Connection, the card of the agent, Change files.
/mcp/edits/claude-ai write {"path":"places/index.md","text":"# Places\n\n- [cafes.md](cafes.md): the cafes.\n"}
  done: Made places/index.md: 3 lines.
/mcp/edits/claude-ai write {"path":"index.md","text":"# edits\n\n- [places](places/index.md): the places.\n- [people](people/index.md): the team.\n"}
  done: Wrote index.md: 4 lines.
/mcp/edits/claude-ai edit {"path":"nomad/van.md","old":"new tires in March","new":"new tires in April"}
  done: Changed nomad/van.md: 4 lines now.
/mcp/edits/claude-ai move {"from":"nomad/cafes.md","to":"places/cafes.md"}
  done: Moved nomad/cafes.md to places/cafes.md.
/mcp/edits/claude-ai move {"from":"team","to":"people"}
  done: Moved team/ to people/.
/mcp/edits/claude-ai remove {"path":"crisis/norway.md"}
  done: Removed crisis/norway.md.
/mcp/edits/claude-ai remove {"path":"house"}
  done: Removed house/ with 3 files.
/mcp/edits/claude-ai write {"path":"keep.md","text":"# Keep\n\n- The protected line is gone.\n"}
  refused: keep.md has the protected line "Owner: Ana". The settings of the handbook protect it: it cannot change or go.
/mcp/edits/claude-ai edit {"path":"keep.md","old":"Owner: Ana","new":"Owner: Ben"}
  refused: keep.md has the protected line "Owner: Ana". The settings of the handbook protect it: it cannot change or go.
/mcp/edits/claude-ai remove {"path":"keep.md"}
  refused: keep.md has the protected line "Owner: Ana". The settings of the handbook protect it: it cannot change or go.
/mcp/edits/claude-ai write {"path":"secret/new.md","text":"# New\n"}
  refused: secret/new.md is excluded by the settings of the handbook.
/mcp/edits/claude-ai edit {"path":"secret/plan.md","old":"An excluded file.","new":"Changed."}
  refused: secret/plan.md is excluded by the settings of the handbook.
/mcp/edits/claude-ai move {"from":"nomad/van.md","to":"secret/van.md"}
  refused: secret/van.md is excluded by the settings of the handbook.
/mcp/edits/claude-ai remove {"path":"secret"}
  refused: secret is excluded by the settings of the handbook.
/mcp/edits/claude-ai write {"path":"../outside.md","text":"# Out\n"}
  refused: A path with .. is refused. Give a path inside the handbook.
/mcp/edits/claude-ai write {"path":"<run>/outside.md","text":"# Out\n"}
  refused: Give a path inside the handbook, such as product/index.md, not <run>/outside.md.
/mcp/edits/claude-ai write {"path":".hidden.md","text":"# Hidden\n"}
  refused: A hidden file or folder is not part of the handbook.
/mcp/edits/claude-ai remove {"path":".git"}
  refused: A hidden file or folder is not part of the handbook.
/mcp/edits/claude-ai move {"from":"nomad/van.md","to":"../van.md"}
  refused: A path with .. is refused. Give a path inside the handbook.
/mcp/edits/claude-ai remove {"path":"../handbooks"}
  refused: A path with .. is refused. Give a path inside the handbook.
/mcp/edits/claude-ai edit {"path":"keep.md","old":"Dup line.","new":"One line."}
  refused: The old text is in keep.md 2 times. Give a longer text that is there one time only.
/mcp/edits/claude-ai edit {"path":"nomad/van.md","old":"a text that is not there","new":"x"}
  refused: The old text is not in nomad/van.md. Read the file and give its exact text.
/mcp/edits/claude-ai move {"from":"nomad/van.md","to":"keep.md"}
  refused: keep.md exists already. Give a new path, or remove it first.
/mcp/edits/claude-ai move {"from":"people","to":"people/inner"}
  refused: people cannot move into itself.
/mcp/edits/claude-ai remove {"path":"missing.md"}
  refused: missing.md is not in the handbook.
/mcp/edits/claude-ai edit {"path":"nomad/van.md","old":"The van sleeps two.","new":"The van sleeps three."}
  done: Changed nomad/van.md: 4 lines now.
/mcp/edits/claude-ai move {"from":"nomad/van.md","to":"van.md"}
  done: Moved nomad/van.md to van.md.
/mcp/edits/claude-ai remove {"path":"crisis"}
  done: Removed crisis/ with 1 files.
```
