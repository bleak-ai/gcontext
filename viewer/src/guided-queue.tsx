import { sessionRowKey } from "../server/contract.js";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CaptureStop, Job, RowItem } from "../server/contract.js";
import { go } from "./common.tsx";
import { Button } from "./components/ui/button.tsx";
import { workspace } from "./workspace.tsx";

export function useGuidedQueue({ instance, traces, onChange }: { instance: string; traces: string; onChange: () => void }) {
  const [job, setJob] = useState<Job | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = useRef(onChange); changed.current = onChange;
  const revision = useRef<string>("");
  const liveInstance = useRef(instance); liveInstance.current = instance;
  const latest = useRef<Job | null>(null);
  const mounted = useRef(true);
  const generation = useRef(0);
  const issued = useRef(0), applied = useRef(0);
  const open = useRef(false);
  const apply = useCallback((value: Job | null) => {
    if (!mounted.current || liveInstance.current !== instance) return;
    if (value && latest.current?.id === value.id && (value.guided?.revision ?? 0) < (latest.current.guided?.revision ?? 0)) return;
    latest.current = value;
    setJob(value); setLoaded(true);
    const key = value ? `${value.id}:${value.guided?.revision}` : "";
    if (key !== revision.current) changed.current();
    revision.current = key;
    const item = value?.queue?.[value.guided?.cursor ?? 0];
    if (open.current && item?.dir && value?.guided?.phase !== "running") {
      open.current = false;
      go({ screen: "capture", instance: traces, dir: item.dir, step: null, piece: null });
    }
  }, [traces, instance]);
  const refresh = useCallback(async () => {
    const epoch = generation.current, sequence = ++issued.current;
    const value = await workspace<Job | null>("queue-current", { instance });
    if (epoch === generation.current && sequence >= applied.current) { applied.current = sequence; apply(value); } return value;
  }, [instance, apply]);
  useEffect(() => {
    let live = true; generation.current += 1; mounted.current = true; latest.current = null;
    revision.current = ""; open.current = false; setJob(null); setLoaded(false);
    const read = () => { if (live) void refresh().catch((error) => { if (live) setProblem(String(error)); }); };
    read(); const timer = window.setInterval(read, 1200);
    return () => { live = false; generation.current += 1; mounted.current = false; window.clearInterval(timer); };
  }, [refresh]);
  const start = async (items: RowItem[], to?: CaptureStop): Promise<Job> => {
    setBusy(true); setProblem(null);
    const epoch = generation.current, sequence = ++issued.current;
    try {
      const value = await workspace<Job>("queue", { instance, items, confirmed: true, ...(to && { to }) });
      if (epoch === generation.current) { open.current = true; if (sequence >= applied.current) { applied.current = sequence; apply(value); } } return value;
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); throw error; }
    finally { setBusy(false); }
  };
  const mutate = async (action: "queue-control" | "queue-decide", extra: Record<string, unknown>) => {
    if (!job?.guided) return;
    const item = job.queue![job.guided.cursor]!;
    const epoch = generation.current, sequence = ++issued.current;
    setBusy(true); setProblem(null);
    try {
      const value = await workspace<Job>(action, { instance, id: job.id, revision: job.guided.revision, input: item.input, path: item.path, ...extra });
      if (epoch !== generation.current) return value;
      if (value.guided?.phase === "running" && (extra.control === "next" || extra.control === "retry" || extra.next === true)) open.current = true;
      if (sequence >= applied.current) { applied.current = sequence; apply(value); }
      if (value.guided?.error) setProblem(value.guided.error);
      changed.current();
      if (action === "queue-decide" && value.guided?.error && value.queue?.[value.guided.cursor]?.outcome === "proposed") throw new Error(value.guided.error);
      return value;
    } catch (error) { setProblem(error instanceof Error ? error.message : String(error)); await refresh().catch(() => {}); if (action === "queue-decide") throw error; }
    finally { setBusy(false); }
  };
  const stop = async () => {
    const epoch = generation.current;
    setBusy(true); setProblem(null);
    try {
      const value = await workspace<Job>("stop", { instance });
      if (epoch === generation.current) apply(value);
    } catch (error) { if (epoch === generation.current) setProblem(error instanceof Error ? error.message : String(error)); }
    finally {
      if (epoch === generation.current) {
        await refresh().catch((error) => setProblem(error instanceof Error ? error.message : String(error)));
        setBusy(false);
      }
    }
  };
  const active = !!job?.guided && job.guided.phase !== "done";
  const reserved = new Set(active ? job!.queue!.filter((item) => !["accepted", "rejected", "no-change", "skipped"].includes(item.outcome ?? "")).map((item) => sessionRowKey(item.input, item.path)) : []);
  return { job, busy, loaded, problem, start, stop, reserved, active, control: (control: string) => mutate("queue-control", { control, confirmed: true }), decide: (choice: "accept" | "reject", reason?: string, marks?: string) => mutate("queue-decide", { choice, reason, ...(marks && { marks }), dir: job?.queue?.[job.guided?.cursor ?? 0]?.dir, next: (job?.guided?.cursor ?? 0) + 1 < (job?.queue?.length ?? 0), confirmed: true }), traces };
}

