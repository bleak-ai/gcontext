# The texts of the Test of a client

The Test of an agent on the Agents tab has one line for each row of its card, Read and Write. The texts of a line come from the call of its row. The server first checks its own part, and gives the start time. A line says "✓ came <time>" when the server sees its call after the start. These optional fields of a call give the texts of its line:

| Field | Value |
| --- | --- |
| `test` | One sentence: what the person does so that the call comes. Without it, the line shows the via line of its row. |
| `testCommand` | A command to copy under the sentence, for example the curl line of a test send with `?test=1`. |
| `help` | What to check when the call does not come within 1 minute, with the command to run. |

The three texts take the blanks `<server>`, `<name>`, `<agent>`, `<project>` (the project folder of a Claude Code agent), and `<public>` (the public address of the server, `GCONTEXT_PUBLIC_ADDRESS`), and the page fills them. A part in backticks shows as code. A client file without these fields loads as before.
