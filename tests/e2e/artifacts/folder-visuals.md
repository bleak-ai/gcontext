# Folder visuals proof

Repeat:

```text
npm run e2e:visuals
```

A fixture handbook with nested folders in a temporary data folder, the workspace route of the viewer, the Jev stub with fixed probabilities, and the drawing code of the viewer loaded through its Vite config. No browser, no model call, no Jev call.

## Latest run: 46 of 46 checks pass

### Read: opening the handbook makes no call

- PASS: folder-visuals answers no visual at first. Saw: {"visuals":{}}
- PASS: The read makes no Jev call. Saw: 0 requests

### Order: a subfolder waits for its parent

- PASS: A subfolder of a top folder with no visual is refused with the parent name. Saw: 400: Generate the visual of connections first. A subfolder builds on the visual of its parent.
- PASS: A sub-subfolder names the highest folder with no visual. Saw: 400: Generate the visual of connections first. A subfolder builds on the visual of its parent.
- PASS: No call for a refused generate. Saw: 0 requests

### A top folder: the base

- PASS: Generate on a top folder saves its base. Saw: {"slot":"base","part":"connector"}
- PASS: The saved visual has the top 3, the time, the usage, the text hash, and the catalogue version. Saw: [{"id":"connector","p":0.9},{"id":"ticket","p":0.008},{"id":"terminal","p":0.008}] 5766568d0be9db14 v1
- PASS: Only the folder of the request gets a visual: no child. Saw: connections
- PASS: The visual is saved in <state folder>/folder-visuals.json, and the handbook folder does not change. Saw: folder-visuals.json, rules.md, settings.json
- PASS: One call with one question: base. Saw: 1 calls
- PASS: The base question sends the 13 drawn bases, not box, each with its catalogue description. Saw: 13 options: ticket, connector, terminal, database, server, calendar, building, envelope, chat-bubble, toolbox, coins, shield, cloud
- PASS: The question text comes from visual-base.md. Saw: Which picture best stands for all the contents of this folder, not for one file?
- PASS: The state is the folder text, within the budget. Saw: 571 characters

### A subfolder: the first addition

- PASS: A stub rule with an option that the question does not have throws, and nothing is saved. Saw: 400: Jev stub: the probabilities of the rule for addition do not fit its options.
- PASS: Generate on a subfolder saves its first addition. Saw: {"slot":"a1","part":"plug","options":[{"id":"plug","p":0.6},{"id":"check","p":0.2},{"id":"none","p":0.011}]}
- PASS: The addition question sends none and the 20 drawn additions, each with its description. Saw: 21 options
- PASS: The question text comes from visual-addition.md. Saw: Which action or theme is common to most of the contents?

### Selection rules

- PASS: A sub-subfolder whose top pick is the addition of its parent takes the next one at 0.2 or more. Saw: secure: plug is on the parent, so the next one: secure at 0.25.
- PASS: With no next one at 0.2, the sub-subfolder gets none. Saw: none: plug is on the parent, and no next one reaches 0.2.
- PASS: Generate again writes over the saved visual of that folder only. Saw: time 2026-11-17T19:28:05.192Z
- PASS: A base below 0.4 gives box. Saw: box: toolbox at 0.35 is below 0.4, so the base is box.
- PASS: An addition below 0.3 gives none. Saw: none: plan at 0.25 is below 0.3, so no addition.

### Refusals with no call

- PASS: A folder deeper than level 3 is refused. Saw: 400: A folder deeper than level 3 takes the visual of its parent. It has no visual of its own.
- PASS: An empty folder is refused. Saw: 400: This folder is empty, so there is nothing to make a visual from.
- PASS: A folder with no file that gives text is refused. Saw: 400: No file of this folder has text to read, so there is nothing to make a visual from.
- PASS: A path out of the handbook, a dot folder, a file, an unknown folder, or no path is refused. Saw: This is not a folder of the handbook. | This is not a folder of the handbook. | This is not a folder of the handbook. | This is not a folder of the handbook. | This is not a folder of the handbook. | This is not a folder of the handbook. | Select a folder.
- PASS: A folder that settings.json excludes is refused. Saw: 400: settings.json excludes this folder, so gcontext does not read it.
- PASS: None of these refusals made a call. Saw: 0 new requests

### No key, no silent fallback

- PASS: With no Jev key, Generate gives a plain error that names the key. Saw: 400: The Jev key is missing. Set JEV_API_KEY (or TYPESAFE_API_KEY) in the environment of the viewer server, then try again.
- PASS: With the stub model runner and no Jev provider, Generate refuses the network. Saw: 400: Jev makes no call here: stub model runner is set, and GCONTEXT_JEV_PROVIDER is not.
- PASS: A failed generate keeps the last saved visual. Saw: connector

### A broken file of the visuals

- PASS: The read answers the error, and a generate does not write over the file. Saw: The file of the folder visuals does not read: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-visuals-rOPhcx/data/alpha/folder-visuals.json. Fix it or move it away, then try again.
- PASS: The read gives every saved visual of the handbook. Saw: connections, connections/cloudflare, connections/cloudflare/dns, playbooks, playbooks/release
- PASS: folder-visuals runs in the server process. Saw: ["process"]
- PASS: folder-visual-generate runs in the server process. Saw: ["process"]

### The folder text

- PASS: The text of a large folder stays within 8,000 characters. Saw: 7987 characters from 362 files
- PASS: index.md comes first, and each subfolder gets its turn (breadth first). Saw: Folder: large / Subfolders: area-0, area-1, area-10, area-11, area-2, area-3, area-4, area-5, area-6, area-7, area-8, area-9 / Files: 362 Markdown / - index.md: Large guide / - area-0/topic-0.md: Topic 0.0 / - area-1/topic-0.md: Topic 1.0
- PASS: A .py docstring and a manifest.json description are read. Saw: Folder: cloudflare / Subfolders: dns / Files: 3 Markdown, other: 1 .json, 1 .py / - guide.md: Cloudflare / - dns/deep/note.md: Deep note / - manifest.json: Cloudflare connection files / - dns/records.md: DNS records / - verify.py: Check that the Cloudflare token works. /   guide.md sections: Access /   guide.md: The DNS and the tunnel. /   dns/deep/note.md: A fourth level. /   dns/records.md: The records of the domain. / 
- PASS: An excluded subfolder is not walked. Saw: Folder: connections / Subfolders: cloudflare / Files: 4 Markdown, other: 1 .json, 1 .py

### The Jev client: option descriptions

- PASS: A described option sends its text as criteria, and a plain option sends null. Saw: {"a":"the first","b":null}
- PASS: A description of no option is refused before the network. Saw: The option descriptions of q must be nonempty texts of at most 1000 characters for options of the question

### The viewer: drawings, captions, Branches

- PASS: Every part of the catalogue has its drawing. Saw: 13 bases, 20 additions
- PASS: The large visual composes the base, the face disc, and the corner badge. Saw: 1160 characters
- PASS: The own part: a base, a light tile for a subfolder, a dark tile for a sub-subfolder, at the size asked. Saw: 526, 438, 438 characters
- PASS: The caption: the prefix of the newest addition and the base topic, with the skip lists. Saw: Setting up service connections | Security | Tracking finances
- PASS: Branches renders with the Visuals setting on by default, and the folders keep their buttons. Saw: 87145 characters

Temporary run: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-visuals-rOPhcx
