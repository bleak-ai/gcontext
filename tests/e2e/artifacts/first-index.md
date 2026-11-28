# First fact index proof

Run: `npm run e2e:first-index`. The stub runner gives fixed answers: no model call, no claude -p. The vectors come from the local model of embed.py.
Run folder: a temporary folder (`/private$TMPDIR/gcontext-first-index-eRWQA4`).

Result: every check passed. Ways of failure covered: 12 of 12.

## Checks

- PASS: index-state: no fact index, content with information, not ready (ready false, first build none, 3 content files)
- PASS [2]: The preview of a session says that the capture waits for the first build (This handbook has no fact index yet. Build the fact index first: gcontext build travel. Then capture again.)
- PASS [1]: A capture with content files and no fact index is refused with the message (This handbook has no fact index yet. Build the fact index first: gcontext build travel. Then capture again.)
- PASS [1]: The refused capture made no model call, no fact index, and no capture folder
- PASS [2]: A capture queue is refused whole before its job starts (This handbook has no fact index yet. Build the fact index first: gcontext build travel. Then capture again.)
- PASS [2]: A proposal of any other capture path stops in the index step, before any call (This handbook has no fact index yet. Build the fact index first: gcontext build travel. Then capture again.)
- PASS [3]: The cost gives the content files, the files to read, the calls, the prompt characters, and a time estimate (3 files, 3 calls, 4141 characters, about 24 s)
- PASS [3]: The cost made no model call and wrote no fact index
- PASS [4]: A build while the lock of the handbook is held fails with no call (The lock <run>/data/travel/lock is busy after 0 ms. If no capture runs, move the file aside.)
- PASS [4]: A build needs the confirmation of the click (Confirm the build of the fact index before it makes model calls.)
- PASS [4]: A capture is refused while the build job runs (409: A build of the fact index runs. Capture waits for it.)
- PASS [5]: The build ends with one error that names the failed file and its reason (The fact index build failed for 1 of 3 files: work/desk.md (a fact of work/desk.md does not match the source text). The facts of the other files are saved. A retry sends only the calls of the files that failed.)
- PASS [5]: The other calls went on: three calls, one for each group (build health/insurance.md, build trip/plan.md, build work/desk.md)
- PASS [5, 6]: The good groups are saved: the plan has its fact, the template has its record and no fact, the failed file has neither (1 facts, files health/insurance.md, trip/plan.md)
- PASS [8]: The saved fact index says that the first build did not finish
- PASS [5]: The progress file: 3 calls, 2 done, 1 failed, and the failed group names its file and its reason (["health/insurance.md: done","trip/plan.md: done","work/desk.md: failed"])
- PASS [6, 10]: The report: the plan has 1 fact, the template has no facts, the desk failed with its reason
- PASS [10]: The report has the calls, the seconds, and the input and output tokens
- PASS [8]: After a first build that failed, a capture is still refused, and says that the first build did not finish (The first build of the fact index of this handbook did not finish. Build the fact index first: gcontext build travel. The build sends only the calls of the files that are missing. Then capture again.)
- PASS [8]: index-state is not ready after the failed first build
- PASS [12]: index-state gives the facts of each file of the fact index: the plan 1, the template 0, no row for the failed file ([{"file":"health/insurance.md","facts":0},{"file":"trip/plan.md","facts":1}])
- PASS [12]: index-state gives the last update: by a build, with its 3 calls, at the end of the build ({"time":"2026-11-18T12:13:27.346Z","by":"build","calls":3,"dir":"<run>/data/travel/builds/2026-11-18T12-13-27-335"})
- PASS [7]: The retry sends one call, the call of the failed file (done: build work/desk.md)
- PASS [7]: The fact of the plan keeps its id, and the ids are unique (e1, e2)
- PASS [8]: The first build is done: the fact index says so, and index-state is ready
- PASS [12]: After the retry, the last update is the retry build with its 1 call, and every file has its count ({"time":"2026-11-18T12:13:27.932Z","by":"build","calls":1,"dir":"<run>/data/travel/builds/2026-11-18T12-13-27-395"} [{"file":"health/insurance.md","facts":0},{"file":"trip/plan.md","facts":1},{"file":"work/desk.md","facts":1}])
- PASS [6]: The template has its record and no fact after the first build
- PASS [6]: The next build makes no call: the template with no fact is not read again
- PASS [10]: gcontext build prints the result of each file read, the calls, the seconds, and the tokens (exit 0)
- PASS [7]: The build of one changed file sends one call (build lines of trip/plan.md)
- PASS [8]: After the first build, the capture passes the block and updates the changed file by itself (build lines of work/desk.md, request)
- PASS [12]: After the capture, the last update is by a capture with its 1 call; the desk has 2 facts ({"time":"2026-11-18T12:13:29.030Z","by":"capture","calls":1,"dir":"<run>/data/travel/traces/request-2026-11-18T12-13-27-242Z-0d439fed/capture-2026-11-18T12-13-28/addition/index"})
- PASS [12]: A read of index-state makes no model call
- PASS [9]: A handbook with no content file with information is ready before any build
- PASS [9]: Its capture makes the empty fact index at once, with zero calls, and the first build is done
- PASS [11]: No claude -p call
- PASS [11]: The data folder of the proof is its temporary folder

