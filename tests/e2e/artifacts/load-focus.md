# Focus observed Read proof

Repeat: `node --import tsx tests/e2e/load-focus.ts`.

The real CLI and native hook processes use temporary projects and state. No live model call or browser check ran.

- PASS: The CLI enables focus in a temporary project.
- PASS: Startup gives the start text: the three rules of use and the root guide, and the display shows no file.
- PASS: The reported Sentry prompt supplies and displays no file.
- PASS: A successful native Read adds Sentry with its exact returned text.
- PASS: Failed, unsupported, and outside results add no read evidence.
- PASS: The same prompt moves Sentry to Earlier without supplying text.
- PASS: A later native Read of the same file appears again.
- PASS: Old automatic loads stay hidden in the status and detail report.
- PASS: An old automatic load cannot complete a partial native Read.
- PASS: Only native reads can complete the file.
- PASS: Compaction and resume give the start text again and label earlier reads.
- PASS: Another session has no inherited read evidence.
- PASS: Session history still retains earlier reads.
- PASS: Focus emits handbook text only in the start text.
- PASS: Project handbook instructions remain unchanged.

## Sentry prompt before any Read

```text
trial: no handbook reads this turn
```

## After Claude returns a Sentry Read

```text
trial
  This turn
    connections/sentry.md
```

## Partial Read after an old full automatic load

```text
trial
  This turn
    connections/sentry.md (partial)
```

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-load-focus-TaIO81

The run keeps native-events.json, the project, the handbook, and all load records.
