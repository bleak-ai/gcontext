// The Problems page (#/project/<key>/problems): every problem of the checked sessions in one table, the costly first,
// with a filter by status, a search by title, and the side panel of one row (panel.tsx). The approved prototype Main.dc.html (16 Dec
// 2026). The score and the check of the sessions are on Home (project-home.tsx); this page links there.
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Segmented } from "../page-kit.tsx";
import { PROBLEM_FILTERS, type ProblemFilter } from "../common.tsx";
import { useScreen } from "../screen/index.tsx";
import type { ProblemRow } from "../screen/types.ts";
import { ProblemPanel } from "./panel.tsx";
import { STATUS, StatusBadge, fileOf, kindName, num, sessionsOf } from "./parts.tsx";

const FILTER_NAMES: Record<ProblemFilter, string> = { open: "Open", waiting: "Fixed, waiting", held: "Confirmed", dismissed: "Dismissed", all: "All" };

// The rows of the table: the problems and the ones marked Not a problem, the costly first.
export const problemRows = (problems: { list: ProblemRow[]; dismissed: ProblemRow[] }) =>
  [...problems.list, ...problems.dismissed].sort((a, b) => b.points - a.points);
const inFilter = (row: ProblemRow, filter: ProblemFilter) => filter === "all" || STATUS[row.status].filter === filter;

export function ProblemsView() {
  const { atHandbook, data, href, place } = useScreen();
  if (!atHandbook) {
    const selected = data.problems.list.find((row) => row.id === (place.fix ?? place.open));
    return <section className="pb-older" data-score="none">
      <p>This version has no session score. The problem list comes from the current files.</p>
      <a href={href({ tab: "problems", v: undefined, open: selected?.id })}>View problems for the current files</a>
    </section>;
  }
  return <ProblemsTable />;
}

function ProblemsTable() {
  const { data, place, go, href } = useScreen();
  const rows = useMemo(() => problemRows(data.problems), [data.problems]);
  const named = rows.find((row) => row.id === (place.fix ?? place.open)) ?? null;
  // No filter in the address: Open, unless the page opened on a row of another status. It does not follow the row
  // after that: Apply or Not a problem leave the list as it is.
  const [first] = useState<ProblemFilter | null>(() => named ? STATUS[named.status].filter : null);
  const filter: ProblemFilter = place.show ?? first ?? "open";
  // The search keeps the rows whose title has the words, in the status of the filter.
  const [query, setQuery] = useState("");
  const words = query.trim().toLowerCase();
  const shown = rows.filter((row) => inFilter(row, filter) && (!words || row.title.toLowerCase().includes(words)));
  const count = (key: ProblemFilter) => rows.filter((row) => inFilter(row, key)).length;
  const score = data.problems.score;
  const home = href({ tab: undefined, open: undefined });
  const empty = !rows.length ? (score?.sessions ? "No problem in your checked sessions." : "No checked session yet. The check of your sessions is on Home.")
    : words && rows.some((row) => inFilter(row, filter)) ? `No ${filter === "all" ? "" : `${FILTER_NAMES[filter].toLowerCase()} `}problem has "${query.trim()}" in its title.`
    : `No problem is ${FILTER_NAMES[filter].toLowerCase()}.`;
  return <div className="pb" data-filter={filter}>
    <p className="pb-checkline" data-home-check="">{score?.value != null ? <>Score {score.value} of 100. </> : null}The score and the check of your sessions are on <a href={home}>Home</a>.</p>
    <div className="pb-bar-row">
      <Segmented label="Show problems" value={filter} onChange={(next) => go({ tab: "problems", show: next })}
        options={PROBLEM_FILTERS.map((key) => ({ value: key, label: <>{FILTER_NAMES[key]} <span className="pb-count">{count(key)}</span></> }))} />
      {rows.length > 0 && <label className="pb-search"><Search size={14} aria-hidden="true" /><input type="search" aria-label="Search problems" placeholder="Search problems" value={query} onChange={(event) => setQuery(event.target.value)} data-problem-search="" /></label>}
    </div>
    {shown.length ? <div className="kit-table-frame pb-frame">
      <table className="kit-table pb-table">
        <thead><tr><th scope="col">Problem</th><th scope="col">Kind</th><th scope="col">Handbook file</th><th scope="col" className="num">Sessions</th><th scope="col" className="num">Costs</th><th scope="col">Status</th></tr></thead>
        <tbody>{shown.map((row) => {
          const open = () => go({ tab: "problems", open: row.id, ...(place.show && { show: place.show }) });
          return <tr key={row.id} tabIndex={0} data-problem={row.id} data-status={row.status} aria-selected={named?.id === row.id || undefined}
            onClick={(event) => { if (!(event.target as HTMLElement).closest("a")) open(); }}
            onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); open(); } }}>
            <td className="pb-title"><a href={href({ tab: "problems", open: row.id, ...(place.show && { show: place.show }) })} tabIndex={-1}>{row.title}</a></td>
            <td className="pb-kind">{kindName(row.kind)}</td>
            <td className="pb-file">{fileOf(row) ?? <span className="pb-none">Not written</span>}</td>
            <td className="num">{sessionsOf(row).length}</td>
            <td className="num" data-points="">{num(row.points)} {num(row.points) === "1" ? "point" : "points"}</td>
            <td><StatusBadge row={row} /></td>
          </tr>;
        })}</tbody>
      </table>
      <p className="pb-foot">{shown.length} of {rows.length} {rows.length === 1 ? "problem" : "problems"}</p>
    </div> : <p className="pb-empty" data-group="none">{empty}</p>}
    {named && <ProblemPanel key={named.id} row={named} edit={place.fix === named.id} onClose={() => go({ tab: "problems", ...(place.show && { show: place.show }) })} />}
  </div>;
}