## The model calls of the run, in order

1. build health/insurance.md
2. build trip/plan.md
3. build work/desk.md
4. build work/desk.md
5. build lines of trip/plan.md
6. build lines of work/desk.md
7. request

## Outputs

### index-cost before the first build

```json
{
  "dir": "<run>/data/travel/builds/2026-11-18T12-13-27-262",
  "contentFiles": 3,
  "files": 3,
  "calls": 3,
  "promptCharacters": 4141,
  "estimateSeconds": 24,
  "atOnce": 5
}
```

### index-state after the build with one bad answer (status.json and the report)

```json
{
  "ready": false,
  "firstBuild": "open",
  "information": true,
  "facts": 1,
  "files": 2,
  "byFile": [
    {
      "file": "health/insurance.md",
      "facts": 0
    },
    {
      "file": "trip/plan.md",
      "facts": 1
    }
  ],
  "contentFiles": 3,
  "build": {
    "dir": "<run>/data/travel/builds/2026-11-18T12-13-27-335",
    "status": {
      "state": "failed",
      "started": "2026-11-18T12:13:27.339Z",
      "pid": 91188,
      "total": 3,
      "done": 2,
      "failed": 1,
      "groups": [
        {
          "files": [
            "health/insurance.md"
          ],
          "state": "done",
          "seconds": 0
        },
        {
          "files": [
            "trip/plan.md"
          ],
          "state": "done",
          "seconds": 0
        },
        {
          "files": [
            "work/desk.md"
          ],
          "state": "failed",
          "seconds": 0,
          "reason": "a fact of work/desk.md does not match the source text"
        }
      ],
      "ended": "2026-11-18T12:13:27.346Z",
      "error": "The fact index build failed for 1 of 3 files: work/desk.md (a fact of work/desk.md does not match the source text). The facts of the other files are saved. A retry sends only the calls of the files that failed."
    },
    "report": {
      "status": "failed",
      "error": "The fact index build failed for 1 of 3 files: work/desk.md (a fact of work/desk.md does not match the source text). The facts of the other files are saved. A retry sends only the calls of the files that failed.",
      "instance": "travel",
      "handbook": "<run>/handbooks/travel",
      "changed": [
        "health/insurance.md",
        "trip/plan.md",
        "work/desk.md"
      ],
      "gone": [],
      "backfilled": 0,
      "calls": 3,
      "seconds": 0.007,
      "tokens": 0,
      "input_tokens": 0,
      "output_tokens": 0,
      "entries": 1,
      "files": 2,
      "dropped": 3,
      "parts": [
        {
          "folder": "health",
          "files": 1,
          "seconds": 0,
          "entries": 0,
          "dropped": [
            {
              "file": "trip/plan.md",
              "span": "The flight leaves at 9:00."
            },
            {
              "file": "work/desk.md",
              "span": "The desk is in room 7."
            }
          ]
        },
        {
          "folder": "trip",
          "files": 1,
          "seconds": 0,
          "entries": 1,
          "dropped": [
            {
              "file": "work/desk.md",
              "span": "The desk is in room 7."
            }
          ]
        }
      ],
      "by_file": {
        "health/insurance.md": {
          "whole": true,
          "why": "the fact index has no entry for the file",
          "kept": 0,
          "resectioned": 0,
          "dropped": {
            "gone": 0,
            "twice": 0,
            "in_a_line_to_read": 0,
            "whole": 0
          },
          "information": 1,
          "lines": [],
          "seen": "none"
        },
        "trip/plan.md": {
          "whole": true,
          "why": "the fact index has no entry for the file",
          "kept": 0,
          "resectioned": 0,
          "dropped": {
            "gone": 0,
            "twice": 0,
            "in_a_line_to_read": 0,
            "whole": 0
          },
          "information": 1,
          "lines": [],
          "seen": "none"
        },
        "work/desk.md": {
          "whole": true,
          "why": "the fact index has no entry for the file",
          "kept": 0,
          "resectioned": 0,
          "dropped": {
            "gone": 0,
            "twice": 0,
            "in_a_line_to_read": 0,
            "whole": 0
          },
          "information": 1,
          "lines": [],
          "seen": "none"
        }
      },
      "results": {
        "health/insurance.md": {
          "result": "no facts"
        },
        "trip/plan.md": {
          "result": "facts",
          "facts": 1
        },
        "work/desk.md": {
          "result": "failed",
          "reason": "a fact of work/desk.md does not match the source text"
        }
      },
      "failed": [
        {
          "file": "work/desk.md",
          "reason": "a fact of work/desk.md does not match the source text"
        }
      ],
      "new_entries": [
        "e1"
      ],
      "resectioned": [],
      "embedded": 0,
      "embed_seconds": 0,
      "span_repairs": []
    }
  },
  "updated": {
    "time": "2026-11-18T12:13:27.346Z",
    "by": "build",
    "calls": 3,
    "dir": "<run>/data/travel/builds/2026-11-18T12-13-27-335"
  }
}
```

