# The open anchor fault of Write

An addition anchored (`after_span`, or after a fact) on a line that an **earlier addition of the same answer adds** is refused with "Span is absent or ambiguous". The check looks for an anchor only in the file as it was before Write. An addition after a fact that the same answer **updated** does work, because the check uses the new text. Code: `checkWrite` in `src/gateway/steps/write.ts`. It fails the whole proposal, also in a shortlist capture. See [review/failures.md](../../review/failures.md#open-faults).
