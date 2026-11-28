# How gcontext is built

| Rule | Why |
| --- | --- |
| The core knows no client and no agent by name | "I don't want to make a so specific solution for claude code into whole gcontext. It should be on the client." A client is one folder with its card, its routes, and its prompts |
| The reader translates, gcontext decides | "gcontext just cares about the session as they come to them, not how they are transformed" |
| General first, then fit the code | For a new phase, design from the vision and from his words. Present code is one option, not the base. Old code framed each answer before |
| No backward compatibility for a format that we own | "Let's make the move now, without button. no backwards compatibility". gcontext refuses the old form with a message that names the fix |
| The simplest thing that runs | Name a remaining risk one time, in one line. Build nothing for it unless he asks: "this is adding a lot of complexity to the thing" |