### gcontext build, after one changed file

```
Updating index...
1 files to read (1 calls), 0 files gone, 0 files got their lines with no call.
  trip/plan.md: 1 kept (0 with a new section), 1 of 2 lines to read; dropped {"gone":0,"twice":0,"in_a_line_to_read":0,"whole":0}
    [] The hotel is near the station.
  build lines of trip/plan.md: 0.0 s

Result of each file read: 1 with facts, 0 with no facts, 0 failed.
  trip/plan.md: 2 facts
1 calls, 0.6 s, 0 input tokens, 0 output tokens.
Fact index: 3 facts in 3 files, 0 dropped. 1 calls, 0.6 s, 0 tokens (0 output). 1 new facts, 0 with a new section, 0 embedded.
Build folder: <run>/data/travel/builds/2026-11-18T12-13-28-096
```

### index-state after the capture that updated the fact index

```json
{
  "updatedBy": {
    "dir": "<run>/data/travel/traces/request-2026-11-18T12-13-27-242Z-0d439fed/capture-2026-11-18T12-13-28",
    "title": "The flight now leaves at 10:00."
  },
  "ready": true,
  "firstBuild": "done",
  "information": true,
  "facts": 4,
  "files": 3,
  "byFile": [
    {
      "file": "health/insurance.md",
      "facts": 0
    },
    {
      "file": "trip/plan.md",
      "facts": 2
    },
    {
      "file": "work/desk.md",
      "facts": 2
    }
  ],
  "contentFiles": 3,
  "build": {
    "dir": "<run>/data/travel/builds/2026-11-18T12-13-28-096",
    "state": "done"
  },
  "updated": {
    "time": "2026-11-18T12:13:29.030Z",
    "by": "capture",
    "calls": 1,
    "dir": "<run>/data/travel/traces/request-2026-11-18T12-13-27-242Z-0d439fed/capture-2026-11-18T12-13-28/addition/index"
  }
}
```
