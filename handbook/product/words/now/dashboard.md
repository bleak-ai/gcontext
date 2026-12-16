# Words of the Dashboard

Use these words in text that a user sees. One thing has one name. Most of them are the words of context-health, because the Dashboard shows its report. Bernat has not picked them for gcontext yet: a word that he changes is changed here and on the page in the same change.

| Word | Meaning |
| --- | --- |
| Dashboard | The first page of a project: how well the agent finds what it needs, and what to change |
| project | A folder of code where an agent works. It has a Dashboard with or without a handbook |
| context health | The score of a project, from 0 to 100. Good starts at 75, Mixed at 50, and Poor is below 50 |
| Estimate | A map score in the older report, calculated when the git history check had too little evidence to confirm it |
| analysis | Reads session records for what the agent needed and what it found, then updates the context health score and the list of errors. "Analyze" is the button |
| need | On the project screen: one moment in a real session where the agent had a rule or needed a fact about the project or your ways: a rule line that the rule check judged, or a time you had to tell the agent something. The score counts them: "Your agent had a rule or needed a fact 13 times in 6 sessions. Each time is worth 7.7 points." Approved in the prototype problems-v1 on 2026-12-08. On the older Dashboard it still means one file or one fact that the agent needed for a piece of work in a session ("Recorded needs") |
| Routes to information | The recorded needs by the way the agent got them |
| Found directly | The need was at the start of the session, or one link from it |
| Found through extra links | The agent followed two or more links, or a link to a folder only |
| Found by search | No link led to it, and the agent found it by a search |
| Missed | No link led to it, and the agent did not find it |
| context file | A file that an agent can read to learn about the project: the instructions that load at the start, and the Markdown files that they link |
| suggested change | One edit of the context files that the report proposes, as an instruction for the agent |
| the edit | The text of one suggested change, as the agent gets it. "Show the edit" and "Hide the edit" open and close it |
| covers N needs | The recorded needs that get a better route when the agent makes the change |
| Copy all for your agent, Copy | The buttons that copy every edit, or the edit of one change. The person pastes it in a session of the agent |
| the next step | The one thing to do now. It is the line under the score, with the only filled button of the page |
| Nothing to do now | The line of the next step when the report suggests no change and no session waits |
| wait for an analysis | Sessions that an analysis would run now: "4 sessions wait for an analysis.", with or without a score |
| Newer than the report, Not in the report | The words of a row of a session that the report does not have, only when the analysis tool gives no list of sessions. With no report the row says "Not analyzed yet" |
| Waits for an analysis | The mark of a row of a session that the next analysis reads: the same sessions as the count of the panel. The head of the page of that session says it too |
| One message only, not analyzed; Older than the newest N, not analyzed; Too long, not analyzed; Not started by you, not analyzed; No message from you, not analyzed; A session of a fix, not analyzed | The reason on a row of a session that the analysis leaves out |
| In the score, Analyzed, no score yet, In the report, not analyzed, Newer than the report, Not in the report, Not analyzed yet | The one state in the head of the page of a session. When the estimate names the session, the head says the word of its row on the Dashboard instead: "Waits for an analysis", or the reason why an analysis leaves it out ("One message only, not analyzed", and the others) |
| Heavy | A session that read far more files than most sessions of the project: one of the tenth with the most tokens, and at least 3 times the middle one |
| in the score | An analyzed session with at least one measured goal. A small dot marks it |
| tokens of files read | The tokens of the files that the agent and its subagents read in a session. "Most tokens read" orders the sessions by it |
| Check the files again | The free count of the files, with no model call. On the Dashboard it shows "Your files now" with the time of the count, each count with "was" and the count of the report, and what became of the changes, for example "The report had 16 changes: 3 are done or moved, 11 still fit, 2 could not be checked. Counting your files today found 2 more." The numbers add up: had = done + fit + could not be checked The score stays. The Context map has it too, as a quiet button beside "Your files changed after this report.", and then shows "now N, was M" beside its heads |
| Copy the other N for your agent | The second button when some changes are stale: it copies the changes that are not stale |
| A file of this change no longer exists, A file of this change was edited after the report | The two marks of a stale change. A mark stands in the place of the reason of the change, and the reason shows with the edit |
| Analyze when a Claude Code session ends | An unchecked choice in the Analyze confirmation. With this choice on, the Dashboard says "Analysis starts when a Claude Code session ends" and offers "Turn off" |
| smaller changes | The changes of the report after the first ten. "Show N smaller changes" lists them |
| Show N more, Show N more of M | The button under a list of the Dashboard. It says how many rows it adds, and of how many only when some are left after it: "Show 16 more of 59", "Show 5 more" |
| Report of 24 Nov | Under the score of a row of the list of projects: the day of the report, when the report has a score or suggested changes. The Dashboard says the same with the time |
| the start | What loads at the start of every session, such as CLAUDE.md. "tokens of your project files load at the start of every session" counts only the files of the project |
| route | The way from the start to a need through links. The page counts it in links ("2 links away") |
| steps, lost file, times | Words in the text of a suggested change. They come from the report of the analysis tool, as it wrote them: a step is one link of a route, a lost file is a file that no link reaches, and times counts how often the work needed a file. The page does not change that text |
| Look at this project | The first read of a project with no report. It counts the context files and makes no model call |
| the report | What context-health saved for a project: the score, the routes, four questions, and the suggested changes. "Report of 24 Nov, 12:34" is its time |
| What the report found | The four questions of the report, with their answers |
| Context files | The part of the page with the counts of the context files, and the way to the Context map |
| Context map, History | The two other pages of a project: where its context files are, and its reports over time |
| follow-up calls | The paid model calls of an analysis that are not for one session: they group the work and find facts that are written twice. "Run the follow-up calls" is the button when only they wait. "Check" is never their name: it is only the free count of the files |
| N sessions to review | The way from the Dashboard of a project with a handbook to Review, in the line under the title, and the line of its row on the list of projects. N is the To do count of the home row: the sessions that gcontext could not capture and that wait for the person. Review then opens on To do with the first of them |
| N sessions were not added to the handbook. Open one, then choose Capture or Discard. | The line under the title Review when sessions are to do. With no pending sessions: "Nothing to do." Before the first session the page shows its empty-state guidance. |
| Capture, Discard | The two buttons of the dock of a session. "Capture reads this session and uses your handbook rules to propose changes for review. Discard leaves the session out." |
| N sessions that your agents sent from this project | The line over the list All of Review on a local handbook, with "also the N that have not ended yet" |
| sessions that start with the same message | The sessions of Review that start with the same first message as three or more others: an agent that starts other agents sends them. All folds them at its end: "Show N sessions that start with the same message". A session to do never folds |
| Projects | The page name of the list of projects, in the bar after the brand gcontext |
| gcontext, the brand | The top of the sidebar of every page of a project, and the bar of the list of projects. It leads to the list of projects |
| Files | The page of the handbook files of a local project, an item of the sidebar (2026-12-16) |
| Relearning | The page of the intents: the things the agent had to learn again and again, an item of the sidebar. The address stays `#/project/<key>/i` (2026-12-16) |
| Home | The first page of a project, an item of the sidebar in the group Overview: the four numbers, Needs your attention, Checks, Problems that cost the most, and Activity (2026-12-16) |
| Needs your attention, Problems that cost the most, Activity | The three parts of Home. Activity has only what the data has: Fix applied, Fix confirmed, Came back, Checked (the last check), Handbook change, Session ended. There is no page of all activity (2026-12-16) |
| How it is computed | The way from the score on Home to the sentence of the needs, the bar and the weights (2026-12-16) |
| Problems | The page with the table of the problems, an item of the sidebar. Never "Findings" (2026-12-16) |
| Open, Fixed, waiting, Confirmed, Dismissed, All | The statuses of a problem in its small badge, and the filters of Problems. The button that dismisses one stays "Not a problem" (2026-12-16) |
| Proposal, Problems (the tabs of Review) | The two tabs of the right pane of Review on a local handbook. Problems lists the saved problems of the session with Apply change, Not a problem and Open in Problems. A session that the check has not read: "Not checked yet." with "Check the sessions on Home". A checked session with none: "No problems in this session." On a row of the list: "Not captured · 1 problem" (2026-12-16) |
| Costs N points | What a problem costs the score, in its panel. The column of the table is Costs ("9 points"). Never "Impact" (2026-12-16) |
| Apply change, Edit | The buttons under the change in the panel of a problem. Edit makes the new line a box, with Ask the AI to rewrite it, Apply, Send as a proposal and Cancel (2026-12-16) |
| Automatic checks: On, Off | The line at the bottom of the sidebar with its switch: gcontext checks each session when it ends (2026-12-16) |
| Newest session | The label of the time on the card Sessions on this Mac of the Agents page |
| for your files now | The words at the right of Suggested changes on the Dashboard: the changes are the ones of the report, for the files as they are |
| left out | What the copy for the agent does with a change or a row that no longer fits: it is not in the copy, and one line says how many |
| no longer fit | A saved change whose files went away or changed after the report: "N changes of the report no longer fit". It is the name of the closed part under the changes after a check. The line over the list says the same set as "done or moved", so the closed part does not say it again |
| Not checked, could not be checked | A saved change that rests on a session that went on after the report: the free check can not tell if it is done. "Not checked: 2 changes of the report" is the name of its own closed part after a check, with the line "The sessions behind these changes went on after the report, so this free count can not tell if they are done." The count line says "2 could not be checked". It is never called done |
| Analyze N sessions? | The confirmation explains what it reads in the session records and what it updates |
| main changes | After a check with smaller changes that fit too: "Give the 5 main changes that fit your files now to your agent. The other 6 are smaller changes, under the list." The main changes are the ones that Copy all gives |
| Your files changed after this report. | The line at the top of the Dashboard and of the Context map when a listed file is gone or changed after the report. Check the files again is beside it |
| No longer in your files | The calm mark of a file of the Context map that is gone. It is left out of Copy for your agent |
| The file is there now | The calm mark of a broken link of the Context map whose file exists now. It is left out of Copy for your agent |
| now N, was M | Beside a head of the Context map after Check the files again: the count of the files now, and the count of the report. The line at the top then says "Counted today, 09:45. The lists stay the ones of the report." |
| main agent | The agent of the session, without its subagents. The page of a session counts what the main agent read |
| Loaded at the start | What loads before the first message of a session: the system text, the tools, and the instructions files. The page of a session has it as a head, and the History names its chart "Tokens loaded at the start" |
| Tested versions | The part of the History with the saved copies of the context files and how each one answered the test questions |
| How a version is tested | The closed part under the head of Tested versions: what a version is, and why its score and its counts can differ |
| test questions | The questions that the analysis asks each saved version. A version was asked only the ones that it was tested with, and a row counts only the answers that have a verdict, so the counts differ from row to row |
| Not ended yet | The state of a session that has not ended, on every page (session-states.md). It is not to do |
| Find and change | The way from the foot of the tree of Files to the older Handbook page, with the search of a file, the displays, Change, and the fact index |
| Map, Ask for a change | The two buttons in the path bar of Files: the Branches display as its own page, and the Ask box (2026-12-16) |
| Problems that point here, History, Read by the agent | The right column of Files, about the open file. Read by the agent says only "Reached from the start file in N links" (2026-12-16) |
| Added today by | The line over a paragraph of a file that a change of today added, with the link to its session (2026-12-16) |
| All changes of the handbook | The way from the History of a file to the list of every change of the handbook (2026-12-16) |
| N versions have no score yet | The History says it one time over the list of tested versions. A row with no score has an empty place |
| All projects, Try again | The two ways out of a page that did not open. Every page of a project has them in the same form |
| intent | One piece of understanding of the project that comes back in many sessions, and that the agent has to learn again and again: "How a tide table is read". The first view of the project screen lists them in two groups. Approved in the prototype on 2026-12-05 |
| goal | One thing that the person asked for in one session. It was called "intent" before 2026-12-05. Each goal has 100 points, split equally between the parts we could measure for it. The score is the average of the goals. Approved in the prototype on 2026-12-05 |
| Finds the file | The share of needed file uses already in context or reachable from a start file. |
| Reads little | The share of tokens read that the goal needed. |
| Has the answer | One divided by one plus the number of missing facts the person supplied. |
| Checked by file | The saved method that measures these three parts for each goal. |
| asked in N sessions | The count beside an intent: the sessions where it came back. Approved in the prototype on 2026-12-05 |
| N things the agent had to learn again and again | The line under the title of the project screen, with the count of intents. Approved in the prototype on 2026-12-05 |
| problem | A need that went wrong in a real session, with what it cost you and its fix. Four kinds: Ignored, Out of date, You explained, Not found. Approved in the prototype problems-v1 on 2026-12-08. The five types of 2026-12-05 (Not followed, Out of date, Contradicts, Missing, Hard to find) are gone with the old view |
| Your score | The score on Home (before 2026-12-16 on top of Problems), of 100: each need is worth 100 divided by the needs, and a problem takes away what it cost you. Approved in the prototype problems-v1 on 2026-12-08 |
| You stepped in, It did the wrong thing, It took the long way | What a problem cost you: a full need (you had to correct, remind or explain), 3/4 of a need (it went against your notes and you did not have to step in), 1/4 of a need (it searched or read the code; not found yet by the checks). Approved in the prototype problems-v1 on 2026-12-08 |
| Ignored | A kind of problem: "Your notes say it. The agent did something else." Approved in the prototype problems-v1 on 2026-12-08 |
| Out of date | A kind of problem: "Your notes say it, but it is no longer true." Approved in the prototype problems-v1 on 2026-12-08 |
| You explained | A kind of problem: "Your notes did not say it. You had to explain." Approved in the prototype problems-v1 on 2026-12-08 |
| Not found | A kind of problem: "Your notes say it. The agent searched the code instead." Approved in the prototype problems-v1 on 2026-12-08 |
| Not sure | The tag of a problem when code had to correct the answer of the model (a cite or a quote it rejected). Approved in the prototype problems-v1 on 2026-12-08 |
| Where it is written and where it happened | Two parts of the panel of a problem (before 2026-12-16 one toggle of a row): the file, the line and its exact text (or "Not written anywhere on 3 Dec"), next to the session, the message, and your own words. Approved in the prototype problems-v1 on 2026-12-08 |
| Not a problem | The button in the panel of a problem: the problem leaves the score and becomes Dismissed, with "Put back" (before 2026-12-16 a fold at the end of the list). Added on 2026-12-08 by the build plan; the prototype has no such button |
| Confirmed, It came back | A fix that a later session confirmed (its points came back: "It gave back 4 points"), and a fix after which the problem happened again (it is open again). Before 2026-12-16 the group "Fixed and confirmed". Added on 2026-12-08 by the build of slice 7; the prototype has only "Fixed, waiting to see" |
| Send as a proposal | The second way to use a fix of Problems: a draft version with the change. "It waits as a draft in Versions." Approved in the prototype problems-v1 on 2026-12-08, with the text of decision 2 of the build plan |
| Ask the AI to rewrite it | The button in the fix of a problem: the AI writes the new line from your words, 1 model call (Sonnet). Approved in the prototype problems-v1 on 2026-12-08 |
| Fixed, waiting | The status of a problem whose fix is applied (before 2026-12-16 the group "Fixed, waiting to see"): its points come back only when a later session confirms the fix. If the problem happens again, it comes back. Approved in the prototype problems-v1 on 2026-12-08 |
| Check now | The manual action in the check status on Home. It reads the newest eligible sessions after one confirmation. |
| Retry | The action on Home after an automatic check failed three times. It shows how many sessions failed and how many model calls to expect. Confirm once to retry those sessions. |
| Read them | The one-time action for sessions older than the first automatic check. The status names their count and expected model calls before one confirmation. |
| test | A question an agent answers from saved project files. Its information check says Passed, Missed, Needs your decision or Could not check. |
| expected answer | What the answer should say, its points and the source of those facts. The source can be a file or your words. |
| point | One fact a good answer must state and support with text the agent saw. |
| point check | The second Sonnet call checks the answer against the expected points and saved passages. Code verifies the passages and decides the grade. |
| gap test | A test based on your words about something missing from the project. Its answer can pass once the agent finds and explains it. |
| version | A saved copy of the context files. Its name is its day, "Version of 4 Dec", or the name you gave it. Approved in the prototype on 2026-12-05 |
| draft | A version made from fixes that is only in the store of versions: the handbook does not change until "Use this version". It has no score yet. Approved in the prototype on 2026-12-05 |
| In the handbook | The version whose files are in the handbook now, in the version chip: "In the handbook: Version of 4 Dec", or "In the handbook: changed since Version of 4 Dec" when the files differ from every saved version. Approved in the prototype on 2026-12-05 |
| In the project | The same chip, and every sentence of the project screen that says "the handbook", for a project with no handbook of gcontext: "In the project: Version of 4 Dec", "Where the project did not help the agent." Added on 2026-12-05; Bernat has not picked it yet (other options: "the files", "the context files") |

