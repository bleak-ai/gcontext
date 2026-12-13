# Folder visuals

Branches can show a small drawn picture for each folder of the first three levels, so that a person sees what a folder holds before the text. Why, and what he rejected: [design/choices/rejected.md](../design/choices/rejected.md).

Click a folder: the side panel shows its picture, a short caption, and its subfolders. **Generate visual representation** reads the titles, headings, and first lines of the files of the folder and its subfolders, and asks Jev one question. Jev picks one part from a fixed list of drawn parts. No model draws or writes anything.

| Folder | Its part | Caption |
| --- | --- | --- |
| Top folder | A base, for example a ticket or a connector | The topic of the base |
| Subfolder | The base of its parent with an addition on its face | Prefix of the newest addition, then the topic of the base |
| Sub-subfolder | A second addition, as a corner badge | The same |
| Deeper | The plain folder sign | None |

- A subfolder needs the picture of its parent first. Generate makes only the selected folder, because the person did not ask for the others.
- **Generate all** (in the settings row) makes each missing picture of the first three levels, top folders first. It asks first: "Read the folder contents and make N missing visuals?". Stop ends it after the call in progress.
- In the tree, a folder shows only its own part. The full picture is in the side panel. The full picture at tree size was "not visible enough".
- A weak pick gives the fallback: a box for a base below 0.4, no addition below 0.3. These limits and the caption rule are first values. The maintainer left them: "we'll make this more precise later". Do not reopen them unless he asks.

Generate needs the Jev key in the environment of the viewer server (`JEV_API_KEY` or `TYPESAFE_API_KEY`). Without it, the panel shows an error. Opening the handbook makes no call. **Generate again** uses the contents as they are now. The pictures are in the state folder, `folder-visuals.json`, not in the handbook.

Generate is a manual action on a folder. He does not want it in the capture or the fact index: "fast and cheap is prio".
