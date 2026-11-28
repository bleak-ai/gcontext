import type { LoadMode, LoadRecord, LoadView } from "../../../gateway/load/contract.js";

const MAX_ROWS = 12;
const MAX_COLUMNS = 100;
const INDEX_LINES = 80;

type Evidence = "sent" | "read" | "partial" | "earlier" | "unread" | "unknown";

interface Branch {
  name: string;
  path: string;
  children: Map<string, Branch>;
  evidence?: Evidence;
  rank: number;
}

// Never allow a file name to add terminal commands, rows, or bidi controls.
function displayText(value: string): string {
  return value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, "?");
}

function columnsFor(character: string): number {
  // A conservative width also bounds wide and emoji characters.
  return character.codePointAt(0)! >= 0x1100 ? 2 : 1;
}

export function clipStatusLine(value: string, columns: number): string {
  const characters = [...displayText(value)];
  const width = characters.reduce((total, character) => total + columnsFor(character), 0);
  if (width <= columns) return characters.join("");
  const suffix = ".".repeat(Math.min(3, columns));
  let available = columns - suffix.length;
  let result = "";
  for (const character of characters) {
    available -= columnsFor(character);
    if (available < 0) break;
    result += character;
  }
  return result + suffix;
}

function coversFile(records: LoadRecord[]): boolean {
  const total = records.at(-1)?.totalLines;
  if (total === undefined || total < 1) return false;
  let nextLine = 1;
  for (const record of [...records].sort((a, b) => a.startLine - b.startLine)) {
    if (record.startLine > nextLine) return false;
    nextLine = Math.max(nextLine, record.endLine + 1);
    if (nextLine > total) return true;
  }
  return false;
}

function evidenceFor(view: LoadView, records: LoadRecord[]): Evidence {
  if (records.length === 0) return view.uncertain ? "unknown" : "unread";
  const current = records.filter((record) => record.epoch === view.epoch);
  if (current.length === 0) return "earlier";
  const latestHash = current.at(-1)!.hash;
  const version = current.filter((record) => record.hash === latestHash);
  if (coversFile(version.filter((record) => record.kind === "read"))) return "read";
  if (coversFile(version.filter((record) => record.kind === "injected"))) return "sent";
  return "partial";
}

function rankFor(evidence: Evidence): number {
  if (evidence === "read" || evidence === "partial") return 0;
  if (evidence === "sent") return 1;
  if (evidence === "earlier") return 2;
  return 3;
}

function treeRows(view: LoadView): string[] {
  const root: Branch = { name: "", path: "", children: new Map(), rank: 3 };
  const records = new Map<string, LoadRecord[]>();
  for (const record of view.records) {
    const previous = records.get(record.path) ?? [];
    previous.push(record);
    records.set(record.path, previous);
  }
  for (const path of [...new Set(view.files)].sort()) {
    const evidence = evidenceFor(view, records.get(path) ?? []);
    const rank = rankFor(evidence);
    const parts = path.split("/");
    let branch = root;
    for (const part of parts) {
      let child = branch.children.get(part);
      if (!child) {
        child = {
          name: part,
          path: branch.path ? `${branch.path}/${part}` : part,
          children: new Map(),
          rank,
        };
        branch.children.set(part, child);
      }
      child.rank = Math.min(child.rank, rank);
      branch = child;
    }
    branch.evidence = evidence;
  }

  const rows: string[] = [];
  function visit(parent: Branch, depth: number): void {
    const children = [...parent.children.values()].sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
    });
    for (const child of children) {
      const prefix = `${"  ".repeat(depth)}|- `;
      rows.push(child.evidence
        ? `${prefix}[${child.evidence}] ${child.name}`
        : `${prefix}${child.name}/`);
      visit(child, depth + 1);
    }
  }
  visit(root, 0);
  return rows;
}

export const statusMode: LoadMode = {
  id: "status",
  select(context) {
    if (context.event.kind !== "start") return [];
    const index = context.read("index.md", 1, INDEX_LINES);
    return index ? [index] : [];
  },
  status(view, event) {
    const requested = event.columns;
    const columns = requested === undefined || !Number.isFinite(requested)
      ? 80
      : Math.max(1, Math.min(MAX_COLUMNS, Math.floor(requested)));
    const rows = treeRows(view);
    const header = `Handbook ${view.name}${view.uncertain ? " | context uncertain" : ""}`;
    const content = rows.length ? rows : ["No handbook files."];
    const available = MAX_ROWS - 1;
    const visible = content.length > available
      ? [...content.slice(0, available - 1), `... ${content.length - available + 1} more rows`]
      : content;
    return [header, ...visible].map((line) => clipStatusLine(line, columns)).join("\n");
  },
};
