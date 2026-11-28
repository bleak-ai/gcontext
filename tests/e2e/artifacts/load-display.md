# Focus display and Read proof

Repeat: `node --import tsx tests/e2e/load-display.ts`.

Real CLI and native hook processes in temporary folders. No browser checks or live model calls.

- PASS: An empty turn uses one clear row.
- PASS: The screenshot Read shape updates the current status.
- PASS: A counted final empty line keeps its exact text and file version.
- PASS: Transport newlines and Windows newlines both record full files.
- PASS: An inconsistent line count adds no false record.
- PASS: A partial read has a visible partial label.
- PASS: Separate reads of the same version can complete a file.
- PASS: An older full version cannot complete a new partial version.
- PASS: A matching prompt cannot add a file before a native Read.
- PASS: Only returned lines count toward native Read coverage.
- PASS: Relative paths appear once and current files keep their read order.
- PASS: The compact view omits line ranges and repeated source labels.
- PASS: Color preserves all text and honors plain output settings.
- PASS: The row limit keeps both current and earlier reads with omitted counts.
- PASS: Details include files omitted from the compact view.
- PASS: Styled file names cannot add terminal controls or rows.
- PASS: A clipped filename keeps its partial label when space permits.
- PASS: Very narrow output keeps its column limit with color enabled.
- PASS: A new turn moves files to Earlier while the full tree keeps all reads.

## Cloudflare read with its final empty line

```text
display
  This turn
    connections/cloudflare.md
```

## Only the returned lines count

```text
display
  This turn
    product/calibration.md (partial)
  Earlier
    notes/procedure.md (partial)
    connections/windows.md
    connections/cloudflare.md
```

## Current and earlier files with partial reads

```text
display
  This turn
    product/decisions.md
    product/gear-finder.md (partial)
    connections/cloudflare.md
  Earlier
    product/calibration.md (partial)
    notes/procedure.md (partial)
    connections/windows.md
```

## Current and earlier reads at the row limit

```text
display
  This turn
    product/decisions.md
    product/gear-finder.md (partial)
    connections/cloudflare.md
    archive/older/reports/report-0.md
    +7 more files
  Earlier
    product/calibration.md (partial)
    +2 more files
```

Run files: /private/var/folders/72/vmspb0xd0412b4p5f8q03m400000gn/T/gcontext-load-display-EhWalG

The run keeps native-events.json, status.ansi, the test project, the handbook, and all saved records.
