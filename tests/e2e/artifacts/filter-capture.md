# The filter capture proof

Run: 2026-11-25T22:43:21.930Z. 32 of 32 checks pass. No model call and no Jev network call: the model runner and the Jev provider are stubs, and the OTLP server is a local listener.

## Checks

- pass: 1. the filter capture ends with a proposal, and capture-mode.json says filter
- pass: 1. the extract prompt has the kept blocks and not the dropped ones
- pass: 1. the extract system text has the about of the filter
- pass: 1. the extract step span names the characters of the filtered source, fewer than the full source
- pass: 2. a block with the choice drop and P(keep) 0.35 stays
- pass: 2. a block with P(keep) 0.1 goes
- pass: 3. every typed user message stays whole in the filtered source
- pass: 3. a user part with a paste keeps its typed lines once and its kept pasted block, and loses the dropped one
- pass: 1. a lead line and a table header show once in the filtered source
- pass: 3. no tool part reaches the filtered source
- pass: 3. no question names a typed block of the person
- pass: 5. every question has keep, drop, defer, with no description
- pass: 5. every request has 32 questions at most, and the typed lines go once in the state
- pass: 4. timings.json has the step span jev filter with its counts
- pass: 4. each Jev call is a call span under jev filter, with tokens
- pass: 4. each Jev call has its record in jev-calls/
- pass: 4. the Jev calls reach the OTLP listener as LLM spans with llm.provider typesafe and tokens
- pass: 4. the step span jev filter reaches the OTLP listener with its counts
- pass: 6. filter/blocks.json and filter/source.json show what was dropped
- pass: 7. a quote of the bracket line, not in the full session, is refused with the reason of today
- pass: 7. a quote that is in the full session stays a piece
- pass: 8. the proposal of a filter capture is the two-call proposal
- pass: 8. measures.md names the filter capture and the Jev tokens of the filter
- pass: 1. the stage summary of the extraction names the filter
- pass: 9. a Jev failure still ends with a proposal
- pass: 9. the extract call gets the full session
- pass: 9. the note says why: stage summary, capture-mode.json, measures.md, command output
- pass: 9. the failed Jev call keeps its error span and its failed record
- pass: 10. capture two-calls makes no Jev call and no filter folder
- pass: 11. a filter handbook with no Jev key uses the two-call capture and says so
- pass: 12. a request of the owner makes no Jev call and has no filter folder
- pass: 13. no run had a Jev key, an Anthropic key, or a model runner other than the stub

## Commands

### gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

Proposal: proposed
2 calls, 0.3 s, 0 tokens, 369 characters added
Summary: harborline-connection: A new connection file, and NOAA goes.
europe-first: The coverage line of the overview.
low-tide-alert: A new plan file.
Error: check-command: The new file connections/harborline.md: The file connections/harborline.md already exists.
Error: check-command: The update in connections/index.md: The text "- [noaa.md](noaa.md): NOAA Tides and Currents, the source of the tide prediction" is in the file 0 times, not 1 time.
Error: check-command: The removal of e4: The fact e4 is not in the handbook.
Error: check-command: The new file plans/alerts.md: The file plans/alerts.md already exists.
Error: check-command: The update in plans/index.md: The text "- (none yet)" is in the file 0 times, not 1 time.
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


Capture folder: <run>/filter/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-16
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-16
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-16
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-16

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (17 entries), with the model sonnet. Jev calls for the filter, and about 2 model calls. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

### gcontext capture tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35 (exit 0)

```
Fact index is current (0 calls).
Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc

The Jev filter failed (Jev stub: no fixed answer for the question b1.), so the extract call got the full session.

Proposal: proposed
1 calls, 0.2 s, 0 tokens, 369 characters added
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


Capture folder: <run>/filter-fails/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-17
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-17
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-17
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-17

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (17 entries), with the model sonnet. Jev calls for the filter, and about 2 model calls. Ctrl-C stops it before the proposal.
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


Capture folder: <run>/two-calls/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-18
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-18
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-18
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-18

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (17 entries), with the model sonnet. About 2 model calls. Ctrl-C stops it before the proposal.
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


Capture folder: <run>/no-key/home/.gcontext/tides/traces/7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-20
Proposal: 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-20
Accept: gcontext accept tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-20
Reject: gcontext reject tides 7f3c2a10-5b4e-4d8a-9c61-2e0f4b8a1d35/capture-2026-11-25T22-43-20

Capture of Sailors in Europe cannot use Tides: NOAA has tide stations in the United States only, so a harbor such as Brest shows no tides. Can we switc (17 entries), with the model sonnet. About 2 model calls. Ctrl-C stops it before the proposal.
The extraction is done. Making the proposal: the capture cannot stop now.
```

