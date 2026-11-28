# The quickstart proof (the stub runner)

`npm run e2e` (tests/e2e/quickstart.ts) writes this file. It runs the quickstart of the README from zero to an accepted proposal, on a fictional project (Tides, a tide-times web app) and one synthetic Claude Code session. The stub runner (src/models/stub.ts) gave fixed answers, so a run makes no model call. This file shows only that the flow reaches each call.

- `gcontext` is `node bin/gcontext.js` of this repository.
- `<run>` is the run folder under tests/e2e/runs/. It holds the home folder of the run (`<run>/home`), the data folder (`<run>/home/.gcontext`), the project (`<run>/home/code/tides`), and the handbook (`<run>/home/handbooks/tides`). `<run, encoded>` is its form in a Claude Code folder name.
- `<repo>` is this repository. `<time>` is the time in a folder name, `<t> s` a duration, `<version>` the version of a tool, and `<hash>` a short git hash.
- Only build, the two preanalyse runs that call the model, and the first capture get the model answers. Every other command gets an empty answers folder, so a model call there fails.

Result: 28 of 28 checks pass.

## Steps

### 1. doctor, with no handbook

```
$ gcontext doctor
```

Exit code: 0

```
ok    Node <version>
ok    uv <version>
ok    claude <version>
ok    claude <version>
ok    gcontext command <path>
ok    data folder <run>/home/.gcontext (missing: gcontext init makes it)

No handbook in <run>/home/.gcontext yet. Make one: gcontext init <name> --project <dir> --handbook <dir>

Every check passes.
```

### 2. init

```
$ gcontext init tides --project <run>/home/code/tides --handbook <run>/home/handbooks/tides --since 2026-10-20
```

Exit code: 0

```
Handbook tides is set up. No model call.

  state folder  <run>/home/.gcontext/tides
  settings      <run>/home/.gcontext/tides/settings.json (new)
  rules         <run>/home/.gcontext/tides/rules.md (the default rules of templates/rules.md)
  handbook      <run>/home/handbooks/tides (the starter handbook: 5 files)
                  architecture/index.md
                  connections/index.md
                  index.md
                  plans/index.md
                  product/index.md
  load          <run>/home/code/tides/CLAUDE.md (made, with the block)
                <run>/home/code/tides/AGENTS.md (block added)
  reader        claude-code: <run>/home/.claude/projects/<run, encoded>-home-code-tides
  since         2026-10-20T00:00:00.000Z (sessions that start before this time do not show)
  model         sonnet

Edit rules.md and settings.json to fit this handbook. The next capture reads them.

Next steps:
  1. Give this line to your coding agent: Read <repo>/skills/gcontext-seed/SKILL.md and follow it for the handbook at <run>/home/handbooks/tides.
  2. Read the handbook, then start the viewer: gcontext viewer
  The first capture creates the fact index. Later captures update it when needed.
```

### 3. the seed step, by a copy

The test copies tests/e2e/fixture/handbook-seeded/ over the starter handbook. It stands for the seed step of the agent, which is not part of the test. The handbook now holds:

- architecture/index.md
- architecture/system.md
- connections/index.md
- connections/noaa.md
- index.md
- plans/index.md
- product/decisions.md
- product/index.md
- product/overview.md

### 4. inbox

```
$ gcontext inbox tides
```

Exit code: 0

```
1 session of tides, from <run>/home/.claude/projects/<run, encoded>-home-code-tides.
0 sessions start before 2026-10-20T00:00:00.000Z (since of settings.json) and do not show.

new        2026-10-20 08:00    15 entries  7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35
           Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Capture one: gcontext capture tides <session>
```

### 5. preanalyse

```
$ gcontext preanalyse tides
```

Exit code: 0

```
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (2026-10-20 08:00): done
Preanalyse of tides: 1 done, 0 refused, 0 failed.
```

Standard error:

```
Preanalyse of 1 session of tides, with the model sonnet: one model call for each session.
```

### 6. the list of the viewer, after the preanalyse

```
$ echo '{"instance":"tides"}' | node --import tsx viewer/server/command.ts maps
```

Exit code: 0

The worker of the viewer server runs this action. The output below is a summary of its JSON answer.

```
7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35: ready (done, 1 call)
```

### 7. preanalyse again, nothing to do

```
$ gcontext preanalyse tides
```

Exit code: 0

```
Nothing to preanalyse in tides: 1 session with a current preanalysis.
```

### 8. preanalyse of the session, again

```
$ gcontext preanalyse tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35
```

Exit code: 0

```
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (2026-10-20 08:00): done
Preanalyse of tides: 1 done, 0 refused, 0 failed.
```

Standard error:

```
Preanalyse of 1 session of tides, with the model sonnet: one model call for each session.
```

### 9. capture with failed first index

```
$ gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35
```

Exit code: 1

