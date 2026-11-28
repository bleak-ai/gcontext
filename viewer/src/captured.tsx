import { useEffect, useRef, useState } from "react";
import { browserReader } from "./browser-reader.ts";
import { go } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { Filter } from "./list.tsx";
import { day, historyRows, type HistoryRow, type InstanceSummary } from "./loader.ts";
import { ended, instanceOf, pollInstance, progressText, type InstanceState } from "./capture-progress.ts";
import { Empty, Row, Rows } from "./app.tsx";

// The History mode of the instance page: one row for each capture, newest first, with its result on the handbook path
// (proposal to review, accepted, rejected, no pieces, failed) and the files it changed. The filter To review keeps the
// proposals that wait for Accept or Reject. A click opens the capture page of the folder of the row.
// History only reads files: it makes no model call.

// The poll of the lock of the instance page, every 2 s. History shows the capture that runs. When it ends, the page
// loads the instance again.
export function useRunning(traces: string, ended_: () => void): InstanceState | null {
  const [state, setState] = useState<InstanceState | null>(null);
  const onEnd = useRef(ended_);
  onEnd.current = ended_;
  useEffect(() => {
    let active = true;
    let last: InstanceState | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      if (document.visibilityState === "hidden") { timer = setTimeout(poll, 2000); return; }
      const next = await pollInstance(browserReader, instanceOf(traces));
      if (!active) return;
      if (last?.state === "running" && ended(last, next)) onEnd.current();
      last = next;
      setState(next);
      timer = setTimeout(() => void poll(), 2000);
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [traces]);
  return state;
}

// The mode. running comes from the poll of the page.
export function History({ traces, data, running }: { traces: string; data: InstanceSummary; running: InstanceState | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  return <HistoryList traces={traces} data={data} running={running} now={now} />;
}

const TONE_TEXT: Record<string, string> = { ok: "text-ok", bad: "text-bad", warn: "text-warn", new: "text-new", faint: "text-faint" };

// The list. running comes from the poll. The capture that runs shows once: as the first row, not as a done row.
export function HistoryList({ traces, data, running, now }: { traces: string; data: InstanceSummary; running: InstanceState | null; now: number }) {
  const [filter, setFilter] = useState("all");
  const live = running?.state === "running" ? running : null;
  const rows = historyRows(data, live?.dir ?? null);
  const toReview = rows.filter((row) => row.toReview);
  const shown = filter === "review" ? toReview : rows;
  return (
    <section aria-labelledby="history" data-history>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 id="history" className="text-[15px] font-semibold">History</h2>
          <p className="mt-0.5 text-muted-foreground">Every capture, newest first, with its result and the files it changed in the handbook</p>
        </div>
        <Filter value={filter} onChange={setFilter} options={[{ value: "all", label: "All", count: rows.length }, { value: "review", label: "To review", count: toReview.length, ...(toReview.length ? { tone: "warn" as const } : {}) }]} />
      </div>
      <Rows data={{ "data-history-rows": "" }}>
        {live && filter === "all" && (
          <Row data={{ "data-running": live.dir }} dot="running" title={<span className="font-mono text-[12px]">{live.session}</span>}
            open={() => go({ screen: "capture", instance: traces, dir: live.dir, piece: null, step: null })}
            meta={<span aria-live="polite">{progressText(live, now)}</span>} middle="running" when={day(live.startedAt)} />
        )}
        {!data.exists || (!shown.length && !(live && filter === "all")) ? <Empty>{filter === "review" ? "No proposal to review." : "No capture yet. Capture a session in Sessions."}</Empty>
          : shown.map((row) => <HistoryItem key={row.capture.dir} traces={traces} row={row} />)}
      </Rows>
    </section>
  );
}

// One capture: the title of the session, the result word with the files it changed, the count of files, the day.
// A click opens the capture page; a proposal to review opens its step 2.
export function HistoryItem({ traces, row }: { traces: string; row: HistoryRow }) {
  const { session, capture, result, files } = row;
  const dot = result.tone === "new" ? "new" : result.tone === "ok" ? "done" : result.tone === "bad" ? "failed" : result.tone === "warn" ? "running" : "none";
  return (
    <Row data={{ "data-history-row": capture.dir, "data-result": result.word }}
      dot={dot} title={session.name ?? session.session} titleHint={session.session}
      open={() => go({ screen: "capture", instance: traces, dir: capture.dir, piece: null, step: null })}
      meta={<><span className={cn(TONE_TEXT[result.tone])}>{result.word}</span>{files.length > 0 && <span className="ml-2 font-mono text-[12px]" title={files.join("\n")}>{files.join(", ")}</span>}</>}
      middle={files.length ? `${files.length} ${files.length === 1 ? "file" : "files"}` : capture.pieces === null ? "" : `${capture.pieces} ${capture.pieces === 1 ? "piece" : "pieces"}, no file`}
      when={day(capture.startedAt)} />
  );
}
