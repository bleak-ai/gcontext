import { useMemo } from "react";
import type { HandbookFile } from "../../server/contract.js";
import { plural } from "../common.tsx";
import { longDate, PendingDot, titleOf } from "./shared.tsx";
import type { BuiltInDisplay, DisplayProps } from "./types.ts";

// The Recent display: the files by the day of their last change, newest first.
function RecentDisplay({ files, openFile }: DisplayProps) {
  const days = useMemo(() => {
    const byDay = new Map<string, HandbookFile[]>();
    for (const file of [...files].sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path))) byDay.set(file.date, [...(byDay.get(file.date) ?? []), file]);
    return [...byDay];
  }, [files]);
  return <div data-display-recent>
    {days.map(([date, list]) => <section key={date} className="grid grid-cols-1 gap-x-5 gap-y-1 border-t border-line py-3.5 sm:grid-cols-[110px_1fr]">
      <h3 className="text-[13px] font-medium text-muted-foreground tabular-nums">{longDate(date)}<br /><span className="font-normal text-faint">{plural(list.length, "file", "files")}</span></h3>
      <ul className="min-w-0">
        {list.map((file) => <li key={file.path}>
          <button type="button" data-display-file={file.path} onClick={() => openFile(file.path)}
            className="flex w-full min-w-0 cursor-pointer items-baseline gap-2.5 rounded-[5px] px-1.5 py-1 text-left hover:bg-card">
            <span className="font-medium whitespace-nowrap">{titleOf(file)}</span>
            <PendingDot count={file.pending.length} />
            <span className="min-w-0 truncate font-mono text-[12px] text-faint">{file.path}</span>
          </button>
        </li>)}
      </ul>
    </section>)}
  </div>;
}

export const recent: BuiltInDisplay = {
  id: "recent", name: "Recent", short: "By day of last change",
  about: "Files by the day of their last change, newest first. Shows what the sessions touched.",
  preview: <svg viewBox="0 0 120 64" preserveAspectRatio="none" aria-hidden="true">
    <g fill="currentColor"><rect x="8" y="10" width="18" height="4" rx="2" opacity=".4" /><rect x="34" y="10" width="60" height="4" rx="2" opacity=".75" /><rect x="34" y="18" width="44" height="4" rx="2" opacity=".75" />
      <rect x="8" y="34" width="18" height="4" rx="2" opacity=".4" /><rect x="34" y="34" width="52" height="4" rx="2" opacity=".75" /><rect x="34" y="42" width="66" height="4" rx="2" opacity=".75" /></g>
  </svg>,
  Component: RecentDisplay,
};
