# Start a handbook from the viewer

A person gives the name, and an agent does the rest from one prompt. The maintainer wanted the button and the checks on the server: "the start should be there still", and "the name on the page, the purpose should be already on the agent flow".

1. **Start a handbook.** Click **+ Start a handbook**, type the name, and click Create. The handbook is empty and has no rules. The viewer opens its Agents tab.
2. **Copy the prompt.** The **Start** box at the top of the Agents tab has the prompt of the agent.
3. **Paste it into Claude Code**, in an existing project or in a new folder.
4. **The agent sets it up.** It asks what the handbook is for, drafts the rules, and shows the whole plan once. After your yes, it saves the rules, installs the gcontext plugin for this project only, and connects the folder.
5. **The kickoff session.** Close Claude Code and open it again in the folder. In an existing project, the agent reads the README, the documents, and the top folders. In a project from zero, it asks up to five questions. It says each finding in the chat, then asks how the findings go into the handbook.
6. **The first content**, in one of two ways:
   - **The agent writes the files now.** Turn on **Change files directly** of the agent on the Agents tab. The agent shows the files and writes them after your yes. Each change has an Undo in Handbook, Changes.
   - **Through a capture.** gcontext reads the kickoff session and proposes the first files. Review them in Sessions.

The Start box asks the server every 2 seconds:

| Check | Done when |
| --- | --- |
| Rules saved | The handbook has its rules (`PUT /rules/<name>`). |
| Project connected | The handbook has a Claude Code agent. |
| Kickoff session arrived | The agent sent its first session. |
| First content in the handbook | A proposal was accepted, or an agent changed the files directly. A save of the rules is not content. |

A waiting folder can appear on the Agents tab before it belongs to a handbook. Choose the folder and connect it to this handbook. Only then does Project connected show done.

Once the rules are saved and the project is connected, Start tells the owner to reopen Claude Code in that folder. The instruction disappears when the first session arrives.
When only the first content check is open, Start points back to the kickoff chat to request a file. If one proposal awaits review, Start links to it. If several await review, Start links to Sessions.

The box goes when every check is done. Until the first content, Claude Code gets the kickoff text at each session start in place of the index. Before the rules, a capture is refused with "No rules yet." and makes no model call.

The prompt names the marketplace `bleak-ai/framework`, and says what to run when the marketplace `gcontext` is known from another source. The plugin is in a private repo: only people with access can install it. Other ways to connect are on the Agents tab, **Add agent**: see [agents/clients/](../../agents/clients/index.md).
