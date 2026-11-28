# Proof: the fact index by code

Run: 2026-11-18T12:45:51.892Z. Command: `npm run e2e:code-index`. Run folder: `tests/e2e/runs/code-index-1795005949163`.

No model call: the stub runner answers the Claude build after the switch; the vectors come from the local model of embed.py.

Result: 19 of 19 checks passed.

## Checks

| Failure | Check | Result |
|---|---|---|
| 1 | A capture before the first build stops before any call, with no fact index | pass |
| 2 | gcontext build passes, makes no model call, and prints 0 calls | pass |
| 3, 5 | One entry for each line of information, with the # title in front of the section | pass |
| 4 | Span and fact are the line without its list marker, and the words are empty | pass |
| 6 | No index.md has an entry; the template with headings only has its record and no entry | pass |
| 2 | build.json says code, 0 calls, 0 tokens; template.md has no facts; updated.json says 0 calls | pass |
| 2 | needsIndexUpdate is false in code mode: the capture says no model call for the index | pass |
| 7 | The view lists each entry under the heading it sits under in the file (the title in the section changes no ## or ### place) | pass |
| 7 | With and without the title, the views differ only in the place of the # title line | pass |
| 5 | The code entries of lines.ts are the entries of the build | pass |
| 8 | A capture with no change: ready, code, 0 calls, 0 tokens, nothing embedded, the index unchanged | pass |
| 8, 9 | A changed file: updated by code with 0 calls, only that file, the other lines keep their ids, the old line is gone | pass |
| 10 | An entry that differs from the code entry is made equal again, with its id and no call | pass |
| 11 | After the switch to claude, needsIndexUpdate says the next capture calls the model | pass |
| 11 | The switch to claude rebuilds every file with the Claude build (stub answers): one call for each group | pass |
| 11 | In claude mode, a capture with no change makes no call | pass |
| 11 | The switch back to code rebuilds every file by code, with no call | pass |
| 2 | gcontext build --dry after the switch back: current, 0 calls | pass |
| 12 | No claude command ran, and the data folder is the run folder | pass |

## The entries of the first build

| File | Section | Span and fact |
|---|---|---|
| trip/plan.md | Leipzig trip | The trip starts on Friday. |
| trip/plan.md | Leipzig trip > Hotel | The hotel is near the station. |
| trip/plan.md | Leipzig trip > Hotel | Check-in is at 15:00. |
| trip/plan.md | Leipzig trip > Hotel > Breakfast | Breakfast is from 7:00 to 10:00. |
| trip/plan.md | Leipzig trip > Hotel > Breakfast | \| Day \| Plan \| |
| trip/plan.md | Leipzig trip > Hotel > Breakfast | \| Friday \| Zoo \| |
| trip/plan.md | Leipzig trip > Tickets | uv run tickets.py |
| notes.md | (none) | No title line in this file. |
| notes.md | Tools | Use the green pen. |

## The view of trip/plan.md

With the title in the section (the build):

```
<file path="trip/plan.md">
# Leipzig trip
e3: The trip starts on Friday.
## Hotel
e4: The hotel is near the station.
e5: Check-in is at 15:00.
### Breakfast
e6: Breakfast is from 7:00 to 10:00.
e7: | Day | Plan |
e8: | Friday | Zoo |
## Tickets
e9: uv run tickets.py
</file>
```

With the section of sectionAt (no title):

```
<file path="trip/plan.md">
e3: The trip starts on Friday.
# Leipzig trip
## Hotel
e4: The hotel is near the station.
e5: Check-in is at 15:00.
### Breakfast
e6: Breakfast is from 7:00 to 10:00.
e7: | Day | Plan |
e8: | Friday | Zoo |
## Tickets
e9: uv run tickets.py
</file>
```

## Notes

- gcontext build: Fact index by code: 9 facts in 3 files, 3 files read, 0 gone, 9 new facts, 9 embedded. 0 calls, 0.8 s, 0 tokens.
- Model calls of the stub: 2 (build notes.md, build trip/plan.md).
