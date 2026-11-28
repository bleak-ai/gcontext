# Viewer speed proof

Repeat:

```text
npm run e2e:speed
```

A generated handbook with large Claude Code records, a temporary data folder, and the stub runner. No model call.

## Latest run: 32 of 34 checks pass

- PASS: The catalog gives the count to do of each handbook, fast, and a broken handbook keeps its problem with no count (todo 17, 20 ms)
- PASS: The listing has the 12 large records and the 6 small ones (rows 18)
- PASS: The cached listing equals the first listing and the listing with the cache off
- PASS: The cached run is at least 3 times faster than the first run (first 334 ms, cached 19 ms)
- PASS: The row cache is on disk under the state folder, one file for each record (18 files)
- PASS: The row cache is under 10% of the size of the records (2.43 MB for 51.3 MB of records)
- PASS: The old claude-code/2 discard mark of fox still reads as discarded
- PASS: An appended message shows at once (parts 3)
- PASS: An edit in place with the same size shows at once (title Title word Sigma: plan the release notes.)
- PASS: alpha starts as new
- PASS: A new capture changes the row state at once (capture done , row captured)
- PASS: A discard shows at once (row discarded)
- PASS: An undo of the discard shows at once (row new)
- FAIL: charlie starts open
- FAIL: A close mark shows at once (row done This session is already closed.)
- PASS: A preanalysis reads as ready (map done, ready)
- PASS: The cached maps listing equals the listing with the cache off
- PASS: The maps listing keeps the revisions of now in the cache
- PASS: A record change makes the preanalysis older at once (older ["session"])
- PASS: A source edit makes the preanalysis older at once ( older ["session","edits"])
- PASS: A corrupt or old cache file is ignored and written again (18 files)
- PASS: gcontext inbox gives the same rows with the cache and without it (18 rows)
- PASS: An in-process action that throws answers an error (400 /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-viewer-speed-RDs0BD/data/broken/settings.json is not JSON: Expected property name or '}' in JSON at position 2 (line 1 column 3); 400 gcontext does not read this file of the handbook.)
- PASS: The server keeps answering after the error
- PASS: catalog runs in the server process (["process"])
- PASS: records runs in the server process (["process"])
- PASS: maps runs in the server process (["process"])
- PASS: preview runs in the server process (["process"])
- PASS: handbook-file runs in the server process (["process"])
- PASS: capture still runs in a worker (["worker"])
- PASS: discard still runs in a worker (["worker"])
- PASS: close still runs in a worker (["worker"])
- PASS: edit still runs in a worker (["worker"])
- PASS: map still runs in a worker (["worker"])

## Timing on this machine

| Measure | Value |
| --- | --- |
| records, first run (cold cache), ms | 334 |
| records, cached run, ms | 19 |
| records, cached run again, ms | 18 |
| records, cache off, ms | 307 |
| catalog with the home line, ms | 20 |
| record files, MB | 51.3 |
| row cache files | 18 |
| row cache, MB | 2.43 |

Temporary run: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-viewer-speed-RDs0BD
