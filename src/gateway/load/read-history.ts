import type { LoadRecord, LoadView } from "./contract.js";

export type ReadPeriod = "current" | "earlier" | "before";
export interface ReadFile {
  path: string;
  period: ReadPeriod;
  records: Record<ReadPeriod, LoadRecord[]>;
}
export interface ReadGroup { period: ReadPeriod; files: ReadFile[] }

// Keep each path once, in its most recent period. Retain its other ranges for inspection.
export function readHistory(view: LoadView): ReadGroup[] {
  const periods: ReadPeriod[] = ["current", "earlier", "before"];
  const files = new Map<string, ReadFile>();
  const reads = view.records.filter(record => record.kind === "read");
  const periodOf = (record: LoadRecord): ReadPeriod => record.epoch !== view.epoch ? "before"
    : record.turn === view.turn ? "current" : "earlier";
  for (const record of reads) {
    const period = periodOf(record);
    let file = files.get(record.path);
    if (!file) {
      file = { path: record.path, period, records: { current: [], earlier: [], before: [] } };
      files.set(record.path, file);
    }
    file.records[period].push(record);
  }
  for (const file of files.values()) file.period = periods.find(period => file.records[period].length > 0)!;
  return periods.map(period => {
    const shown = new Set<string>();
    const ordered: ReadFile[] = [];
    // Current reads keep their first observed order. History puts recent reads first.
    for (const record of period === "current" ? reads : [...reads].reverse()) {
      const file = files.get(record.path)!;
      if (periodOf(record) !== period || file.period !== period || shown.has(file.path)) continue;
      shown.add(file.path);
      ordered.push(file);
    }
    return { period, files: ordered };
  });
}
