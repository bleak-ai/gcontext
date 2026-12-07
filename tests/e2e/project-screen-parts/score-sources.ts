// A stale map label, a summary from before goal scores, zero and no score must agree on every surface.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import type { Ctx } from "./context.js";

export default async function (ctx: Ctx) {
  ctx.section("One saved project score");
  const dir = join(ctx.health, ctx.key);
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file), "utf8"));
  const report = read("report.json"), summary = read("summary.json");
  const history = read("history.json").at(-1);
  const saved = report.score.project;
  ctx.check("Summary and history keep the goal score, label, method and sample", [summary, history].every(row =>
    row.goalScore === saved.score && row.goalLabel === saved.label && row.goalMethod === "goal-files-v1" &&
    row.scoredGoals === saved.scoredIntents && row.scoredSessions === saved.scoredSessions));
  const { ProjectsScreen } = await ctx.load("/src/simple.tsx");
  const copy = ctx.v6Store();
  const write = (file: string, value: unknown) => writeFileSync(join(copy.dir, file), JSON.stringify(value));
  write("settings.json", { root: copy.root });
  for (const [value, label, legacy] of [[65, "mixed", false], [83, "good", true], [0, "poor", true], [null, null, false]] as const) {
    write("report.json", { ...report, project: { ...report.project, root: copy.root }, score: { ...report.score, project: { ...saved, score: value, label } } });
    write("summary.json", { score: 16, label: "poor", ...(legacy ? {} : { goalScore: value, goalLabel: label }) });
    write("screen-summary.json", { score: 16, label: "poor" });
    const row = (await ctx.post("screen-projects", {})).body.projects.find((item: {key: string}) => item.key === copy.key);
    const list = renderToStaticMarkup(createElement(ProjectsScreen, {initial:{projects:[row],catalog:{dashboard:true,instances:[]}}}));
    const screen = (await ctx.post("screen", { project: copy.key })).body;
    const cache = JSON.parse(readFileSync(join(copy.dir, "screen-summary.json"), "utf8"));
    const html = ctx.draw(screen, { tab: "score" });
    const line = execFileSync(process.execPath, [join(ctx.repo, "health/bin/line.mjs"), "--plain"], { input: JSON.stringify({ cwd: copy.root }), encoding: "utf8" });
    ctx.check("Chip, Score, project list and status line agree", row?.score === value && row.label === label &&
      screen.header.score === value && screen.header.label === label && cache.score === value && cache.label === label &&
      html.includes(`data-score="${value ?? "none"}"`) && html.includes(`class="ps-score-chip" data-level="${label ?? "none"}"`) &&
      (value == null || html.includes(`data-score="${value}" data-level="${label}"`)) &&
      list.includes(`class="s-score" data-level="${label ?? "none"}"`) && ctx.text(list).includes(value == null ? "No score yet" : `Score ${value}`) &&
      ctx.text(html).includes(value == null ? "No score yet" : `Score ${value}`) &&
      line.includes(value == null ? "No score yet" : `context ${value} (${label})`), `${value ?? "No score yet"}, ${label ?? "no label"}, ${legacy ? "older" : "current"} summary`);
  }
}
