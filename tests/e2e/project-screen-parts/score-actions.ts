// A search for the same file cannot earn points. Overlapping fixes cannot earn the same points twice.
// Repeated i1 ids, a session start that named a file, closed problems and long ids must keep their identity.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "./context.js";
export default async function (ctx: Ctx) {
  ctx.section("What to do next");
  const copy = ctx.v6Store();
  const write = (file:string, value:unknown) => writeFileSync(join(copy.dir, file), JSON.stringify(value));
  const report = JSON.parse(readFileSync(join(ctx.health, ctx.key, "report.json"), "utf8"));
  report.project.root = copy.root;
  report.recurring = null;
  const [first, second] = report.sessions.list;
  report.sessions.list = [first,second];
  const file = (path:string, state:string, kind="none") => ({kind:"file",path,state,knownFrom:{kind,path:kind === "start" ? "index.md" : null}});
  const a = "a.md", b = "b.md", c = "c.md", d = "d.md";
  const lists = [[file(a,"no_path","start"), file(b,"no_path"), file(c,"no_path"), file(d,"no_path"), file(a,"search")], [file(a,"no_path"), file("e.md","path")]];
  report.needs.sessions = report.sessions.list.map((s:{sessionId:string},i:number) => ({sessionId:s.sessionId,intents:[{intentId:"i1",from:1,to:2,needs:lists[i]}]}));
  report.score.sessions = report.sessions.list.map((s:{sessionId:string},i:number) => ({sessionId:s.sessionId,score:i ? 75 : 50,intentScores:[{
    intentId:"i1",from:1,to:2,score:i ? 75 : 50,found:{found:i,counted:i ? 2 : 5,score:i ? 50 : 0},cheap:{score:null,neededTokens:0,readTokens:0},missing:{score:100,count:0}}]}));
  report.score.project = {score:63,label:"mixed",scoredIntents:2,scoredSessions:2,found:25,cheap:null,missing:100};
  const paths = [a,b,"extra/"+"p".repeat(579 - "report:root:a.md,b.md,extra/.md".length)+".md"];
  const fixes = [paths,[b,c],["only-search.md"],[d],["settled.md"]].map((files,i) => ({id:`x${i}`,kind:i ? "no-route" : "root",files,
    target:"CLAUDE.md",text:`Link ${files[0]} from the index.`,needs:files.length}));
  const ids = fixes.map(f => `report:${f.kind}:${f.files.join(",")}`);
  report.fixes.list = fixes;
  write("settings.json",{root:copy.root});
  write("report.json",report);
  write("screen-state.json",{dismissed:{[ids[3]!]: "2026-01-01"},applied:[{id:ids[4],kind:"report",at:"2026-01-01",title:"A previous fix",files:["settled.md"]}]});
  const data = (await ctx.post("screen",{project:copy.key})).body;
  const html = ctx.draw(data,{tab:"score"});
  const words = ctx.text(html);
  ctx.check("Only unlinked needs earn points, with the overlap counted once", words.includes("Up to 22 points after Check again, if the fix links these files.") &&
    words.includes("Up to 5 more points after Check again, if the fix links these files.") && (words.match(/Up to /g) ?? []).length === 2,
    "Goals before: (0/5 + 1)/2, (1/2 + 1)/2. After the first link: 2/5 and 2/2 found. After the next: 3/5 and 2/2. Score 63 to 85 to 90.");
  const {parseRoute} = await ctx.load("/src/common.tsx");
  const links = [...html.matchAll(/href="([^"]+)"[^>]*>Open problem</g)].map(m => parseRoute(m[1]).open);
  ctx.check("Three actions in order, one filled button, with settled problems left out", JSON.stringify(links) === JSON.stringify(ids.slice(0,3)) &&
    data.problems.fixed.some((p:{id:string}) => p.id === ids[4]) && data.problems.dismissed.some((p:{id:string}) => p.id === ids[3]) &&
    (html.match(/class="ps-btn" href="[^"]+problems/g) ?? []).length === 1);
  const route = parseRoute(/href="([^"]+)"[^>]*>Open problem</.exec(html)?.[1] ?? "");
  ctx.check("Reload opens the full long problem id", ids[0]!.length === 579 && route.open === ids[0] &&
    ctx.draw(data,route).includes("Ask an agent for a fix"), `${ids[0]!.length} characters`);
  const evidence = ctx.text(ctx.draw(data,{tab:"score",part:"found",session:first.sessionId,goal:"i1"}));
  ctx.check("The historical start and search stay visible beside the current file evidence", evidence.includes("index.md named it in this session. No start file leads to it in the files now.") &&
    evidence.includes("The agent searched for it.") && evidence.includes("Hard to find (3)"));

  // The same file holds two rules. A correction belongs only to the exact line it quotes.
  cpSync(join(ctx.health,ctx.key,"rule-check"), join(copy.dir,"rule-check"), {recursive:true});
  report.needs.sessions[0].intents[0].needs.push({kind:"missing", quote:"Please use uv run", savedPath:"CLAUDE.md", savedQuote:"- Run Python with uv run."});
  report.score.sessions[0].intentScores[0].missing = {score:50,count:1};
  report.score.sessions[0].intentScores[0].score = report.score.sessions[0].score = 25;
  report.score.project.score = 50;
  write("report.json",report);
  const rules = (await ctx.post("screen",{project:copy.key})).body;
  const detail = ctx.draw(rules,{tab:"score",part:"missing",session:first.sessionId,goal:"i1"});
  const correction = detail.match(/<li>Please use uv run([\s\S]*?)<\/li>/)?.[1] ?? "";
  ctx.check("A correction links only to its quoted rule. The other rule stays under Related problems", correction.includes("rule%3ACLAUDE.md%3A3") &&
    !correction.includes("rule%3ACLAUDE.md%3A4") && /Related problems<\/strong><p><a href="[^"]+rule%3ACLAUDE.md%3A4/.test(detail));
}