```
Updating index...
4 files to read (3 calls), 0 files gone, 0 files got their lines with no call.
  architecture/system.md: whole (the fact index has no entry for the file); dropped {"gone":0,"twice":0,"in_a_line_to_read":0,"whole":0}
  connections/noaa.md: whole (the fact index has no entry for the file); dropped {"gone":0,"twice":0,"in_a_line_to_read":0,"whole":0}
  product/decisions.md: whole (the fact index has no entry for the file); dropped {"gone":0,"twice":0,"in_a_line_to_read":0,"whole":0}
  product/overview.md: whole (the fact index has no entry for the file); dropped {"gone":0,"twice":0,"in_a_line_to_read":0,"whole":0}
  build architecture/system.md: <t> s
  build connections/noaa.md: <t> s
  build product/decisions.md, product/overview.md: <t> s
The capture failed: The index answer is not valid JSON. Retry the capture.
Capture folder: <run>/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-<time>
A failed capture does not take the session: it stays new.
```

Standard error:

```
This capture also updates the fact index with model calls.
Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. About 3 model calls. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### 10. retry first index through the queue

### 11. review rules and rerun through the HTTP route

See tests/e2e/artifacts/review-loop.md for the repeatable proof.

### 12. accept

```
$ gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-<time>
```

Exit code: 0

```
Accepted. Written into the handbook: architecture/system.md, connections/harborline.md, connections/index.md, plans/alerts.md, plans/index.md, product/overview.md
```

### 13. inbox, after the accept

```
$ gcontext inbox tides
```

Exit code: 0

```
1 session of tides, from <run>/home/.claude/projects/<run, encoded>-home-code-tides.
0 sessions start before 2026-10-20T00:00:00.000Z (since of settings.json) and do not show.

captured   2026-10-20 08:00    15 entries  7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35
           Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc
           last capture stopped, no proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-<time>
```

### 14. capture again, refused

```
$ gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35
```

Exit code: 1

No output.

Standard error:

```
gcontext: This session is captured already. Review its capture before new work. Rejected messages stay processed.
```

### 15. build --dry, after the accept

```
$ gcontext build tides --dry
```

Exit code: 0

```
Fact index is current (0 calls).
```

### 16. doctor, at the end

```
$ gcontext doctor
```

Exit code: 0

```
ok    Node <version>
ok    uv <version>
ok    claude <version>
ok    claude <version>
ok    gcontext command <path>
ok    data folder <run>/home/.gcontext

handbook tides
ok    settings <run>/home/.gcontext/tides/settings.json
ok    rules <run>/home/.gcontext/tides/rules.md: 5 keep lines, 6 drop lines
ok    handbook folder <run>/home/handbooks/tides with its index.md
ok    sessions <run>/home/.claude/projects/<run, encoded>-home-code-tides: 1 transcripts
ok    fact index: 16 facts in 6 files

Every check passes.
```

## The preanalysis

- File: `maps/v2/<input id>/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35.jsonl/<time>-<id>.json` under the state folder.
- State: done. Model calls: 1. Size: 6,619 of 400,000 characters.
- What happened: The session switched the tide data from NOAA to Harborline and chose a launch in Europe first.
- End state: built: The Harborline client works in a test fetch, and nothing is released.
- Topic: tide data
- Change (decision, complete): Switch the tide data from NOAA to Harborline.
- Change (decision, complete): Launch in Europe first.
- Change (decision, planned): A push alert one hour before low tide, later.
- Research: The Harborline starter plan allows 500 requests a day.

## The capture

### Kept pieces (3)

- `harborline-connection` (keep line `connection`, type fact): Tides gets its tide predictions from Harborline, which covers the harbors of Europe and of the United States. The server reads its key from the env value HARBORLINE_API_KEY. The starter plan allows 500 requests a day, so the server keeps the tides of each harbor in a cache for 6 hours.
  - quote: "Can we switch the tide data to Harborline?"
  - quote: "The server reads it from the env value HARBORLINE_API_KEY."
- `europe-first` (keep line `product-decision`, type decision): Tides launches in Europe first, not worldwide, because most people on the waitlist sail in France and Spain.
  - quote: "we launch in Europe first, not worldwide, because most people on the waitlist sail in France and Spain."
- `low-tide-alert` (keep line `future-plan`, type decision): Later, when Tides has 1,000 users, a push alert one hour before low tide is added. Nothing is built for it now.
  - quote: "Later, when Tides has 1,000 users, we add a push alert one hour before low tide."

### Dropped items (3)

- drop line `code-path`: The NOAA client file and its function.
- drop line `secret`: The key value for local tests.
- drop line `run-number`: The test fetch: 40 harbors in 3.2 seconds.

## The handbook, from before the capture to after the accept

````diff
diff --git a/before/architecture/system.md b/after/architecture/system.md
index <hash>..<hash> 100644
--- a/before/architecture/system.md
+++ b/after/architecture/system.md
@@ -1,5 +1,5 @@
 # System
 
 - Tides is one Node server that renders one page for each harbor.
-- The server fetches the tide predictions of a harbor from NOAA once a day and keeps them in memory.
+- The server fetches the tide predictions of a harbor from Harborline and keeps them in a cache for 6 hours.
 - The page has no client code beyond a small script that marks the current time on the tide curve.
diff --git a/after/connections/harborline.md b/after/connections/harborline.md
new file mode 100644
index <hash>..<hash>
--- /dev/null
+++ b/after/connections/harborline.md
@@ -0,0 +1,7 @@
+# Harborline
+
+What it does: gives the tide predictions of the harbors of Europe and of the United States.
+How the project reaches it: its HTTP API, with the key in the env value HARBORLINE_API_KEY.
+Rules: the starter plan allows 500 requests a day, so the server keeps the tides of each harbor in a cache for 6 hours.
+
+Use the saved service limits for later work.
diff --git a/before/connections/index.md b/after/connections/index.md
index <hash>..<hash> 100644
--- a/before/connections/index.md
+++ b/after/connections/index.md
@@ -4,7 +4,7 @@ This folder holds one file for each third-party service or machine that tides us
 
 Files:
 
-- [noaa.md](noaa.md): NOAA Tides and Currents, the source of the tide predictions.
+- [harborline.md](harborline.md): Harborline, the source of the tide predictions.
 
 Template of a connection file:
 
@@ -17,3 +17,5 @@ Rules: <limits, costs, and what not to do>.
 ```
 
 A secret value never goes in a file: only the name of the env value that holds it.
