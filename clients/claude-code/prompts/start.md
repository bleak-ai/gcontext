Set up the gcontext handbook {{name}} for the project in this folder. The gcontext server is {{server}}. The handbook exists and is empty. It has no rules yet.

gcontext gives an AI agent a handbook: a folder of Markdown files with the knowledge and the know-how of a project. After each session, gcontext proposes what the session adds to the handbook. The person accepts or rejects each change. An agent with the switch Change files directly on can also change the handbook files directly, and each change has an Undo in the viewer (Handbook, Changes). The rules of the handbook say what it keeps and what it drops.

Do these steps in order. Ask one question at a time. Do not ask what the person already said.

1. Look at this folder. If it has code or documents, it is an existing project. If it is empty or does not exist, it is a project from zero. Ask the person only if you are not sure.
2. Ask the person what the handbook is for: what the agent does in this project, and what a later session must find in the handbook.
3. Draft the rules from the answer, in this form:

   ```markdown
   # Rules of the handbook {{name}}

   Agents: <who uses it>.
   Purpose: <what a later session must find here>.

   ## Keep

   - <id>: <one sentence: one kind of information to keep>.

   ## Drop

   - <id>: <one sentence: one kind of information to drop>.

   ## Writing

   - <one rule for how the handbook files are written>.
   ```

   Write the rules from the need of the person, not from your own idea of a good handbook. An ID is short words with `-`. Do not use these IDs: {{reserved}}.
4. Show the whole plan in one message: the rules, the folder, and each step of 5. Say what each step changes on this machine and on the server. Wait for a yes. Change the plan until the person says yes.
5. Do the steps:
   - If the folder does not exist: make it, and run `git init` in it.
   - Save the rules: {{save}}

     To change the rules later, read them first: {{read}}, then save the whole text with the version you read.
   - In this folder, install the gcontext plugin for this project only: `{{install}}`. If it fails because the marketplace `gcontext` is already known from another source, run `claude plugin install gcontext@gcontext --scope local` instead.
   - Connect this folder to the handbook: {{connect}}

   If a call gets no answer, the server can be restarting. Wait 20 seconds and try one more time. Then stop and tell the person what failed.
6. Tell the person: close Claude Code, and open it again in this folder. The new session is the kickoff: it gives the first content of the handbook. In the kickoff, the person chooses how the content goes in: the agent writes the first files directly (the switch Change files directly of the agent must be on, in the Agents tab of the viewer), or gcontext proposes them from the session.

Do not write files of the handbook in this session. The kickoff session gives the first content.
