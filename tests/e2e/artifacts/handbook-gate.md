# The gate of each handbook, and the lock with a dead process

The proof of the viewer review, item 5, and open item 15. Run: `npm run e2e:gate`. Temporary folder: `<run>`.
The route of the viewer runs in the proof process with the real actions; the capture is a stand-in that holds, so no
model call runs.

Result: all checks pass. Ways it can fail, checked: 1, 2, 3, 4, 5, 6, 7, 8, 9.

## Checks

- PASS: The capture of alpha starts and holds (HTTP 202)
- PASS [1]: A mark in beta saves at once while alpha captures (HTTP 200, 17 ms)
- PASS [1]: A switch in beta saves at once while alpha captures (HTTP 200, 4 ms)
- PASS [1]: A Reject in beta saves at once while alpha captures (HTTP 200, 8 ms)
- PASS [1]: A capture in beta starts while alpha captures (HTTP 202)
- PASS [2]: A mark on another session of alpha saves at once during its capture (HTTP 200, 9 ms)
- PASS [2]: Discard in alpha waits for no capture (HTTP 200, 3 ms)
- PASS [4, 5]: An Accept in alpha during its capture waits, and the message names the capture (HTTP 409: A capture of "Recurring almost full warning on the disk of the server." runs. Accept waits for it.)
- PASS [4, 5]: A second capture of alpha waits, with the same capture named (A capture of "Recurring almost full warning on the disk of the server." runs. Capture waits for it.)
- PASS [4, 6]: The waiting Accept runs by itself when the capture ends, never during it (the capture ended 0 ms after the proof opened it; Accept started 1005 ms after the capture ended)
- PASS [5, 6]: While it waited, the page got the message, and then the end of the wait (["A capture of \"Recurring almost full warning on the disk of the server.\" runs. Accept waits for it.","A capture of \"Recurring almost full warning on the disk of the server.\" runs. Accept waits for it.",null])
- PASS [3]: A mark on the proposal under Accept waits, then is refused with a clear message, and its marks do not change (3055 ms: An Accept of this proposal runs. The mark is not saved, and Accept uses the marks that it read.)
- PASS [3]: A mark on another proposal of the same handbook saves during that Accept (HTTP 200, 6 ms)
- PASS [3]: The Accept ends as accepted ({"status":"accepted","written":["notes.md"],"leftOut":[]})
- PASS [3]: A mark after the Accept says the marks are read only (The proposal is accepted. Its marks are read only.)
- PASS [7]: A lock whose PID is not alive is free: the next taker takes it at once and moves it aside (PID 97480, taken in 4 ms, moved to lock.99c91035-902d-487d-95b6-2f38b685b8e1.dead)
- PASS [7]: A viewer action that needs the lock (Save of the rules) passes a dead lock at once (HTTP 200, 10 ms )
- PASS [7]: A lock whose PID is alive still blocks (The lock <run>/data/alpha/lock is busy after 0 ms. If no capture runs, move the file aside.)
- PASS [8]: On a server start, a build that says running with its process gone becomes stopped ({"state":"stopped","error":"Its process ended before the build did (it was stopped, or the server restarted)."})
- PASS [8]: An old status with no PID and no live lock becomes stopped too (stopped)
- PASS [8]: index-state gives stopped, and the Fact index panel says Stopped with Build again, not building (Stopped. Its process ended before the build did (it was stopped, or the server restarted). Build again)
- PASS [9]: No model call: no claude -p call and no stub answer
- PASS [9]: The handbooks and the state folders are under the temporary folder

## What the person sees

### The messages of the actions that wait

- A capture of "Recurring almost full warning on the disk of the server." runs. Accept waits for it.
- A capture of "Recurring almost full warning on the disk of the server." runs. Capture waits for it.

### The message of a mark under its own Accept

- An Accept of this proposal runs. The mark is not saved, and Accept uses the marks that it read.

### The Fact index panel after the server start

> Stopped. Its process ended before the build did (it was stopped, or the server restarted). Build again

## The order of the jobs

- 22:43:59.635 capture of alpha starts
- 22:43:59.973 capture of beta starts
- 22:43:59.973 capture of beta ends
- 22:44:01.991 capture of alpha ends
- 22:44:02.996 Accept of a1 starts
- 22:44:03.009 Accept of a1 ends
- 22:44:03.010 Accept of g1 starts
- 22:44:06.103 Accept of g1 ends