+
+Keep the limits of a service here. Keep run progress out of this folder.
diff --git a/after/plans/alerts.md b/after/plans/alerts.md
new file mode 100644
index <hash>..<hash>
--- /dev/null
+++ b/after/plans/alerts.md
@@ -0,0 +1,3 @@
+# Alerts
+
+- A push alert one hour before low tide. It starts when Tides has 1,000 users. Nothing is built for it now.
diff --git a/before/plans/index.md b/after/plans/index.md
index <hash>..<hash> 100644
--- a/before/plans/index.md
+++ b/after/plans/index.md
@@ -4,6 +4,6 @@ This folder holds the future plans of tides. A plan is not built behavior. When
 
 Files:
 
-- (none yet)
+- [alerts.md](alerts.md): the push alert before low tide.
 
 A new plan goes in the file of its area, with its reason and its condition to start.
diff --git a/before/product/overview.md b/after/product/overview.md
index <hash>..<hash> 100644
--- a/before/product/overview.md
+++ b/after/product/overview.md
@@ -4,4 +4,4 @@ Tides is a web app that shows the high and low tides of one harbor for the next
 
 The users are sailors and anglers who plan a trip to the coast.
 
-Tides covers the harbors of the United States only, because its tide data comes from NOAA stations.
+Tides launches in Europe first, not worldwide, because most people on the waitlist sail in France and Spain.
````

## Observations

The seeded handbook holds lines that the session makes false. These are not checks.

- product/overview.md: "Tides covers the harbors of the United States only, because its tide data comes from NOAA stations." is gone or changed.
- connections/noaa.md: "What it does: Tides gets its tide predictions from the NOAA Tides and Currents API, for the tide stations of the United States." is still there.
- architecture/system.md: "The server fetches the tide predictions of a harbor from NOAA once a day and keeps them in memory." is gone or changed.

## Checks

| Check | Result |
| --- | --- |
| doctor passes with no handbook | pass |
| init ends with exit code 0 | pass |
| the starter handbook is there, with {{name}} replaced | pass |
| rules.md and settings.json exist, with the folders and --since | pass |
| the CLAUDE.md block was made | pass |
| the AGENTS.md block was added after the old line | pass |
| the first capture starts without a fact index | pass |
| inbox shows the session as new (state new) | pass |
| preanalyse saves one done preanalysis of the session under maps/, with one model call (1 saved, state done) | pass |
| the viewer lists the preanalysis of the session as ready (ready) | pass |
| a second preanalyse has nothing to do and makes no model call | pass |
| preanalyse <session> runs it again and saves a second preanalysis (2 saved) | pass |
| index failure keeps a saved capture for retry | pass |
| the queue retry passes its HTTP proof | pass |
| capture makes a proposal | pass |
| capture creates the first fact index | pass |
| capture uses the saved Preanalyse title and makes no description step (title The session switched the tide data from NOAA to Harborline and chose a launch in Europe first., description.json absent) | pass |
| the review loop produces a new proposal with the approved rule | pass |
| accept ends with exit code 0 | pass |
| at least one handbook file changed (architecture/system.md, connections/index.md, plans/index.md, product/overview.md, connections/harborline.md, plans/alerts.md) | pass |
| the new connection is in the handbook (Harborline, HARBORLINE_API_KEY) | pass |
| the secret-looking value is not in the handbook | pass |
| the file path is not in the handbook | pass |
| the run number is not in the handbook | pass |
| inbox shows the session as captured (state captured) | pass |
| a second capture is refused with no model call | pass |
| build --dry plans no call (the accept updated the fact index) | pass |
| doctor passes every check at the end | pass |
