# Use the handbook copy

A read-only copy of the handbook in the project folder, so that a person can look at it in the editor and see what changed, without the viewer. Turn it on with the switch **Copy in the project folder** on the card of the agent, on the Agents tab. It is off by default. It works with the plugin and with `connect`, also for an agent that only sends ("shouldn't this be an option for all the claude code clients??"). No new connect is needed: the hook asks the server each time.

The switch is on the server, because the options of a plugin hold for every project of the machine.

- The copy is `gcontext-handbook/` in the project folder: the same files as the gcontext tools show (no excluded path, no hidden file, no link out of the folder, no file over 2 MB or not UTF-8 text).
- It changes at the start of a session and after each answer, in the background. With no change on the server, nothing is written.
- `gcontext-handbook/CHANGES.md` lists the changed, new, and removed paths of the last update with a change. Git marks in the editor were dropped: an editor shows a repo inside an excluded folder as ignored.
- A change in the copy does not go back to the server. Change the handbook with the gcontext tools (Change files directly on) or through a capture. The start text tells the agent to use the gcontext tools, not the copy.
- With the plugin, the copy goes in the folder where Claude Code starts, so a session in a subfolder gets its own copy there. With `connect`, it goes in the project folder of `connect`.
- Switch off: the updates stop, and the folder stays as it is.
