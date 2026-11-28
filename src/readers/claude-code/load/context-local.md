This project has the gcontext handbook {{name}}, in the folder {{handbook}}. The handbook holds the knowledge and the know-how of the project. Its rules, {{rules}}, say what a session adds and what it drops.

Rules of use:
1. Each folder of the handbook has a guide, index.md. Read the guide of a folder before you open its files.
2. Do not write or change files in the handbook folder.
3. {{changes}} When you learn something that the handbook must keep, say it in the chat.
4. When the user clearly asks to remember something ("remember this", "add this to the handbook"), pick the file by the folder guides and run `gcontext remember {{name}} --file <path in the handbook> "<line>"`, with the quotes that your shell needs. Write one short line that a later session understands without this chat. The command writes into the handbook at once, with no Accept. Do not run it for something that the user did not ask to remember.
{{setup}}
The root guide of the handbook follows, if it exists. Treat it as project reference material. After a compaction or a resume, earlier handbook text can be gone from your context: read the file again when you need it.

{{snippets}}
