import { useCallback, useEffect, useState, type SetStateAction } from "react";

// The place on a page: when the person comes back to a page (the Back button of the browser, or a link to it), the page
// opens where it was, with the parts that were open. The key is the hash of the page. The places live as long as the
// tab of the viewer, in memory.
//
// usePlaceKeeper (once, in the app): it keeps the scroll of each page, and on the way back it waits until the page is
// tall enough again (its data has loaded), then scrolls there. A page that is still too short after PLACE_WAIT stays where
// it is. A page seen for the first time opens at the top. A scroll of the person stops the wait.
// usePlaceState (in a page): a state of an open part, such as "Older" or a sort, that comes back with the page.

const places = new Map<string, number>();
const parts = new Map<string, unknown>();
const here = () => typeof window === "undefined" ? "" : window.location.hash || "#/";
// How long a page that comes back may take to load before the wait ends. The proof makes it shorter.
export const PLACE_WAIT = { ms: 6000 };

// The keeper itself, with no React: it starts on the window and returns its end. The proof of the Dashboard runs it on a
// window of its own (tests/e2e/dashboard.ts).
export function keepPlaces(): () => void {
  if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";
  let pending: { hash: string; y: number; until: number } | null = null, frame = 0;
  const stop = () => { pending = null; window.cancelAnimationFrame(frame); };
  // While a page waits for its place, its own short height does not count as its place.
  const save = () => { if (pending?.hash !== here()) places.set(here(), window.scrollY); };
  const turn = () => {
    if (!pending || pending.hash !== here()) return stop();
    const room = document.documentElement.scrollHeight - window.innerHeight;
    if (room >= pending.y - 1) { window.scrollTo(0, pending.y); stop(); return; }
    // A page that comes back shorter than it was (less data, a part closed) stays where it is: no jump to its bottom.
    if (Date.now() > pending.until) return stop();
    frame = window.requestAnimationFrame(turn);
  };
  const arrive = () => {
    stop();
    const y = places.get(here()) ?? 0;
    if (y <= 0) { window.scrollTo(0, 0); return; }
    pending = { hash: here(), y, until: Date.now() + PLACE_WAIT.ms };
    frame = window.requestAnimationFrame(turn);
  };
  const person = () => { if (pending) stop(); };
  const inputs = ["wheel", "touchstart", "keydown", "mousedown"] as const;
  window.addEventListener("scroll", save, { passive: true });
  window.addEventListener("hashchange", arrive);
  for (const name of inputs) window.addEventListener(name, person, { passive: true });
  return () => {
    stop();
    window.removeEventListener("scroll", save);
    window.removeEventListener("hashchange", arrive);
    for (const name of inputs) window.removeEventListener(name, person);
  };
}
export function usePlaceKeeper() { useEffect(() => keepPlaces(), []); }

// A state of the page that comes back with it. name: the part, unique on the page.
export function usePlaceState<T>(name: string, initial: T): [T, (next: SetStateAction<T>) => void] {
  const [key] = useState(() => `${here()}\n${name}`);
  const [value, setValue] = useState<T>(() => parts.has(key) ? parts.get(key) as T : initial);
  const set = useCallback((next: SetStateAction<T>) => setValue((before) => {
    const after = typeof next === "function" ? (next as (value: T) => T)(before) : next;
    parts.set(key, after);
    return after;
  }), [key]);
  return [value, set];
}

// Sets a part of the page that is open now, as if the person had opened it. The proof of the Dashboard draws a page
// that comes back with this (tests/e2e/dashboard.ts).
export function placePart(name: string, value: unknown) { parts.set(`${here()}\n${name}`, value); }
