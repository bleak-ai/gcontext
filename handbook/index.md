# gcontext handbook

This handbook keeps what a person or a coding agent needs to understand, use, and develop gcontext. gcontext gives an agent a handbook: a folder of Markdown files with the knowledge and the know-how of its work, which grows from the sessions of the agent.

- [product/](product/index.md): what gcontext is, who it is for, its words, its principles, and its limits.
- [handbook/](handbook/index.md): what a handbook is made of, and how a person sets one up.
- [capture/](capture/index.md): how a session becomes a change of the handbook, and the ways to capture.
- [agents/](agents/index.md): how an agent connects, reads the handbook, and sends text.
- [server/](server/index.md): how to run gcontext on a server.
- [viewer/](viewer/index.md): the pages of the web app, and how they must look and read.
- [development/](development/index.md): how to work on this repo: rules, checks, and where the code is.
- [legacy/](legacy/index.md): server and older flow pages kept for contributors.

## When you do this, read that

| When you | Read |
| --- | --- |
| are new to gcontext | [product/overview/](product/overview/index.md) |
| write a text that a user sees | [product/words/now/](product/words/now/index.md) |
| change the README or a user page | [../manual/](../manual/how-it-works.md) is what a user reads, and `npm run e2e:public` checks it. What a change reaches: [reach/load.md](development/text-changes/reach/load.md) |
| install it or start a handbook | [handbook/start/](handbook/start/index.md) explains how to set up a local or server handbook. |
| start any work in this repo | [../AGENTS.md](../AGENTS.md), [development/work/](development/work/index.md) |
| do not know if a command makes a model call | [development/checks/model-calls.md](development/checks/model-calls.md) |
| design a feature, or undo a choice | [product/principles/](product/principles/index.md), then the folder of the part |
| ask which ways to capture exist, or which one runs | [capture/modes/table.md](capture/modes/table.md), [choice.md](capture/modes/choice.md). Why: [reasons.md](capture/modes/reasons.md) |
| explain or change how a session is captured | [capture/flow/stages.md](capture/flow/stages.md), then the mode: [two-calls/](capture/modes/two-calls/index.md), [shortlist/steps.md](capture/modes/shortlist/steps.md), [steps/table.md](capture/modes/steps/table.md) |
| have a capture or a proposal that failed | [capture/review/failures.md](capture/review/failures.md) |
| have a Write that was refused, or the anchor fault | [capture/modes/steps/write-checks.md](capture/modes/steps/write-checks.md), [anchor-fault.md](capture/modes/steps/anchor-fault.md) |
| have a fact that the capture lost | [capture/modes/shortlist/gaps.md](capture/modes/shortlist/gaps.md), [capture/modes/two-calls/limits.md](capture/modes/two-calls/limits.md), [capture/flow/influences.md](capture/flow/influences.md) |
| ask about tokens and cost | [capture/models/cost.md](capture/models/cost.md) |
| turn on automatic capture, or it does not run | [capture/sessions/automatic.md](capture/sessions/automatic.md) |
| accept, reject, or undo a change | [capture/review/accept.md](capture/review/accept.md). Undo of a direct change: [agents/door/direct-changes/undo.md](agents/door/direct-changes/undo.md) |
| change a prompt, a template, or a rule of gcontext | [development/text-changes/question.md](development/text-changes/question.md), [development/text-changes/reach/](development/text-changes/reach/index.md) |
| change the rules of a handbook | [handbook/rules/format.md](handbook/rules/format.md), [handbook/rules/change.md](handbook/rules/change.md) |
| change the mode, the model, or a path of a handbook | [handbook/settings/settings-json.md](handbook/settings/settings-json.md) |
| change where information goes in a handbook, or judge one | [handbook/guides/form.md](handbook/guides/form.md), [handbook/guides/good-handbook.md](handbook/guides/good-handbook.md) |
| have a question on the fact index, its time, or its calls | [handbook/fact-index/first-build.md](handbook/fact-index/first-build.md), [updates.md](handbook/fact-index/updates.md) |
| connect Claude Code | [agents/claude-code/plugin/install.md](agents/claude-code/plugin/install.md). A handbook on the same machine: [agents/claude-code/local/](agents/claude-code/local/index.md) |
| change the hooks or the plugin, or sessions do not arrive | [agents/claude-code/hooks.md](agents/claude-code/hooks.md), [plugin/change.md](agents/claude-code/plugin/change.md), [troubles.md](agents/claude-code/troubles.md) |
| connect another agent, or a chat app | [agents/clients/choose.md](agents/clients/choose.md), [agents/chat/](agents/chat/index.md) |
| use or add a switch of an agent | [agents/agents-tab/switches.md](agents/agents-tab/switches.md) |
| call the server by hand | [agents/contract/](agents/contract/index.md), [addresses.md](agents/contract/addresses.md) |
| write or change a client | [agents/write-a-client/](agents/write-a-client/index.md) |
| change a page or a control of the viewer | [viewer/design/before.md](viewer/design/before.md), [viewer/design/always/](viewer/design/always/index.md), then [viewer/design/placement.md](viewer/design/placement.md) |
| prove a change | [development/checks/proofs/](development/checks/proofs/index.md), [failing.md](development/checks/failing.md) |
| look for the code of a part | [development/code/](development/code/index.md) |
| measure a capture | [development/measure/real-capture.md](development/measure/real-capture.md) |
| set up a server | [server/setup/install/steps.md](server/setup/install/steps.md) |
| change an env value on the server | [server/setup/environment.md](server/setup/environment.md) |
| make, move, or remove a handbook on a server | [server/handbooks/](server/handbooks/index.md), [remove.md](server/handbooks/remove.md) |
| reach a handbook from the internet | [server/public/](server/public/index.md) |
| ask why something is like this | the file of the part: it holds the reason |

## Where new information goes

- What is true now goes to the file of its subject, with its reason. [rules.md](rules.md) says what each folder keeps and drops.
- What is not built, or not finished, does not go here. Plans live outside this repo.
- A file that gets three sections for different tasks becomes a folder. A fact of one sentence goes into a file that exists.
- Each fact has one home. Search before you add. The change that makes a line untrue also changes that line.
- A new file needs one line in the `index.md` of its folder. A new folder gets its own `index.md` and one line in the `index.md` above it. A common task gets a row in the table of this page.

The code is the source for exact implementation details.
