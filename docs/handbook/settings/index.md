# Settings

Each handbook has a state folder: `~/.gcontext/<name>/`, or `$GCONTEXT_DATA_DIR/<name>/`. You edit two files there. gcontext owns the other files.

| File | What it decides | Who reads it |
| --- | --- | --- |
| `rules.md` | What a session adds, what it drops, and how the proposal writes: see [rules/](../rules/index.md). | The capture |
| `settings.json` | The handbook folder, the reader, the model, the capture mode, and the start time. | Every command and the viewer |
| The `index.md` of each handbook folder | What the folder holds and where new information goes: see [guides/](../guides/index.md). | The capture and the agent |

Each run reads the files again, so a change needs no restart. The viewer shows `settings.json` in its Settings dialog: change it in your editor, then press Refresh. The other files of the state folder (captures, marks, the fact index, sessions) are the record of gcontext. Do not edit them.

In this folder:

- [settings-json.md](settings-json.md): each key, its default, and what it does: the mode, the model, the paths, `exclude`, `protect`
- [environment.md](environment.md): each environment variable: the data folder, the model runner, the Jev key
- [fixed.md](fixed.md): what has no setting: the prompts and the lines of gcontext
