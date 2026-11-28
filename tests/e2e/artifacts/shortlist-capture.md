# The shortlist capture proof

Run: 2026-11-25T22:43:58.486Z. 36 of 36 checks pass. The model runner and Jev provider were stubs. No network call ran.

## Checks

- pass: an automated session stops with no Jev or Claude call
- pass: a session with cli and sdk-cli lines is not stopped as automated
- pass: an unrelated session stops at Jev pass 1 (Jev kept nothing), with 1 Jev call and no Claude call
- pass: an unrelated session of agent text only stops under the threshold before Jev
- pass: a handbook with no facts passes a good session to Jev
- pass: a new handbook places a good session in a new folder of Folders, and Accept writes it
- pass: a handbook with no facts stops an unrelated session at Jev pass 1 (Jev kept nothing), with 1 Jev call and no Claude call
- pass: Place describes a folder that exists by its keep line of Folders first
- pass: command texts and interrupt lines are not candidates of the shortlist
- pass: pass 1 gets the task of pass 2, not a command text
- pass: with no handbook read, a folder with facts is not beaten by an empty folder only because of the scale
- pass: an agent passage before "ok, wait, why ...?" gets confirm 0, before "yes, proceed" gets 1
- pass: a user decision with no confirm word after it is a candidate with confirm 1
- pass: a bare "go" or "ok" user message is a passage but not a candidate
- pass: a Compare correction outside the chosen folder is proposed, and Accept writes it
- pass: a session with passages for two folders writes into both folders, one run for each folder
- pass: question A asks keep or drop for every candidate, against the general rules and every folder rule together
- pass: question B asks the folder (each folder of Folders, or none) only for the passages that question A kept
- pass: pass 2 runs once for each folder with kept passages, and the folder with nothing kept gets no call
- pass: a user answer carries the agent message before it, in questions A and B and in the passage for Compare and Write
- pass: question B also gives each later-evidence item its folder, and the item joins only that folder run
- pass: a session where question A keeps nothing stops with no question B, 1 Jev call, and no Claude call
- pass: a passage whose question B answer is none, or a top folder under 0.5, is dropped before pass 2
- pass: a handbook with no Folders keeps the one-folder pass 1 and writes in its folder
- pass: a capture whose proposal failed does not take the session: a second capture runs and makes a proposal
- pass: a rule ID at the start of a written line is removed, and the Write prompt forbids rule IDs
- pass: a Write update may change one heading line into one heading line, and nothing more
- pass: pass 1 can keep nothing and stop before Claude
- pass: a good session makes a proposal in the chosen folder
- pass: the shortlist folder keeps the required records
- pass: the repeat rule keeps the last item when no repeat adds a fact
- pass: a later agent result becomes a from-evidence item
- pass: folder rules parse
- pass: a bad line in Folders is refused with a clear message
- pass: a two-call capture ignores Folders
- pass: no Jev key falls back to two calls with a note

## Commands

### automated: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: no-change (automated run)
No change.

Capture folder: <run>/automated/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-23

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
```

### mixed-entrypoint: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/mixed-entrypoint/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-24/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 8357 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/mixed-entrypoint/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-24
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-24
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-24
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-24

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### unrelated-pass-one: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Write a short poem about a purple banana.

Proposal: no-change (Jev kept nothing)
No change.

Capture folder: <run>/unrelated-pass-one/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-25

Capture of Write a short poem about a purple banana. (2 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
```

### threshold-agent-only: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
The purple banana poem has three lines.

Proposal: no-change (nothing scored over the threshold)
No change.

Capture folder: <run>/threshold-agent-only/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-27

