// The workspace call of the browser: POST /workspace/<action> with a JSON body. The server runs the action in a
// separate process (server/command.ts) and answers its JSON. An answer with an error is thrown.
// The sections of the instance page are records.tsx, handbook-mode.tsx, and captured.tsx.
import { useEffect, useState } from "react";

// The JSON of a server answer. An empty or broken body (the server restarts, or a proxy answers for it) becomes a
// plain error, never a raw parse error of the browser. fallback: the error text of a failed answer with no error field.
export async function answerJson<T>(response: Response, fallback = "The server action failed."): Promise<T> {
  return answerText<T>(response, await response.text(), fallback);
}
function parsed(text: string): unknown {
  try { return text ? JSON.parse(text) : null; } catch { return undefined; }
}
function answerText<T>(response: Response, text: string, fallback: string): T {
  const value = parsed(text);
  if (value === undefined || (!text && !response.ok)) throw new Error(`The server did not answer (HTTP ${response.status}). It may be restarting. Try again in a few seconds.`);
  if (!response.ok) throw new Error((value as { error?: string } | null)?.error ?? fallback);
  return value as T;
}

// An action that must wait for a job of its handbook (the viewer review, item 5): the server answers 409 with wait: true
// and a message that names the job, for example: A capture of "Recurring almost full warning" runs. Accept waits for
// it. The page sends the same request again every RESEND_MS until the server runs it, so the action runs by itself
// when the job ends. onWait gets the message while it waits, and null when the wait ends. With no onWait, the wait
// shows in the notice at the bottom of the page (WaitNotice), with Cancel. A cancelled wait sends nothing more and
// throws CANCELLED.
const RESEND_MS = 1500;
export const CANCELLED = "Cancelled. The action did not run.";
export type WaitOptions = { onWait?: (message: string | null) => void; signal?: AbortSignal };
type Waiting = { id: number; message: string; cancel: () => void };
let waits: Waiting[] = [];
let nextWait = 0;
const listeners = new Set<(list: Waiting[]) => void>();
const publish = () => { for (const listener of listeners) listener(waits); };

export async function workspace<T>(action: string, body: unknown = {}, options: WaitOptions = {}): Promise<T> {
  const cancel = new AbortController();
  const stop = () => cancel.abort();
  options.signal?.addEventListener("abort", stop, { once: true });
  const id = nextWait++;
  const show = (message: string | null) => {
    if (options.onWait) { options.onWait(message); return; }
    waits = waits.filter((item) => item.id !== id);
    if (message !== null) waits = [...waits, { id, message, cancel: stop }];
    publish();
  };
  let shown = false;
  try {
    for (;;) {
      const response = await fetch(`/workspace/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const text = await response.text();
      const value = parsed(text) as { wait?: unknown; error?: unknown } | null | undefined;
      if (response.status !== 409 || value?.wait !== true || typeof value.error !== "string") return answerText<T>(response, text, "The workspace action failed.");
      if (cancel.signal.aborted) throw new Error(CANCELLED);
      show(value.error); shown = true;
      await new Promise<void>((done) => {
        const timer = setTimeout(done, RESEND_MS);
        cancel.signal.addEventListener("abort", () => { clearTimeout(timer); done(); }, { once: true });
      });
      if (cancel.signal.aborted) throw new Error(CANCELLED);
    }
  } finally {
    if (shown) show(null);
    options.signal?.removeEventListener("abort", stop);
  }
}

// The actions that wait now with no place of their own on the page: one line each, with Cancel.
export function WaitNotice() {
  const [list, setList] = useState<Waiting[]>(waits);
  useEffect(() => { listeners.add(setList); setList(waits); return () => { listeners.delete(setList); }; }, []);
  if (!list.length) return null;
  return <div className="wait-notice" role="status" data-wait-notice>
    {list.map((item) => <div key={item.id} className="wait-notice-row"><span className="wait-spin" aria-hidden="true" /><span className="wait-notice-text"><strong>{item.message}</strong><small>It runs by itself when that ends.</small></span><button type="button" onClick={item.cancel}>Cancel</button></div>)}
  </div>;
}
