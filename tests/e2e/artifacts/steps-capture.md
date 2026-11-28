# The steps capture proof

Run: 2026-11-25T22:43:14.826Z. 25 of 25 checks pass. No model call and no Jev network call: the model runner and the Jev provider are stubs.

## Checks

- pass: 1. the steps capture ends with a proposal
- pass: 1. the kept passage is a piece with its exact text
- pass: 1. the dropped passages are discards with the reason Select: drop
- pass: 1. the proposal changes product/decisions.md with the Write text
- pass: 2. the low-confidence passage is pending in units.json, with its text and why
- pass: 2. operations.json lists the pending passages with their text and why
- pass: 2. the command output shows each pending passage with its text
- pass: 2. the low-confidence text never reaches the Write prompt
- pass: 6. measures.md has Claude tokens, Jev tokens, and time on separate lines
- pass: 6. measures.md says the fact index is by code, with 0 Claude tokens and 0 calls
- pass: 6. the command output shows Claude and Jev on separate lines
- pass: 6. measures.json keeps claude_tokens and jev_tokens apart for the viewer
- pass: 8. the Jev calls went to the stub and have records
- pass: 1. Accept writes the kept passage into the handbook
- pass: 7. the Jev key is in no file of the run and in no output
- pass: 3. a wrong coverage key fails the proposal with the reason
- pass: 3. no proposal is saved: no changes.diff and no Accept
- pass: 3. the handbook does not change
- pass: 4. settings capture two-calls runs the old path
- pass: 4. the two-call capture makes no Jev call
- pass: 5. with no key the capture falls back to the two-call capture
- pass: 5. the capture result says why
- pass: 9. a Select of more than 32 passages goes in batches of 32 at most
- pass: 9. every Jev request has 32 questions at most
- pass: 10. Compare add-information asks Place, and the allowed file reaches Write and the proposal

## Commands

### gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.3 s
Claude: 1 call, 1500 tokens
Jev: 4 calls, 12301 tokens
150 characters added
Pending p13.2: Select: low confidence (0.20) for keep on one sentence of a deferred passage
  Later, when Tides has 1,000 users, we add a push alert one hour before low tide. 
Pending p14.2: Select: low confidence (0.20) for keep on one sentence of a deferred passage
  A push alert one hour before low tide is a plan for later, when Tides has 1,000 users. 
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..f047889 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides gets its tide data from Harborline only, not NOAA: Harborline covers the harbors of Europe and of the United States, so one source is enough.


Capture folder: <run>/steps/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-09
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-09
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-09
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-09

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for Select, Compare, and Place, and about 1 Claude call. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-09 (exit 0)

```
Accepted. Written into the handbook: product/decisions.md
```

### gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 1)

```
Fact index is current (0 calls).
The capture failed: Write of group 1 was rejected: Coverage does not match selected passages.
Capture folder: <run>/wrong-key/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-10
A failed capture does not take the session: it stays new.

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. Jev calls for Select, Compare, and Place, and about 1 Claude call. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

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


Capture folder: <run>/two-calls/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-11
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-11
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-11
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-11

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. About 2 model calls. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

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


Capture folder: <run>/no-key/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-13
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-13
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-13
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-13

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (15 entries), with the model sonnet. About 2 model calls. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
Time: 0.3 s
Claude: 1 call, 1500 tokens
Jev: 6 calls, 29763 tokens
150 characters added
Pending p13.2: Select: low confidence (0.20) for keep on one sentence of a deferred passage
  Later, when Tides has 1,000 users, we add a push alert one hour before low tide. 
Pending p14.2: Select: low confidence (0.20) for keep on one sentence of a deferred passage
  A push alert one hour before low tide is a plan for later, when Tides has 1,000 users. 
Files: product/decisions.md

diff --git a/before/product/decisions.md b/after/product/decisions.md
index ffd50d3..f047889 100644
--- a/before/product/decisions.md
+++ b/after/product/decisions.md
@@ -2,3 +2,4 @@
 
 - Tides shows seven days of tides, not thirty: sailors plan a week ahead, and longer predictions are less exact.
 - Tides has no user accounts: a person opens the page of a harbor and sees its tides at once.
+- Tides gets its tide data from Harborline only, not NOAA: Harborline covers the harbors of Europe and of the United States, so one source is enough.


Capture folder: <run>/place/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-14
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-14
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-14
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-14

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (45 entries), with the model sonnet. Jev calls for Select, Compare, and Place, and about 1 Claude call. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

