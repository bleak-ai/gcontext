# Add your own display

1. Open Display, then **New display**.
2. Copy the instructions, and give them to an AI with your idea, or write the code yourself.
3. Give it a name, paste the code, and click **Add this display**.

The code is one React component named `Display`, in JSX, with no imports. The browser compiles it. An error shows under the button, and nothing is saved. The × on a tile removes the display.

The props, the rules, and an example are in `viewer/src/displays/guide.md`. That file is the text that the page gives to copy, so it is the one home of the contract. Change it when the data of a display changes.

The displays of a person are in the state folder, `displays/<id>.json`, one file for each. They are not in the handbook: a display is for the person, and everything in a handbook is for the agent. Each handbook has its own.

The code of a display runs with the rights of the viewer. Paste only code that you trust. A sandbox matters only when displays get shared.