Capture of 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (1 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
```

### no-facts: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 0 calls, 0 tokens
Jev: 5 calls, 5792 tokens
0 characters added
Summary: p5: Pending: Place found no destination file or folder.
Pending p5: Place found no destination file or folder.
  Good. We stop using NOAA: Harborline also covers the US harbors, so one source is enough. And we launch in Europe first, not worldwide, because most people on the waitlist sail in France and Spain.
No change.

Capture folder: <run>/no-facts/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-28
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-28
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-28
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-28

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### no-facts-unrelated: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Write a short poem about a purple banana.

Proposal: no-change (Jev kept nothing)
No change.

Capture folder: <run>/no-facts-unrelated/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-29

Capture of Write a short poem about a purple banana. (2 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
```

### no-facts-new-folder: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 6 calls, 6662 tokens
104 characters added
Files: product/decisions.md

diff --git a/after/product/decisions.md b/after/product/decisions.md
new file mode 100644
index 0000000..088dde5
--- /dev/null
+++ b/after/product/decisions.md
@@ -0,0 +1,3 @@
+# Product decisions
+
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/no-facts-new-folder/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-30
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-30
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-30
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-30

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### no-facts-new-folder: gcontext accept tides /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-shortlist-capture-UGcwsb/no-facts-new-folder/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-30 (exit 0)

```
Accepted. Written into the handbook: product/decisions.md
```

### existing-folder-place: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.4 s, 0 tokens.
Build folder: <run>/existing-folder-place/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-31/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 6 calls, 9929 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/existing-folder-place/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-31
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-31
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-31
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-31

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### command-texts: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 1)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/command-texts/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-33/addition/index
The capture failed: Write of group 1 was rejected: Coverage does not match selected passages.
Capture folder: <run>/command-texts/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-33
A failed capture does not take the session: it stays new.

Capture of [Request interrupted by user] (18 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### facts-versus-empty: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/facts-versus-empty/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-35/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 8543 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/facts-versus-empty/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-35
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-35
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-35
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-35

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### confirm-signal: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/confirm-signal/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-36/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 10305 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/confirm-signal/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-36
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-36
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-36
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-36

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (26 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### outside-correction: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/outside-correction/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-38/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 8560 tokens
6 characters added
Files: product/overview.md

diff --git a/before/product/overview.md b/after/product/overview.md
index 5fc72fa..26ee76a 100644
--- a/before/product/overview.md
+++ b/after/product/overview.md
@@ -4,4 +4,4 @@ Tides is a web app that shows the high and low tides of one harbor for the next
 
 The users are sailors and anglers who plan a trip to the coast.
 
-Tides covers the harbors of the United States only, because its tide data comes from NOAA stations.
+Tides covers the harbors of Europe and of the United States, because its tide data comes from Harborline.


Capture folder: <run>/outside-correction/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-38
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-38
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-38
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-38

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### outside-correction: gcontext accept tides /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-shortlist-capture-UGcwsb/outside-correction/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-38 (exit 0)

```
Accepted. Written into the handbook: product/overview.md
```

### two-folders: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/two-folders/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-40/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 2 calls, 0 tokens
Jev: 7 calls, 13797 tokens
164 characters added
Files: architecture/system.md, product/decisions.md

diff --git a/before/architecture/system.md b/after/architecture/system.md
index 544b001..67a6dd4 100644
--- a/before/architecture/system.md
+++ b/after/architecture/system.md
@@ -3,3 +3,4 @@
 - Tides is one Node server that renders one page for each harbor.
 - The server fetches the tide predictions of a harbor from NOAA once a day and keeps them in memory.
 - The page has no client code beyond a small script that marks the current time on the tide curve.
+- The server keeps the Harborline answer of each harbor in memory for six hours.
diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/two-folders/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-40
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-40
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-40
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-40

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (16 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### two-folders-nothing: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: no-change (Jev kept nothing)
No change.

Capture folder: <run>/two-folders-nothing/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-42

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (16 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
```

### two-folders-unclear: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: no-change (Jev kept nothing)
No change.

Capture folder: <run>/two-folders-unclear/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-43

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (16 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
```

### no-folders: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 3 calls, 7045 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/no-folders/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-44
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-44
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-44
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-44

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### failed-proposal: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 1)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/failed-proposal/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-46/addition/index
The capture failed: Write of group 1 was rejected: New file is outside the allowed directory.
Capture folder: <run>/failed-proposal/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-46
A failed capture does not take the session: it stays new.

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### failed-proposal: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 8357 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/failed-proposal/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-47
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-47
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-47
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-47

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### rule-ids: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/rule-ids/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-48/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 8357 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/rule-ids/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-48
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-48
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-48
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-48

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### heading-update: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/heading-update/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-50/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 8357 tokens
92 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..11e15d5 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -1,4 +1,5 @@
-# Product decisions
+# Product decisions of Tides
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/heading-update/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-50
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-50
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-50
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-50

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### heading-update-bad: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 1)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/heading-update-bad/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-51/addition/index
The capture failed: Write of group 1 was rejected: A heading update must give one heading line.
Capture folder: <run>/heading-update-bad/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-51
A failed capture does not take the session: it stays new.

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### pass-one-empty: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: no-change (Jev kept nothing)
No change.

Capture folder: <run>/pass-one-empty/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-53

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
```

### good: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Updating index by code (0 calls): 0 files to read, 0 files gone.
Fact index by code: 11 facts in 4 files, 0 files read, 0 gone, 0 new facts, 0 embedded. 0 calls, 0.3 s, 0 tokens.
Build folder: <run>/good/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-55/addition/index
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.0 s
Claude: 1 call, 120 tokens
Jev: 5 calls, 8357 tokens
83 characters added
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..0a06f71 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides uses Harborline for US and European harbors, and launches in Europe first.


Capture folder: <run>/good/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-55
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-55
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-55
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-55

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for the shortlist, Compare, and Place, and about 1 Claude call for each folder that changes. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### two-calls: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
1 calls, 0.3 s, 0 tokens, 369 characters added
Summary: harborline-connection: A new connection file, and NOAA goes.
europe-first: The coverage line of the overview.
low-tide-alert: A new plan file.
Files: architecture/system.md, connections/harborline.md, connections/index.md, connections/noaa.md, plans/alerts.md, plans/index.md, product/overview.md

diff --git a/before/architecture/system.md b/after/architecture/system.md
index 544b001..89f70c7 100644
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
index 0000000..4823dd6
--- /dev/null
+++ b/after/connections/harborline.md
@@ -0,0 +1,5 @@
+# Harborline
+
+What it does: gives the tide predictions of the harbors of Europe and of the United States.
+How the project reaches it: its HTTP API, with the key in the env value HARBORLINE_API_KEY.
+Rules: the starter plan allows 500 requests a day, so the server keeps the tides of each harbor in a cache for 6 hours.
diff --git a/before/connections/index.md b/after/connections/index.md
index 2d19fc0..60ad249 100644
--- a/before/connections/index.md
+++ b/after/connections/index.md
@@ -4,7 +4,7 @@ This folder holds one file for each third-party service or machine that tides us
 
 Files:
 
-- [noaa.md](noaa.md): NOAA Tides and Currents, the source of the tide predictions.
+- [harborline.md](harborline.md): Harborline, the source of the tide predictions.
 
 Template of a connection file:
 
diff --git a/before/connections/noaa.md b/after/connections/noaa.md
index 5e30714..697e2a4 100644
--- a/before/connections/noaa.md
+++ b/after/connections/noaa.md
@@ -1,5 +1,4 @@
 # NOAA Tides and Currents
 
-What it does: Tides gets its tide predictions from the NOAA Tides and Currents API, for the tide stations of the United States.
 How the project reaches it: the public HTTP API of NOAA, with no key and no account.
 Rules: one request for each harbor each day is enough, because the predictions do not change during the day.
diff --git a/after/plans/alerts.md b/after/plans/alerts.md
new file mode 100644
index 0000000..8ddba35
--- /dev/null
+++ b/after/plans/alerts.md
@@ -0,0 +1,3 @@
+# Alerts
+
+- A push alert one hour before low tide. It starts when Tides has 1,000 users. Nothing is built for it now.
diff --git a/before/plans/index.md b/after/plans/index.md
index 525266b..da95977 100644
--- a/before/plans/index.md
+++ b/after/plans/index.md
@@ -4,6 +4,6 @@ This folder holds the future plans of tides. A plan is not built behavior. When
 
 Files:
 
-- (none yet)
+- [alerts.md](alerts.md): the push alert before low tide.
 
 A new plan goes in the file of its area, with its reason and its condition to start.
diff --git a/before/product/overview.md b/after/product/overview.md
index 5fc72fa..b3c93e0 100644
--- a/before/product/overview.md
+++ b/after/product/overview.md
@@ -4,4 +4,4 @@ Tides is a web app that shows the high and low tides of one harbor for the next
 
 The users are sailors and anglers who plan a trip to the coast.
 
-Tides covers the harbors of the United States only, because its tide data comes from NOAA stations.
+Tides launches in Europe first, not worldwide, because most people on the waitlist sail in France and Spain.


Capture folder: <run>/two-calls/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-56
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-56
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-56
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-56

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. About 2 model calls. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### no-key: gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

The Jev key is missing (JEV_API_KEY or TYPESAFE_API_KEY), so this capture used the two-call capture.

Proposal: proposed
1 calls, 0.3 s, 0 tokens, 369 characters added
Summary: harborline-connection: A new connection file, and NOAA goes.
europe-first: The coverage line of the overview.
low-tide-alert: A new plan file.
Files: architecture/system.md, connections/harborline.md, connections/index.md, connections/noaa.md, plans/alerts.md, plans/index.md, product/overview.md

diff --git a/before/architecture/system.md b/after/architecture/system.md
index 544b001..89f70c7 100644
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
index 0000000..4823dd6
--- /dev/null
+++ b/after/connections/harborline.md
@@ -0,0 +1,5 @@
+# Harborline
+
+What it does: gives the tide predictions of the harbors of Europe and of the United States.
+How the project reaches it: its HTTP API, with the key in the env value HARBORLINE_API_KEY.
+Rules: the starter plan allows 500 requests a day, so the server keeps the tides of each harbor in a cache for 6 hours.
diff --git a/before/connections/index.md b/after/connections/index.md
index 2d19fc0..60ad249 100644
--- a/before/connections/index.md
+++ b/after/connections/index.md
@@ -4,7 +4,7 @@ This folder holds one file for each third-party service or machine that tides us
 
 Files:
 
-- [noaa.md](noaa.md): NOAA Tides and Currents, the source of the tide predictions.
+- [harborline.md](harborline.md): Harborline, the source of the tide predictions.
 
 Template of a connection file:
 
diff --git a/before/connections/noaa.md b/after/connections/noaa.md
index 5e30714..697e2a4 100644
--- a/before/connections/noaa.md
+++ b/after/connections/noaa.md
@@ -1,5 +1,4 @@
 # NOAA Tides and Currents
 
-What it does: Tides gets its tide predictions from the NOAA Tides and Currents API, for the tide stations of the United States.
 How the project reaches it: the public HTTP API of NOAA, with no key and no account.
 Rules: one request for each harbor each day is enough, because the predictions do not change during the day.
diff --git a/after/plans/alerts.md b/after/plans/alerts.md
new file mode 100644
index 0000000..8ddba35
--- /dev/null
+++ b/after/plans/alerts.md
@@ -0,0 +1,3 @@
+# Alerts
+
+- A push alert one hour before low tide. It starts when Tides has 1,000 users. Nothing is built for it now.
diff --git a/before/plans/index.md b/after/plans/index.md
index 525266b..da95977 100644
--- a/before/plans/index.md
+++ b/after/plans/index.md
@@ -4,6 +4,6 @@ This folder holds the future plans of tides. A plan is not built behavior. When
 
 Files:
 
-- (none yet)
+- [alerts.md](alerts.md): the push alert before low tide.
 
 A new plan goes in the file of its area, with its reason and its condition to start.
diff --git a/before/product/overview.md b/after/product/overview.md
index 5fc72fa..b3c93e0 100644
--- a/before/product/overview.md
+++ b/after/product/overview.md
@@ -4,4 +4,4 @@ Tides is a web app that shows the high and low tides of one harbor for the next
 
 The users are sailors and anglers who plan a trip to the coast.
 
-Tides covers the harbors of the United States only, because its tide data comes from NOAA stations.
+Tides launches in Europe first, not worldwide, because most people on the waitlist sail in France and Spain.


Capture folder: <run>/no-key/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-58
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-58
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-58
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-58

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. About 2 model calls. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

