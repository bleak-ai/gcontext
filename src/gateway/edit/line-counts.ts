// The lines that one side added and removed: each line of after that before does not hold (counted as often as it is
// there), and the other way. A cheap count, no diff program: a moved line counts as no change.
export function lineCounts(before: string | null, after: string | null): { added: number; removed: number } {
  const lines = (value: string | null) => value === null ? [] : value.split("\n").filter((line, index, all) => !(index === all.length - 1 && line === ""));
  const left = new Map<string, number>();
  for (const line of lines(before)) left.set(line, (left.get(line) ?? 0) + 1);
  let added = 0;
  for (const line of lines(after)) {
    const count = left.get(line) ?? 0;
    if (count > 0) left.set(line, count - 1); else added += 1;
  }
  return { added, removed: [...left.values()].reduce((all, count) => all + count, 0) };
}
