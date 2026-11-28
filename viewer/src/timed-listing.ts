import { useEffect, useRef } from "react";

// New sessions show by themselves (plans/instance-page-2.md, D10). Sessions reads its inputs and lists their records
// again when the window gets focus and every 30 s while it shows. A listing reads files only. It does not wait for a
// capture or a check job: the records action takes no lock and the server runs it at once.

export const LISTING_EVERY_MS = 30_000;

// One run at a time. A tick while a run is going is skipped, not queued. An error ends the run and frees the next tick.
export function oneAtATime(run: () => Promise<void>): () => Promise<"ran" | "skipped"> {
  let running = false;
  return async () => {
    if (running) return "skipped";
    running = true;
    try { await run(); } catch { /* The run shows its own error. */ } finally { running = false; }
    return "ran";
  };
}

// The listings of one record list. A timed listing is skipped while any listing runs. A listing that the user asks
// for always runs, and only the newest listing sets the list, so an older answer never replaces a newer one.
export function listingGate() {
  let running = 0;
  let newest = 0;
  return {
    running: () => running > 0,
    async run<T>(read: () => Promise<T>, apply: (value: T) => void, timed: boolean): Promise<"applied" | "dropped" | "skipped"> {
      if (timed && running > 0) return "skipped";
      const mine = ++newest;
      running += 1;
      try {
        const value = await read();
        if (mine !== newest) return "dropped";
        apply(value);
        return "applied";
      } finally { running -= 1; }
    },
  };
}

// Calls run on window focus and every 30 s while active. A hidden browser tab skips the tick.
export function useTimedListing(active: boolean, run: () => Promise<void>) {
  const latest = useRef(run);
  latest.current = run;
  const tick = useRef<(() => Promise<"ran" | "skipped">) | null>(null);
  tick.current ??= oneAtATime(() => latest.current());
  useEffect(() => {
    if (!active) return;
    const go = () => { if (document.visibilityState !== "hidden") void tick.current!(); };
    window.addEventListener("focus", go);
    const timer = window.setInterval(go, LISTING_EVERY_MS);
    return () => { window.removeEventListener("focus", go); window.clearInterval(timer); };
  }, [active]);
}