## Names that wait for Bernat

These names changed with the one top bar of a project with a handbook (2026-12-01). The bar became the sidebar and the path bar on 2026-12-16. Bernat has not picked them. Each has the options for his choice.

| Name now | Was | What it names | Other options |
| --- | --- | --- | --- |
| Review | Sessions, in the bar of a local handbook | The page where the person looks at what gcontext captured from each session, and at the proposals that wait. Its count is the To do of the home row | Captures, To do |
| Agents | Advanced (a link to the old Sessions page), and Agents of the old bar | The Agents page of the handbook, now an item of the sidebar | Connections |
| the name of the project in the path bar | the long name `local-<folder>-<12 hex>` | The folder of the project. The long name is only in the tooltip. The first line of Rules and the tree of the Handbook show the folder name too | |
| Find and change | no way to the older Handbook page from the bar | The link at the foot of the tree of Files, to the page with the search, the displays, Change, and the fact index | Search and change, More of the handbook, Tools |
| Review, in two sentences of the Agents page | Sessions | "Open it in Review to capture it." and "The sessions it sent stay in Review.", on a local handbook only | |
| Not ended yet | Open, and Open now on the page of a session | The state of a session that has not ended: in Review of a local handbook (the list and the meta line), on the row of the Dashboard, and in the head of the page of a session. One word in `viewer/src/session-states.md`. It is not to do: only Not captured is | Still running, In progress |
| Capture history | History, the link in the head of a session | The list of captures of the handbook, on a local handbook and on `gcontext serve` | Captures |
| Sessions to review | Sessions, the button that opens the list on a phone | The list of sessions in Review, on a local handbook only | Sessions |
| Model calls | AI calls, the pane of a session | The calls to the model of a capture, on a local handbook and on `gcontext serve`. Model calls is the word of the product | AI calls |
| Summarize the session, Summary | Run Preanalyse, Preanalyse | The first read of a session that says what happened, on a local handbook only. Proposal stays: it is a product word | Overview |
| Sessions on this Mac | Package inbox, a card of the Agents page | Where gcontext keeps the sessions of the agents of the project, on a local handbook only | Session inbox |
| sessions that start with the same message | no fold | The fold at the end of All in Review for the sessions that another agent started | Worker sessions, Background sessions |

Two clashes stay open for him. Review is also the name of the third step of a session (Session, Capture, Review). History is the page of the reports of a project, and Capture history is the list of captures under Review. On `gcontext serve` the tab keeps its name Sessions.
