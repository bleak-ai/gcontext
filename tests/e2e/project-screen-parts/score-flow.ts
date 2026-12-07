// A file edit alone must not change the saved score. Check again must use the same sessions,
// show the measured gain and advance the action. Older methods and later sessions must not claim a file-only gain.
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import type { Ctx } from "./context.js";
export default async function (ctx: Ctx) {
  ctx.section("A link, then Check again");
  const copy = ctx.v6Store();
  const transcripts = (root:string) => join(ctx.run,"home",".claude","projects",root.replace(/[^A-Za-z0-9]/g,"-"));
  mkdirSync(transcripts(copy.root),{recursive:true});
  for (const name of readdirSync(transcripts(ctx.project))) {
    if (!name.endsWith(".jsonl")) continue;
    const records = readFileSync(join(transcripts(ctx.project),name),"utf8").replaceAll(ctx.project,copy.root);
    writeFileSync(join(transcripts(copy.root),name),records);
  }
  writeFileSync(join(copy.dir,"settings.json"),JSON.stringify({root:copy.root,ignore:[],intentsModel:"sonnet"}));
  const answer = (task:string,result:unknown) => writeFileSync(join(ctx.answers,task+".json"),JSON.stringify({result,total_cost_usd:0}));
  answer("needs-check",{checks:[{correction:"c1",found:false,kind:"rule"}]});
  answer("intent-groups",{groups:[{label:"Run the pipeline",members:[1,2]}, {label:"Choose sources",members:[3]}]});
  answer("duplicates",{facts:[]});
  const index = join(copy.root,"docs","index.md");
  writeFileSync(index,"# Docs\n");
  const screen = async () => (await ctx.post("screen",{project:copy.key})).body;
  const checkAgain = async () => {
    const job = await ctx.post("screen-check",{project:copy.key,confirmed:true});
    const result = await ctx.waitJob(copy.key);
    ctx.check("Check again finished on the temporary project", job.status === 200 && result?.state === "done", result?.error ?? result?.state);
  };
  await checkAgain();
  const before = await screen();
  const {parseRoute} = await ctx.load("/src/common.tsx");
  const page = (data:unknown) => ctx.draw(data,{tab:"score"});
  const first = (html:string) => parseRoute(/href="([^"]+)"[^>]*>Open problem</.exec(html)?.[1] ?? "").open;
  const id = first(page(before));
  const action = before.score.actions[0];
  const problem = before.problems.open.find((row:{id:string}) => row.id === id);
  ctx.check("Open the recommended problem for the missing link", action?.points > 0 && id === action.id && problem?.fix.files.includes("docs/run.md") &&
    ctx.draw(before,{tab:"problems",open:id}).includes("Ask an agent for a fix"), `score ${before.score.value}, up to ${action?.points}`);
  writeFileSync(index,"# Docs\n\n- [Run the pipeline](run.md)\n");
  ctx.check("Writing the link keeps the last checked score", (await screen()).score.value === before.score.value);
  const historyPath = join(copy.dir,"history.json");
  const history = JSON.parse(readFileSync(historyPath,"utf8"));
  history.push({...history.at(-1),goalMethod:"other-method",goalScore:99});
  writeFileSync(historyPath,JSON.stringify(history));
  await checkAgain();
  const after = await screen();
  const words = ctx.text(page(after));
  ctx.check("The measured gain equals the estimate, with the next open action", after.score.value === before.score.value + action?.points &&
    words.includes(`Up ${action.points} points since `) && words.includes("The files changed. No later session has used them yet.") &&
    !!first(page(after)) && first(page(after)) !== id, `${before.score.value} to ${after.score.value}, next: ${first(page(after))}`);
  await checkAgain();
  ctx.check("Checking the same files again gives the same score", ctx.text(page(await screen())).includes("Same score as "));
  writeFileSync(index,"# Docs\n");
  await checkAgain();
  const down = ctx.text(page(await screen()));
  ctx.check("Removing the link from the index shows the measured drop",down.includes(`Down ${action.points} points since `));
  const empty = ctx.v6Store();
  writeFileSync(join(empty.dir,"settings.json"),JSON.stringify({root:empty.root}));
  const last = JSON.parse(readFileSync(join(copy.dir,"report.json"),"utf8"));
  last.project.root = empty.root;
  for (const session of last.needs.sessions) {
    for (const goal of session.intents) goal.needs = [];
  }
  const {score} = await import(pathToFileURL(join(ctx.repo,"health/src/score.mjs")).href);
  last.score = score(last);
  writeFileSync(join(empty.dir,"report.json"),JSON.stringify(last));
  const noScore = page((await ctx.post("screen",{project:empty.key})).body);
  ctx.check("A completed check with no measured goal keeps the names and reasons folded",
    noScore.includes("<details><summary>Goals without a score (3)</summary>") && noScore.includes("Know how to run the pipeline") &&
    noScore.includes("Needed no project context"));
  const settings = {root:copy.root,intentsModel:"haiku",ignore:[]};
  writeFileSync(join(copy.dir,"settings.json"),JSON.stringify(settings));
  for (const id of ["waiting-a","waiting-b"]) writeFileSync(join(transcripts(copy.root),id+".jsonl"),"");
  const waiting = ctx.text(page(await screen()));
  ctx.check("The cost names the configured analysis model and the waiting sessions",waiting.includes("Reads 2 new sessions with the model (Haiku)."));
}
