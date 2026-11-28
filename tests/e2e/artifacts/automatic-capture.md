# Automatic capture proof

Run: `npm run e2e:automatic`. The real CLI runs `gcontext serve` with the stub runner and `gcontext connect` in temporary projects. The hook commands that connect writes run through /bin/sh with fake hook input. No model call.

PASS  1. A ready mark with the switch off starts nothing: the send answers ready off, no mark file, no capture, no model call
      The SessionEnd hook sent the record with ?ready=ended. The switch is off by default (the card: {"on":false,"reasons":["the conversation ended","after compaction","after 100 new messages"]}), so the server kept no mark: no file in ready/, no capture, no model call.
PASS  2. A ready mark with the switch on starts exactly one capture, and the handbook changes with no click: the proposal is accepted by the server
      One mark, one capture (a1/capture-2026-11-25T22-40-56), accepted by the server: index.md has the new line. The row says "automatic, the conversation ended", "accepted, 1 file". Model calls: 2.
PASS  3. A lost SessionEnd mark arrives later: Claude Code ends the hook during its 2 seconds, and the next send of the same agent sends the mark, and the session is captured
      The killed SessionEnd hook left /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-automatic-9s45Ux/tmp/gcontext-ready/a-lost.end with the record address. The Stop hook of the next conversation sent the record of a-lost with ready=ended, emptied the file, and the server captured a-lost and accepted it. a-next got no mark: 1 message, under 100.
PASS  4. Two ready marks of two projects at the same time both run, one after the other
      Both marks ran: alpha ended 2026-11-25T22:41:08.609Z, then beta started 2026-11-25T22:41:08.838Z. One capture at a time for the whole server.
PASS  5. A ready mark during a running capture waits, then runs
      The mark of a4 came while a3 ran: 1 running, 1 waiting. Then a4 ran, and both were accepted.
PASS  6. A second ready mark with no new messages starts nothing
      A second ended mark of a1 with no new message: "No new message since the last capture.". No capture, no model call.
PASS  7. A conversation that continues after ended gets a second part with only the new messages
      Part 2 of a1 took only the new messages: ["Keep the cache on disk. We keep the tide cache for 6 hours.","Done: Keep the cache on disk.."], with 2 earlier messages as context. The row has 2 parts.
PASS  8. A conversation of two days with a gap of hours stays one row
      a-days has messages on 12 Nov 08:00 and 13 Nov 19:00, a gap of 35 hours: one row, state done, 4 entries, one capture of all of them.
PASS  9. A compaction summary never counts as new work and never counts toward the message count (100)
      99 messages and 10 summaries: no mark. One more message: the mark count, and a capture of the 100 messages with no summary. Then PreCompact: the mark compacted, and a part with only the message after it. The row: automatic, after 100 new messages; automatic, after compaction.
PASS  10. An old discarded message is never captured again, and a discarded conversation starts nothing
      a-old: the old discard mark of its 8:00 cut kept "Old discarded work." out; the capture took ["New work after the break. We keep the tide cache for 6 hours.","Done: New work after the break.."]. a-gone, discarded on the page: "The session is discarded.", no capture.
PASS  11. A refused capture (no first fact index, a lock) shows its message on the row and does not loop; the next mark tries again
      gamma: "This handbook has no fact index yet. Build the fact index first: gcontext build gamma. Then capture again." on the row, one mark, no model call, no second try. alpha under a lock: "The handbook is locked. Wait for its current capture to finish. Open the capture to see its progress." on the row, no second try. After the lock went, the next ended mark captured a-lock, and the row has no failure.
PASS  12. A client with no ready field shows no switch, and the core has no check of a client name
      The curl card has no switch, and the switch action refuses it. A text send of curl with ?ready=ended answers ready off. The core files src/gateway/ready/marks.ts, viewer/server/automatic.ts, viewer/server/automatic-rows.ts, src/gateway/server/records.ts, src/gateway/server/text.ts, viewer/src/agent-card.tsx name no client outside comments. client.json says "after 100 new messages", READY_COUNT is 100.
PASS  13. Old claude-code/2 rows and packages still work as before
      A package with ended false shows as open, as before (quietMinutes of the package reader). npm run e2e:sessions passes: the old claude-code/2 capture, its discard and delete marks, and the old queued cut path.
PASS  14. The proof stays in its temporary folders and makes no model call
      Every call went to the stub runner (24 calls: extract and operations). The data folders are in /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-automatic-9s45Ux.
PASS  15. The viewer shows what gcontext did by itself: Accepted by gcontext with the reason and the agent in the dock, part N of M, auto on the row, the failed message on the row (the viewer review, item 1)
      The dock of part 1 of a1: "Accepted by gcontext, 11:40 PM Automatic: the conversation ended. Agent: alpha-mac.". A part by hand: "Accepted by you, 11:40 PM". The meta line: part 1 of 2; the History menu line: "Automatic: the conversation ended. Accepted, 1 file.".
      The rows: a1 and g1 each carry "auto" next to the time, and g1 shows "Automatic capture failed. This handbook has no fact index yet. Build the fact index first: gcontext build gamma. Then capture again."
PASS  16. The switch says what it does (the viewer review, item 3): under You allow, Capture and accept by itself, off: you capture and accept each session in Sessions; on: gcontext captures and accepts with no review, model calls run on the server, and the triggers of client.json; no other switch speaks of model calls
      On: "Capture and accept by itself on gcontext captures each session of this agent and accepts the changes. No review. Model calls run on the server. It starts when the conversation ends, after compaction, and after 100 new messages." Off: "Capture and accept by itself off You capture and accept each session in Sessions." The words of the triggers come from ready of client.json.
PASS  17. A session says who sent it, and the Changes list and the home line say what gcontext did by itself (the viewer review, items 2, 6, and 11): the row has its agent, the header links to its card, the title stays the row title, Source details says Agent and File on the server, command tags fold into one line, Changes says gcontext, automatic with no Undo, and the catalog has the count and the last change
      a1: agent {"id":"alpha-mac","label":"<label>","client":"Claude Code"}, title "Add the tide cache. We keep the tide cache for 6 hours." in the row and in Capture history. The header meta: "Nov 11, 10:00 AM 4 messages <label>", with the link to the card.
      Source details: "Source details Agent <label> (Claude Code) File on the server /srv/records/a1.jsonl Messages in this part 1". The command fold: "/effort, a Claude Code command (3 lines)".
      Changes of alpha: Today 23:42 gcontext, automatic index.md +1 Check the lock. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Old discarded work. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Step 0. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Step 0. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Start the harbor list. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Add the tide cache. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Add the wind. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Add the moon phase. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Sort the harbors. We keep the tide cache for 6 hours. 23:41 gcontext, automatic index.md +1 Name the tide stations. We keep the tide cache for 6 hours. 23:40 gcontext, automatic index.md +2 Add the tide cache. We keep the tide cache for 6 hours.. The catalog: {"todo":2,"last":{"time":"2026-11-25T22:42:02.917Z","who":"automatic"}}.

Run folder: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-automatic-9s45Ux
