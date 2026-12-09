# Proof of the data rules of the Dashboard

No model call. Fixture reports, a stand-in for context-health, and Claude Code chats, in a temporary folder.

- ok: F1: the root change, a change that targets the new start file, and a folder change with an index file to write are normal changes ({"x1":"fits","x2":"fits","x3":"fits","x4":"gone","x5":"fits","x6":"gone"})
- ok: F2: a saved change whose file is gone, or whose target the report knew and is gone now, is marked gone ({"x1":"fits","x2":"fits","x3":"fits","x4":"gone","x5":"fits","x6":"gone"})
- ok: F3: a path that leaves the folder of the project is not looked at (fits)
- ok: F5: a help call that failed is not kept: the next check asks again and uses --read-only (/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-health-data-YPIHvl/my-proj --no-calls --no-open --no-save --out /var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-check-lGxJk0/report --cache /var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-check-lGxJk0/cache | /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-health-data-YPIHvl/my-proj --read-only --no-open --out /var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-check-ePinpz/report)
- ok: F4: with no start file, the root change and the change that targets the new CLAUDE.md fit, and only the change of a gone file is left out (["x1","x2"])
- ok: The two projects share one Claude projects folder (the case of F8)
- ok: F6: a session that starts with /goal is listed, with the words of the command as its title ({"id":"00000001-0000-4000-8000-000000000001","title":"fix the tide chart","start":"2026-11-30T10:00:00.000Z","reads":0,"readTokens":0,"fresh":true})
- ok: F6: a session that starts with /clear is listed, as a session with no title ({"id":"00000002-0000-4000-8000-000000000002","title":"Session with no title","start":"2026-11-30T09:59:00.000Z","reads":0,"readTokens":0,"fresh":true})
- ok: F7: the sessions of a command do not use up places: 30 sessions of the person show, and none of a command (30 rows)
- ok: F8: a session that ran in a folder under the project is listed, and one of the other project is not
- ok: F8: the session of the other project does not open as a session of this project, and one of this project does
- ok: F9: a tool named __proto__, constructor or toString folds with plain words (The agent used the tool __proto__:|The agent used the tool constructor:|The agent used the tool toString:)
- ok: F10: prose after a closed call stays visible ({"line":"The agent read a file:","detail":"docs/a.md","raw":"[external_agent_tool_call: Read]\nfile: docs/a.md\n[/external_agent_tool_call]","rest":"Then I saw that the file is old."})
- ok: F10: a call with no closing marker folds up to the next marker, and the rest stays visible ({"line":"The agent ran a command:","detail":"ls","raw":"[external_agent_tool_call: Bash]\ncommand: ls","rest":"[external_agent_tool_result]\nREADME.md"})
- ok: F10: the detail is the first body line only, cut at 200 signs ( 200)
- ok: F10: a long run of blank signs folds fast (1 ms)
- ok: F16: a project with a report and no saved choice runs after each end, and writing the run time does not turn it off (2 runs, on null)
- ok: F11: with a busy start lock (another start in progress), the end of a session waits about 1 s and starts nothing (1032 ms)
- ok: F11: the end of a session runs the update by itself after the capture work, with a wait of about 1 s
- ok: F12: a Start that fails answers with the reason and leaves the update by itself with no choice (500 {"error":"gcontext could not start the analysis: EISDIR: illegal operation on a directory, open '/private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-health-data-YPIHvl/health/.runs/routed-e725e7.json'."} null)
- ok: F13: a first analysis of 10 sessions with no own price is priced from the other projects, with their follow-up calls: the real runs ($1.61, $1.78) are inside the range ({"low":0.2,"high":4.96,"basis":"others","projects":2})
- ok: F13: the older field others stays for the client of today ({"low":0.016,"high":0.043,"projects":2})
- ok: F13: a run by itself is priced as one session and the follow-up calls, and says that its first run analyzes the 10 sessions that wait ({"low":0.056,"high":1.873,"basis":"others","projects":2,"firstRunSessions":10})
- ok: F13: with an own price, the low end adds the grouping call and the high end all follow-up calls of the last run and a check of each new session ({"low":0.14,"high":1.31,"basis":"own"})
- ok: F13: with only follow-up calls waiting, the price is of those calls, from three of the cheapest call up to all follow-up calls of the last run ({"low":0.18,"high":0.6000000000000001,"basis":"own"})
- ok: F13: with no price known, the basis is none and there is no number ({"low":null,"high":null,"basis":"none"})
- ok: F14: empty lists: had = done + fit + unchecked = the changes of the saved report ({"had":0,"done":0,"fit":0,"added":0,"unchecked":0})
- ok: F14: no change of today fits: all are done: had = done + fit + unchecked = the changes of the saved report ({"had":3,"done":3,"fit":0,"added":0,"unchecked":0})
- ok: F14: a title twin, a dropped session, a gone file, and a new typed rule from a tool with no saved verdicts: had = done + fit + unchecked = the changes of the saved report ({"had":5,"done":2,"fit":2,"added":1,"unchecked":1})
- ok: F14: the same with a tool that keeps the saved verdicts: the new typed rule is offered: had = done + fit + unchecked = the changes of the saved report ({"had":5,"done":2,"fit":2,"added":2,"unchecked":1})
- ok: F15: the saved change that rests on a dropped session is not done or moved: it is in unchecked
- ok: F14: the gone change with the title of a change that fits counts as kept, and its twin is not one more
- ok: F16: a new typed rule from a tool with no saved verdicts is hidden; with saved verdicts it is offered
- ok: F17: slow is said as not close to the start, with the folder link (103 files are not close to the start (two or more links, or only a folder link))
- ok: F17: 0 saved says that none is in a file that the agent reaches (You told the agent 4 rules by hand. None is in a file that the agent reaches.)
- ok: F17: Yes to the question of typed rules is said as what is true (No, you typed no rule by hand.)
- ok: F18: a null line, a number line, and titles that are not strings are skipped (Odd lines before me)
- ok: F19: a path with ~/ is not looked for under the project ({"gone":["docs/none.md"],"found":[],"changed":0})

All checks pass.
