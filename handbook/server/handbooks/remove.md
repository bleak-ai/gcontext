# Remove a handbook from a server

The Agents tab of each handbook ends with the block **Remove handbook**. Its dialog lists the connected agents with their project folders, and says that the files are deleted with no way back. Type the name: Remove turns on only when the name matches. The address is `DELETE /handbooks/<name>` ([agents/contract/handbook/remove.md](../../agents/contract/handbook/remove.md)). There is no command, and no move aside: The maintainer chose "Real delete" and "Viewer only".

Remove deletes:

- The state folder `~/.gcontext/<name>/`: settings, rules, agent files, logs, inbox, records, texts, captures, and proposals.
- The handbook folder, when it is inside `GCONTEXT_HANDBOOKS_DIR`.
- The logins of the public door of each agent of the handbook.

Remove leaves:

- A handbook folder in another place, for example the project repository of `gcontext init`. A folder that is `GCONTEXT_HANDBOOKS_DIR` itself, that is a link, or that another handbook uses stays too. The answer says `"handbook": "left"`, and the viewer line names the folder.
- Each project folder and chat app. The hooks, the plugin, and the connector stay, and each call gets 404 `No handbook <name> on this server.` Turn the agents off in their projects: the dialog lists them.

Remove refuses while a capture runs (the `lock` file of the state folder). All checks run before the first delete, and the state folder goes last, so a failed delete leaves a handbook that you can remove again.
