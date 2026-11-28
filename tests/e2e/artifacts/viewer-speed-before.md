# Viewer speed proof

Repeat:

```text
npm run e2e:speed
```

A generated handbook with large Claude Code records, a temporary data folder, and the stub runner. No model call.

## Latest run: 18 of 32 checks pass

- PASS: The listing has the 12 large records and the 6 small ones (rows 18)
- PASS: The cached listing equals the first listing and the listing with the cache off
- FAIL: The cached run is at least 3 times faster than the first run (first 524 ms, cached 435 ms)
- FAIL: The row cache is on disk under the state folder, one file for each record (0 files)
- FAIL: The row cache is under 10% of the size of the records (0.00 MB for 51.3 MB of records)
- PASS: The old claude-code/2 discard mark of fox still reads as discarded
- PASS: An appended message shows at once (parts 3)
- PASS: An edit in place with the same size shows at once (title Title word Sigma: plan the release notes.)
- PASS: alpha starts as new
- PASS: A new capture changes the row state at once (capture done , row captured)
- PASS: A discard shows at once (row discarded)
- PASS: An undo of the discard shows at once (row new)
- PASS: charlie starts open
- PASS: A close mark shows at once (row done )
- PASS: A preanalysis reads as ready (map done, ready)
- PASS: The cached maps listing equals the listing with the cache off
- PASS: A record change makes the preanalysis older at once (older ["session"])
- PASS: A source edit makes the preanalysis older at once ( older ["session","edits"])
- FAIL: A corrupt or old cache file is ignored and written again (0 files)
- PASS: gcontext inbox gives the same rows with the cache and without it (18 rows)
- PASS: An in-process action that throws answers an error (400 /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-viewer-speed-ZBCvTg/data/broken/settings.json is not JSON: Expected property name or '}' in JSON at position 2 (line 1 column 3); 400 gcontext does not read this file of the handbook.)
- PASS: The server keeps answering after the error
- FAIL: catalog runs in the server process ([])
- FAIL: records runs in the server process ([])
- FAIL: maps runs in the server process ([])
- FAIL: preview runs in the server process ([])
- FAIL: handbook-file runs in the server process ([])
- FAIL: capture still runs in a worker ([])
- FAIL: discard still runs in a worker ([])
- FAIL: close still runs in a worker ([])
- FAIL: edit still runs in a worker ([])
- FAIL: map still runs in a worker ([])

## Timing on this machine

| Measure | Value |
| --- | --- |
| records, first run (cold cache), ms | 524 |
| records, cached run, ms | 435 |
| records, cached run again, ms | 464 |
| records, cache off, ms | 431 |
| record files, MB | 51.3 |
| row cache files | 0 |
| row cache, MB | 0.00 |

Temporary run: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-viewer-speed-ZBCvTg