// here: the capture folder that the page shows, so the panel does not offer to open the capture that is already open.
export function GuidedQueuePanel({ queue, here }: { queue: ReturnType<typeof useGuidedQueue>; here?: string }) {
  const { job, busy, problem } = queue;
  if (!job?.guided) return problem ? <p role="alert" className="text-bad">{problem}</p> : null;
  const meta = job.guided, item = job.queue![meta.cursor]!;
  if (meta.phase === "done") return null;
  return <section className="my-5 rounded-xl border border-line bg-card p-4" aria-busy={busy} data-guided-queue>
    <p role="status" aria-live="polite">Session {meta.cursor + 1} of {job.queue!.length}: {meta.phase}</p>
    <p className="mt-1 break-words text-sm text-muted-foreground">{item.name}{item.outcome ? `: ${item.outcome}` : ""}</p>
    {(problem || meta.error) && <p role="alert" className="mt-2 break-words text-bad">{problem || meta.error}</p>}
    {meta.phase === "running" && <p className="mt-2 text-sm">{job.storing ? "The current proposal must finish. Pause prevents the next capture." : "The current capture can finish. Pause prevents the next capture."}</p>}
    <div className="mt-3 flex flex-wrap gap-2">
      {item.dir && item.dir !== here && <Button variant="outline" disabled={busy} onClick={() => go({ screen: "capture", instance: queue.traces, dir: item.dir!, step: null, piece: null })}>Open capture</Button>}
      {!meta.paused && <Button variant="outline" disabled={busy} onClick={() => void queue.control("pause")}>Pause queue</Button>}
      {meta.paused && meta.phase !== "running" && <Button disabled={busy} onClick={() => void queue.control("resume")}>Resume queue</Button>}
      {meta.phase === "ready" && meta.cursor + 1 < job.queue!.length && <Button disabled={busy} onClick={() => void queue.control("next")}>Next capture</Button>}
      {meta.phase === "blocked" && !meta.paused && <><Button disabled={busy} onClick={() => void queue.control("retry")}>Retry capture</Button><Button variant="outline" disabled={busy} onClick={() => void queue.control("skip")}>Skip failed session</Button></>}
      {meta.phase === "running" && !job.storing && <Button variant="outline" disabled={busy || job.stopping} onClick={() => void queue.stop()}>Stop capture</Button>}
      {meta.phase !== "running" && item.outcome !== "proposed" && <Button variant="outline" disabled={busy} onClick={() => void queue.control("finish")}>Finish queue</Button>}
    </div>
  </section>;
}
