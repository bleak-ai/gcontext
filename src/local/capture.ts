import { readSettings } from "../gateway/state/settings.js";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { json, type Project, record, registration, safe, save, sha, walk } from "./registry.js";
import { authStatus, type Install, receipt } from "./install.js";
import { endedPackage, type End, type Part } from "./events.js";
import { loginRunner, RunnerFailure } from "../models/local-login.js";
import { withRunner } from "../models/runner.js";
import { writePackage } from "../readers/package/write.js";
import { inboxFolder } from "../readers/package/inbox.js";
import { listInbox } from "../readers/inbox.js";
import { inspectSource } from "../readers/capture-selection.js";
import { firstIndexBlock } from "../gateway/facts/preparation.js";
import { build } from "../gateway/facts/build.js";
import { acceptByItself, additionLink, captureId, captureSession } from "../gateway/capture-flow.js";
import { captureRecords, recordCapture } from "../gateway/edit/changes.js";
import { existingInstance } from "../gateway/state/paths.js";
import { proposalLines } from "../gateway/proposal/proposal.js";
import { splitPassages } from "./passages.js";
import { passages } from "../gateway/review/evidence.js";
import { SECRET } from "../gateway/proposal/secret.js";
import { messages } from "./messages.js";
import { CaptureProblem } from "./problem.js";
const say = messages(new URL("./messages.md", import.meta.url));
export type Receipt = {
  id: string;
  host: string;
  session: string;
  title: string;
  time: string;
  capture: string;
  change?: string;
  file?: string;
  sentence?: string;
  items: {
    file: string;
    sentence: string;
    quote?: string;
    origin?: string;
    reason: string;
    action?: "removed" | "replaced";
  }[];
  left: string[];
  tokens?: number;
  probe?: boolean;
  error?: string;
};
export function captureSettings(p: Project) {
  const settings = readSettings(p.name);
  if (
    settings.capture !== "two-calls" || settings.factIndex !== "code" ||
    settings.handbook !== join(p.project, "handbook") || !settings.exclude.includes("references/") ||
    !settings.exclude.includes("rules.md")
  ) {
    throw Error(
      say("restore-the-registered-handbook-path-capture-settings-and-file-exclusions", {
        join: join(registration(p.project), "project.json"),
      }),
    );
  }
}
const skippedCommands = new Set(readFileSync(new URL("./skipped-commands.md", import.meta.url), "utf8").trim().split(/\s+/));
function skippedCommand(text: string) {
  if (skippedCommands.has(text.trim())) return true;
  const tags = /<(command-name|command-message|command-args)>([^<>]*)<\/\1>/g;
  let named = false;
  for (const match of text.matchAll(tags)) {
    const value = match[2]!.trim();
    if (match[1] === "command-args") {
      if (value) return false;
    } else {
      const command = match[1] === "command-message" && /^[\w:-]+$/.test(value) ? "/" + value : value;
      if (!skippedCommands.has(command)) return false;
      named = true;
    }
  }
  return named && !text.replace(tags, "").trim();
}

