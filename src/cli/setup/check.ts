import { existsSync, lstatSync, readFileSync, unlinkSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { captureSettings } from "../../local/capture.js";
import { build } from "../../gateway/facts/build.js";
import { similarity } from "../../gateway/facts/embeddings.js";
import { SECRET } from "../../gateway/proposal/secret.js";
import { Fault } from "../../local/messages.js";
import { splitPassages } from "../../local/passages.js";
import { info, json, type Project, record, registration, safe, save, sha, walk } from "../../local/registry.js";
import { counts, escapeCell, type Document, type Files, label, number, rules, scan, source, words } from "./files.js";
import { say } from "./connect.js";
import { unmade } from "./preset.js";

type Row = { doc: Document; kind: string; pages: string[]; note: string };
const report = "references/setup-report.md";
const copyKey = (r: Row) => "references/originals/" + r.doc.path;
const copyable = (r: Row) => !r.doc.note && r.kind !== "stays";
const page = (key: string) =>
  key.endsWith(".md") && !key.startsWith("references/") && !["index.md", "rules.md"].includes(basename(key));
const list = (items: string[]) => items.length ? items.map((s) => "- " + s).join("\n") : "None.";
export function pathList(paths: string[], budget = 12000) {
  const shown = paths.slice(0, 8).map((p) => "`" + p + "`");
  while (shown.length && shown.join(", ").length + 30 > budget) shown.pop();
  if (shown.length < paths.length) shown.push("and " + number(paths.length - shown.length) + " more");
  return shown.join(", ");
}
export const pagesOf = (book: string) => walk(book, (k) => k === "references").filter(page);
function links(file: string, text: string) {
  return [...text.matchAll(/\]\((?:<([^>]+)>|([^ )]+))(?:\s+"[^"]*")?\)/g)].flatMap((m) => {
    const url = (m[1] ?? m[2]!).split("#")[0];
    if (!url || /^(?:[a-z]+:|\/\/)/i.test(url)) return [];
    try {
      return [resolve(dirname(file), decodeURIComponent(url))];
    } catch {
      return [resolve(dirname(file), url)];
    }
  });
}
function rowsOf(files: Files, upper: string, problems: string[]) {
  const rows: Row[] = [];
  const table = upper.split("## Where each document went")[1]?.split(/^## /m)[0] ?? "";
  const lines = table.trim().split("\n");
  if (
    !/^\|(?:\s*:?-{3,}:?\s*\|){4}$/.test(lines[1] ?? "") ||
    !/^\|\s*Document\s*\|\s*Kind\s*\|\s*Now in\s*\|\s*Note\s*\|$/.test(lines[0] ?? "")
  ) {
    problems.push(report + ": " + say("setup-fix-columns"));
  }
  for (const line of lines.slice(2).filter((s) => s.trim())) {
    const cells = line.trim().slice(1, -1).split(/(?<!\\)\|/).map((s) => s.trim().replaceAll("\\|", "|"));
    if (cells.length !== 4 || !/^\|.*\|$/.test(line.trim())) {
      problems.push(report + ": " + say("setup-fix-cells", { row: line.slice(0, 120) }));
      continue;
    }
    const [name, kind, now, note] = cells as [string, string, string, string];
    const doc = files.docs.find((d) => label(d) === name);
    if (!doc || rows.some((r) => r.doc === doc)) problems.push(report + ": " + say("setup-fix-extra-row") + " " + name);
    else rows.push({ doc, kind, pages: now.split(",").map((s) => s.trim()).filter(Boolean), note });
  }
  for (const d of files.docs) {
    if (!rows.some((r) => r.doc === d)) problems.push(report + ": " + say("setup-fix-missing-row") + " " + label(d));
  }
  return rows;
}
function inspect(book: string, files: Files, upper: string, owned: string[], gone: Set<Document>) {
  const problems: string[] = [];
  const rows = rowsOf(files, upper, problems).filter((r) => !gone.has(r.doc));
  const paths = walk(book);
  const pages = paths.filter((key) => page(key) && info(join(book, key))?.isFile());
  for (const r of rows) {
    const warn = (s: string) => problems.push(label(r.doc) + ": " + s);
    if (!["current", "old", "raw", "stays"].includes(r.kind)) warn(say("setup-fix-kind"));
    if (/\.html?$/i.test(r.doc.path) && r.kind !== "stays") warn(say("setup-fix-html"));
    if (r.doc.note && !["current", "stays"].includes(r.kind)) warn(say("setup-fix-memory"));
    if (!r.note) warn(say("setup-fix-note"));
    if (r.kind === "stays" && r.pages.length) warn(say("setup-fix-empty"));
    if (r.kind !== "stays" && !r.pages.length) warn(say("setup-fix-target"));
    for (const p of r.pages) {
      if (!pages.includes(p)) warn(say("setup-fix-existing", { page: p }));
      else if (["old", "raw"].includes(r.kind) && words(readFileSync(safe(book, p), "utf8")) < 100) {
        warn(say("setup-fix-length", { page: p }));
      }
    }
  }
  if (!rows.some((r) => r.kind === "current") && rows.some((r) => r.kind !== "stays")) {
    problems.push(report + ": " + say("setup-fix-current"));
  }
  if (!existsSync(join(book, "rules.md")) || !readFileSync(safe(book, "rules.md")).equals(rules(dirname(book)))) {
    save(safe(book, "rules.md"), rules(dirname(book)));
  }
  const targets = new Map<string, string[]>();
  const future = rows.filter(copyable).map(copyKey);
  for (const key of paths) {
    const file = join(book, key);
    if (key === report || key === "rules.md") continue;
    if (key.startsWith("references/")) {
      if (!owned.includes(key) && !owned.some((p) => p.startsWith(key + "/"))) {
        problems.push(key + ": " + say("setup-fix-references"));
      }
      continue;
    }
    if (!info(file)?.isFile() || !key.endsWith(".md")) continue;
    const text = readFileSync(safe(book, key), "utf8");
    if (text.includes("{{")) problems.push(key + ": " + say("setup-fix-placeholder"));
    if (basename(key) === "index.md" && /^- \(none yet\)$/m.test(text) && pages.some((p) => dirname(p) === dirname(key))) {
      problems.push(key + ": " + say("setup-fix-none"));
    }
    if (key === "index.md") {
      for (const { name } of unmade(text)) {
        if (info(join(book, name))?.isDirectory()) problems.push(key + ": " + say("setup-fix-made", { folder: name }));
      }
    }
    if (SECRET.test(text)) problems.push(key + ": " + say("setup-fix-secret"));
    targets.set(file, links(file, text));
    for (const target of targets.get(file)!) {
      const rel = relative(book, target);
      const row = rows.find((r) => !r.doc.note && resolve(book, "..", r.doc.path) === target);
      if (future.includes(rel) || rel === "references/index.md") continue;
      if (!info(target)?.isFile() || row && row.kind !== "stays") problems.push(key + ": " + say("setup-fix-link", { target: rel }));
    }
  }
  if (upper.includes("{{")) problems.push(report + ": " + say("setup-fix-placeholder"));
  if (SECRET.test(upper)) problems.push(report + ": " + say("setup-fix-secret"));
  for (const key of ["", ...paths.filter((k) => k !== "references" && !k.startsWith("references/"))]) {
    const file = join(book, key), directory = lstatSync(file).isDirectory();
    if (directory && !targets.has(join(file, "index.md"))) problems.push((key || "handbook") + ": " + say("setup-fix-index"));
    if (!key || !directory && !page(key)) continue;
    const parent = join(dirname(file), "index.md");
    if (!targets.get(parent)?.includes(directory ? join(file, "index.md") : file)) {
      problems.push(key + ": " + say("setup-fix-parent", { index: relative(book, parent) }));
    }
  }
  return { problems, rows, pages };
}
function sentences(path: string, text: string) {
  let fence = "", front = text.startsWith("---\n") || text.startsWith("---\r\n");
  const clean = text.split(/\r?\n/).map((s, i) => {
    if (front) {
      if (i && s === "---") front = false;
      return "";
    }
    const mark = /^\s*(`{3,}|~{3,})/.exec(s)?.[1];
    if (mark) {
      if (!fence) fence = mark;
      else if (mark.startsWith(fence)) fence = "";
      return "";
    }
    return fence || /^\s*(?:#|\|?\s*:?-+:?\s*\||(?:[-*+]\s+)?\[[^\]]*\]\([^)]*\)\s*$)/.test(s) ? "" : s;
  });
  return splitPassages(path, clean.join("\n")).filter((s) => words(s.text.replace(/^[-*+]\s+/, "")) >= 5).map((s) => ({
    path,
    line: s.start,
    text: s.text,
  }));
}
const MATCH = 0.80;
const sentenceText = (s: string) => s.replace(/^\s*(?:[-*+]|\d+\.)\s+/, "").replace(/\s+/g, " ").trim();
const norm = (s: string) => sentenceText(s).toLowerCase();
const details = (s: string): string[] => s.match(/`[^`]+`|\d+(?:[.,]\d+)*/g) ?? [];
function compare(p: Project, rows: Row[], pages: string[]) {
  const candidates = pages.flatMap((key) => sentences(key, readFileSync(safe(join(p.project, "handbook"), key), "utf8")));
  const exact = new Set(candidates.map((c) => norm(c.text)));
  const queries = rows.filter((r) => r.kind === "current").flatMap((r) =>
    sentences(label(r.doc), readFileSync(source(p.project, r.doc), "utf8"))
  ).filter((q) => !exact.has(norm(q.text)));
  try {
    const scores = candidates.length && queries.length
      ? similarity(candidates.map((c) => sentenceText(c.text)), queries.map((q) => sentenceText(q.text)), registration(p.project))
      : [];
    return queries.flatMap((q, i) => {
      const row = scores[i] ?? [];
      if (row.length !== candidates.length || row.some((s) => !Number.isFinite(s))) throw Error("Incomplete comparison");
      const best = row.reduce((k, v, j) => v > row[k]! ? j : k, 0);
      const closest = candidates[best];
      if (closest && row[best]! >= MATCH && details(q.text).every((v) => details(closest.text).includes(v))) return [];
      return [{ ...q, closest: closest ? closest.path + ', "' + closest.text + '"' : "None." }];
    });
  } catch {
    throw new Fault("COMPARE");
  }
}
const cut = (s: string, limit: number) => s.length <= limit ? s : s.slice(0, limit - 3) + "...";
function flaggedList(flags: ReturnType<typeof compare>, repair = false) {
  const show = (s: string) => repair ? cut(s, 300) : s;
  let output = "", previous = "";
  for (const f of repair ? flags.slice(0, 60) : flags) {
    const heading = f.path === previous ? "\n" : (output ? "\n\n" : "") + "### " + f.path + "\n\n";
    const line = SECRET.test(f.text) ? say("flag-hidden", { line: number(f.line) }) :
      "- Line " + number(f.line) + ': "' + show(f.text) + '" Closest: ' + show(f.closest);
    if (repair && output.length + heading.length + line.length > 29600) break;
    output += heading + line;
    previous = f.path;
  }
  return output || "None.";
}
export type Log = Awaited<ReturnType<typeof import("./connect.js").connect>> & { owned?: string[]; structure?: number };
export async function check(p: Project, files: Files, log: Log) {
  const dir = registration(p.project), book = join(p.project, "handbook"), dest = safe(book, report);
  let upper = existsSync(dest) ? readFileSync(dest, "utf8").split(/^## Check result$/m)[0]!.trimEnd() : "";
  const gone = new Set(files.docs.filter((d) => !info(source(p.project, d))?.isFile()));
  const missingNotes = [...gone].filter((d) => d.note).map((d) => escapeCell(label(d)));
  if (missingNotes.length) {
    const names = new Set(missingNotes);
    upper = upper.split("\n").filter((line) => !names.has(line.match(/^\|\s*((?:\\\||[^|])+)\|/)?.[1]?.trim() ?? "")).join("\n");
    files = { ...files, docs: files.docs.filter((d) => !d.note || !gone.has(d)) };
  }
  const { problems, rows, pages } = inspect(book, files, upper, log.owned ?? [], gone);
  p.checks++;
  record(join(dir, "project.json"), p);
  if (problems.length) {
    log.structure = (log.structure ?? 0) + 1;
    record(join(dir, "log.json"), log);
    if (log.structure >= 5) {
      log.structure = 0;
      record(join(dir, "log.json"), log);
      save(join(dir, "../../setup-error.txt"), ["gcontext setup check", new Date().toISOString(), ...problems].join("\n"));
      throw new Fault("CHECK_STUCK", { tries: "5", log: join(dir, "../../setup-error.txt") });
    }
    const shown = problems.slice(0, 40).map((s) => cut(s, 29700));
    while (shown.join("\n").length > 29700) shown.pop();
    const end = problems.length > shown.length ? say("more-findings", { n: number(problems.length - shown.length) }) : say("fix");
    return { fix: [...shown, end].join("\n") };
  }
  const copied: Row[] = [], keep = files.large.map((path) => path + ": " + say("keep-large")), removable: string[] = [];
  for (const d of gone) if (!d.note) keep.push(d.path + ": " + say("keep-gone"));
  for (const r of rows) {
    if (!copyable(r)) {
      if (r.kind === "stays") keep.push(label(r.doc) + ": " + r.note);
      continue;
    }
    const bytes = readFileSync(source(p.project, r.doc));
    if (SECRET.test(bytes.toString())) {
      keep.push(r.doc.path + ": " + say("keep-secret"));
      continue;
    }
    const key = copyKey(r);
    if (!log.owned?.includes(key)) {
      (log.owned ??= []).push(key);
      record(join(dir, "log.json"), log);
    }
    const target = safe(book, key);
    if (!existsSync(target) || !readFileSync(target).equals(bytes)) save(target, bytes);
    copied.push(r);
    if (
      /(?:^|\/)(?:readme[^/]*|AGENTS\.md|CLAUDE\.md|GEMINI\.md|\.cursor\/.*|\.github\/copilot-instructions\.md)$/i.test(r.doc.path)
    ) {
      keep.push(r.doc.path + ": " + say("keep-used"));
    } else removable.push(r.doc.path + ": " + r.pages.join(", "));
  }
  const owned = ["references/index.md", ...copied.map(copyKey)];
  for (const key of log.owned ?? []) if (!owned.includes(key) && info(safe(book, key))?.isFile()) unlinkSync(safe(book, key));
  // Empty directories from an earlier round also belong to setup.
  const parents = (log.owned ?? []).flatMap((key) => {
    const dirs: string[] = [];
    for (let parent = dirname(key); parent.startsWith("references/"); parent = dirname(parent)) dirs.push(parent);
    return dirs;
  });
  log.owned = [...new Set([...owned, ...parents])];
  record(join(dir, "log.json"), log);
  const lines = (current: boolean) =>
    list(
      copied.filter((r) => (r.kind === "current") === current).map((r) =>
        "[" + r.doc.path + "](originals/" + r.doc.path.split("/").map(encodeURIComponent).join("/") + "): " + r.note
      ),
    );
  save(
    safe(book, "references/index.md"),
    say("references-index", { referenceLines: lines(false), currentLines: lines(true) }) + "\n",
  );
  const flags = compare(p, rows, pages);

  if (flags.length && p.rounds < 2) {
    p.rounds++;
    record(join(dir, "project.json"), p);
    return { fix: flaggedList(flags, true) + "\n\n" + say("repair", { n: p.rounds }) };
  }
  const summary = {
    currentCount: number(rows.filter((r) => r.kind === "current" && !r.doc.note).length),
    referenceCount: number(rows.filter((r) => ["old", "raw"].includes(r.kind)).length),
    staysCount: number(rows.filter((r) => r.kind === "stays").length + files.large.length),
    flagged: number(flags.length),
  };
  const now = scan(p.project).hashes;
  const changed = Object.keys({ ...files.hashes, ...now }).filter((k) => !/^\.(claude|codex)\//.test(k) && files.hashes[k] !== now[k]);
  const original = console.log;
  try {
    console.log = () => {};
    captureSettings(p);
    await build(p.name);
  } catch (error) {
    if (/embed\.py|uv (?:failed|did not start)/i.test(String(error))) throw new Fault("COMPARE");
    throw error;
  } finally {
    console.log = original;
  }
  record(
    join(dir, "memory.json"),
    Object.fromEntries(
      files.docs.filter((d) => d.note).map(
        (d) => [d.path, splitPassages(d.path, readFileSync(source(p.project, d), "utf8")).map((s) => sha(s.text))],
      ),
    ),
  );
  save(
    dest,
    upper + "\n\n" +
      say("report-tail", {
        ...counts(files),
        ...summary,
        date: new Date().toISOString().slice(0, 10),
        currentNotes: number(rows.filter((r) => r.doc.note && r.kind === "current").length),
        flaggedList: flaggedList(flags),
        removable: list(removable),
        keep: list(keep),
      }) + "\n",
  );
  const folders = [...new Set(pages.map(dirname))].map((f) =>
    (f === "." ? "handbook" : f) + "/ (" + number(pages.filter((k) => dirname(k) === f).length) + ")"
  );
  let folderList = folders.join(", ");
  if (folderList.length > 12000) folderList = pathList(folders);
  return {
    ready: {
      ...counts(files),
      ...summary,
      pageCount: number(pages.length),
      folders: folders.length ? say("folders", { list: folderList }) : "",
      untouched: changed.length ? say("changed", { paths: pathList(changed) }) : say("untouched"),
    },
  };
}
