# Install the Claude Code plugin

The plugin is in [clients/claude-code/plugin/](../../../../clients/claude-code/plugin/), with the marketplace file `.claude-plugin/marketplace.json` at the root of the repo. The Agents tab shows these steps under Add agent, Claude Code, with the server address filled.

1. In a terminal, in the project folder:

   ```text
   claude plugin install gcontext --marketplace bleak-ai/framework --scope local --config server=https://example-host.TAILNET.ts.net
   ```

   The plugin is on for this project only (`.claude/settings.local.json`). Do it again in each project folder.
2. Open Claude Code in the project. It shows one line: `gcontext: this project is not connected to a handbook. Connect it on the Agents tab of a handbook: <server>`.
3. On the Agents tab of the handbook, Add agent, Claude Code, step 2 lists the project: the folder, the machine, and when Claude Code opened it. Check the agent name (the machine and the folder name), and click **Connect to <name>**. **Ignore** takes the project off the list, and the plugin stays quiet there.
4. The agent shows, and its Test opens. Open a new Claude Code conversation in the folder.

Traps:

- Do not install it for the user. A plugin of the user scope makes every folder where Claude Code opens call the server and show on the Agents tab. "It should be per project just not globally" (the maintainer).
- Claude Code keeps the option `server` in the user settings. Every project of one machine has the same server. To change it: `claude plugin configure gcontext`.
- A Connect counts from the next start of Claude Code.
- A plugin cannot set a status line, so it has none. The Agents tab and Test show that it works.
- The plugin with another marketplace source of the same name gives "its source doesn't match its extraKnownMarketplaces entry". Use the source that is there: `claude plugin install gcontext@gcontext --scope local`.

Off: `/plugin disable gcontext@gcontext`. Remove agent on the Agents tab takes out the agent of one project; its sessions stay.
