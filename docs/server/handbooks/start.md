# What Start a handbook does on the server

The steps that a person follows are in [handbook/start/viewer.md](../../handbook/start/viewer.md). This file says what the server makes and checks.

The viewer lists the handbooks with **+ Start a handbook** at the end, and the handbook switch of the top bar has it too. The page asks only the name. Create makes a handbook with no rules, for the client that declares `start` (`claude-code`), and opens its Agents tab.

Why a page and then the agent: "the start should still be from the server ... The name on the page, the purpose should be already on the agent flow" (the maintainer). The agent asks the purpose, writes the rules, and shows the plan one time.

Create writes the state folder `~/.gcontext/<name>/` (`settings.json` with `"start": "empty"`, and an empty inbox, no `rules.md`) and the handbook folder `<GCONTEXT_HANDBOOKS_DIR>/<name>/` with one `index.md` from `templates/root-index.md`. It writes nothing in a project folder, and makes no model call. It refuses a name that exists in the data folder, a name that is not letters, digits, `.`, `_`, and `-`, and a handbook folder that exists with files. Then it writes nothing. The reader is `package`, so the Sessions tab works before the first agent.

The Agents tab then starts with the **Start** box: the prompt for the agent with Copy, and five checks that the page asks every 2 seconds: Rules saved, Plugin in the project folder, Project connected, Kickoff session arrived, First content in the handbook. The box goes when every check is done. The agent saves the rules with `PUT /rules/<name>` and connects the project with `POST /agents/<name>`. Later it changes the rules the same way, or the person does it on the Rules page.

A handbook with no rules: the Rules page says so, a capture is refused with "No rules yet.", and Preanalyse runs (it reads no rules). While the handbook has rules and no content yet (no accepted capture and no direct change), a Claude Code agent gets the kickoff text at the start in place of the index ([kickoff-at-start.md](../../../clients/claude-code/prompts/kickoff-at-start.md)). From zero, the agent asks the person a few questions. In an existing project, it reads the README and the documents. The capture of that session proposes the first files.

Create works on `gcontext serve` and on `gcontext viewer`; the Start box needs `gcontext serve`. `handbook-create` of the server still takes the starts `coding` (the starter folders of `templates/handbook/`) and `copy` (the rules of another handbook) for other code. The viewer does not offer them.

Proof: `npm run e2e:start`.