export async function captureEnd(p: Project, e: End, parts: Part[], maxCalls = Infinity): Promise<Receipt> {
  captureSettings(p);
  const state = registration(p.project), file = safe(join(state, "results"), e.id + ".json");
  if (existsSync(file)) return json<Receipt>(file);
  const original = parts;
  const pack = endedPackage(p, e, parts), title = pack.title;
  const savePackage = (source: Part[]) => writePackage(inboxFolder(p.name), { ...pack, parts: source });
  const people = parts.filter(part => part.kind === "user");
  if (people.length && people.every(part => skippedCommand(part.text))) {
    await savePackage(parts);
    const result: Receipt = { id: e.id, host: e.host, session: e.session, title, time: e.time, capture: e.id, items: [], left: [] };
    record(file, result);
    return result;
  }
  const { memoryPlan, memoryUpdate } = await import("./memory.js");
  const planFile = join(state, "observations", e.id + ".json");
  const notes = existsSync(planFile)
    ? json<ReturnType<typeof memoryPlan>>(planFile)
    : memoryPlan(p);
  if (notes) {
    record(planFile, notes);
    parts = [...parts, ...notes.parts];
  }
  const memory = notes && memoryUpdate(p.project, notes);
  const duplicates: string[] = [];
  const inputPlan = safe(join(state, "inputs"), e.id + ".json");
  if (existsSync(inputPlan)) {
    const saved = json<{ parts: Part[]; duplicates: string[] }>(inputPlan);
    parts = saved.parts;
    duplicates.push(...saved.duplicates);
  } else {
    const book = join(p.project, "handbook"), current = new Map<string, string>();
    for (
      const path of walk(book, (k) => k === "references" || k === "rules.md" || k.startsWith(".")).filter((k) =>
        k.endsWith(".md")
      )
    ) {
      for (const row of splitPassages(path, readFileSync(safe(book, path), "utf8"))) {
        current.set(row.text.replace(/^[-*] /, "").trim(), path);
      }
    }

    parts = parts.filter((part) => {
      const dest = current.get(part.text.trim());
      if (!dest) return true;
      duplicates.push(say("already-in", { dest, text: part.text }));
      return false;
    });
    record(inputPlan, { parts, duplicates });
  }
  if (!parts.length) {
    if (original.length) await savePackage(original);
    const r: Receipt = {
      id: e.id,
      host: e.host,
      session: e.session,
      title: SECRET.test(title) ? "Session" : title,
      time: e.time,
      capture: e.id,
      items: [],
      left: [...new Set([...duplicates, ...notes?.left ?? []])].filter((s) => !SECRET.test(s)),
    };
    if (memory && notes) {
      const path = "references/memory-review.md", target = safe(join(p.project, "handbook"), path);
      const { withLock } = await import("../gateway/state/lock.js");
      await withLock(existingInstance(p.name).lock, async () => {
        if (!captureRecords(p.name).some((c) => c.capture === e.id)) {
          if ((existsSync(target) ? readFileSync(target, "utf8") : null) !== memory.before) {
            throw Error(say("memory-review-changed-before-capture"));
          }
          await recordCapture(p.name, e.id, title, [path], async () => {
            save(target, memory.after);
            return { written: [path], removed: [] };
          });
        }
      });
      r.change = captureRecords(p.name).find((c) => c.capture === e.id)?.id;
      r.file = path;
      r.sentence = notes.reviews[0]!.incoming;
      r.items = notes.reviews.map((note) => ({
        file: path,
        sentence: note.incoming,
        quote: note.incoming,
        origin: note.note,
        reason: say("the-note-differs-from", { file: note.file }),
      }));
    }
    if (notes) record(join(state, "memory.json"), notes.next);
    record(file, r);
    return r;
  }
  const meter = safe(join(state, "usage"), e.id + ".json");
  const inst = json<Install>(receipt()),
    usage: (number | null)[] = existsSync(meter) ? json<(number | null)[]>(meter) : [];
  const host = e.host;
  let failure: unknown;
  const runner = loginRunner(e.host, inst, (n) => {
    usage[usage.length - 1] = n ?? null;
    record(meter, usage);
  }, () => {
    if (failure || usage.length >= maxCalls) throw failure ?? new RunnerFailure("CAPTURE");
    usage.push(null);
    record(meter, usage);
  });
  const guarded = (req: Parameters<typeof runner.runSync>[0]) => {
    try {
      return runner.runSync(req);
    } catch (e) {
      const code = authStatus(host, inst) === false ? "sign-in"
        : e instanceof RunnerFailure && ["LIMIT", "TIMEOUT"].includes(e.code) ? "no-answer" : "other";
      failure = new CaptureProblem(code, e instanceof RunnerFailure && e.raw ? e.raw : String(e));
      throw failure;
    }
  };
  return withRunner({ ...runner, runSync: guarded, run: async (req) => guarded(req) }, async () => {
    await savePackage(parts);
    if (firstIndexBlock(p.name)) await build(p.name);
    const row = (await listInbox(p.name)).rows.find((r) => r.session === e.id);
    if (!row) throw Error(say("session-package-is-unavailable"));
    const traces = join(existingInstance(p.name).traces, e.id);
    let dir = existsSync(traces)
      ? readdirSync(traces).sort().reverse().map((n) => join(traces, n)).find((d) =>
        ["accepted", "proposed", "no-change"].includes(additionLink(d)?.status ?? "")
      )
      : undefined;
    if (!dir) {
      const { view } = await inspectSource({ instance: p.name, input: row.input, path: row.path });
      const result = await captureSession({
        instance: p.name,
        input: row.input,
        path: row.path,
        revision: view.revision,
      });
      if (failure) throw failure;
      if (result.error || !result.dir) throw Error(result.error || say("capture-did-not-finish"));
      dir = result.dir;
    }
    const status = additionLink(dir), id = captureId(p.name, dir);
    if (!["accepted", "proposed", "no-change"].includes(status?.status ?? "")) {
      throw Error(
        status?.error || say("capture-did-not-finish"),
      );
    }
    const units = json<
      {
        pieces: { id: string; text: string; line?: string; from?: unknown[] }[];
        lines?: { keep: { id: string; text: string }[]; ban: { id: string; text: string }[] };
        discards?: { what: string; line?: string; reason?: string }[];
      }
    >(join(dir, "units.json"));
    const items: Receipt["items"] = [];
    const pieces = proposalLines(p.name, join(dir, "addition"));
    const left = [
      ...new Set([
        ...duplicates,
        ...pieces.filter((piece) => !piece.operations.some((op) => op.applied)).map((piece) =>
          (units.pieces.find((u) => u.id === piece.id)?.text ?? piece.id) + " (" +
          (piece.summary ?? piece.errors.join(" ")) + ")"
        ),
        ...(notes?.left ?? []),
        ...(units.discards ?? []).map((d) =>
          d.what + " (" + (d.reason || units.lines?.ban.find((r) => r.id === d.line)?.text || d.line ||
            say("left-out")) +
          ")"
        ),
      ]),
    ];
    if (SECRET.test(JSON.stringify(left))) throw new CaptureProblem("secret", say("capture-evidence-contains-sensitive-material"));
    if (status?.status !== "no-change") {
      const proposed = json<{ changed: string[] }>(join(dir, "addition/status.json"));
      const ops = pieces.flatMap((piece) => piece.operations.map((op) => ({ ...op, piece: piece.id }))).filter((op) =>
        op.applied && op.file
      );
      const written = passages(p.name, dir).map((item) => ({
        ...item,
        action: ops.some((op) =>
            op.file === item.file && item.pieceIds.includes(op.piece) && ["update", "supersede"].includes(op.op)
          )
          ? "replaced" as const
          : undefined,
      }));
      const removed = ops.filter((op) =>
        op.old && !op.lines.length
      ).map((op) => ({
        file: op.file!,
        text: op.old!,
        pieceIds: [op.piece],
        action: "removed" as const,
      }));
      for (const piece of [...written, ...removed]) {
        const unit = units.pieces.find((u) => piece.pieceIds.includes(u.id));
        const quoted = (unit?.from ?? []).flatMap((q) =>
          typeof q === "string" ? [q] : q && typeof q === "object" && "quote" in q ? [String(q.quote)] : []
        );
        const quote = quoted.find((q) => parts.some((part) => part.text.includes(q))) ??
          (unit && parts.find((part) => part.text.includes(unit.text)) ? unit.text : undefined);
        const sentence = piece.text.split("\n").map((s) => s.trim().replace(/^[-*]\s+/, "")).find((s) =>
          s && !s.startsWith("#") && !s.startsWith("[")
        );
        if (!sentence) continue;
        if (!quote) throw Error(say("missing-original-sentence-for", { file: piece.file }));
        items.push({
          file: piece.file,
          sentence,
          action: piece.action,
          quote,
          origin: parts.find((part) => part.text.includes(quote))?.origin,
          reason: units.lines?.keep.find((r) => r.id === unit?.line)?.text ?? unit?.line ??
            say("kept-by-the-handbook-rules"),
        });
      }
      if (proposed.changed.length && !items.length) throw Error(say("no-verified-sentence-in-the-proposed-change"));
      if (SECRET.test(JSON.stringify(items))) throw new CaptureProblem("secret", say("capture-evidence-contains-sensitive-material"));
      if (status?.status === "proposed") await acceptByItself(p.name, dir, memory);
    }
    if (status?.status === "no-change" && memory && !captureRecords(p.name).some((c) => c.capture === id)) {
      const { withLock } = await import("../gateway/state/lock.js");
      const { applyMemoryReview } = await import("../gateway/capture-flow.js");
      await withLock(
        existingInstance(p.name).lock,
        () => applyMemoryReview(p.name, dir!, memory, async () => ({ written: [], removed: [], leftOut: [] }), []),
      );
    }
    if (memory && notes) {
      for (const review of notes.reviews) {
        items.push({
          file: "references/memory-review.md",
          sentence: review.incoming,
          quote: review.incoming,
          origin: review.note,
          reason: say("the-note-differs-from-the-earlier-guidance-stays-in-place", { file: review.file }),
        });
      }
    }
    const change = captureRecords(p.name).find((c) => c.capture === id);
    const main = items.find((i) => !i.file.endsWith("index.md")) ?? items[0];
    const out: Receipt = {
      id: e.id,
      session: e.session,
      host: e.host,
      title: SECRET.test(title) ? "Session" : title,
      time: e.time,
      capture: id,
      change: change?.id,
      file: main?.file,
      sentence: main?.sentence,
      items,
      left,
    };
    if (usage.length && usage.every((n) => n !== null)) out.tokens = usage.reduce<number>((sum, n) => sum + n!, 0);
    if (SECRET.test(JSON.stringify(out))) throw new CaptureProblem("secret", say("capture-evidence-contains-sensitive-material"));
    if (notes) record(join(state, "memory.json"), notes.next);
    record(file, out);
    return out;
  });
}
