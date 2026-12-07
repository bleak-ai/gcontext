// A rounded mean of bars gives the wrong score. Repeated i1 ids can open the wrong session.
// The link must survive a reload, open the first message and only offer a trace that exists.
import type { Ctx } from "./context.js";
export default async function (ctx: Ctx) {
  ctx.section("How the saved score is made");
  const data = (await ctx.post("screen", { project: ctx.key })).body;
  const { parseRoute } = await ctx.load("/src/common.tsx");
  const draw = (route: Record<string,string>) => ctx.draw(data, route);
  const page = ctx.text(draw({ tab: "score" }));
  ctx.check("The three rows account for the whole score and 100 possible points", ["Finds the file: 22 of 22 points", "Reads little: 22 of 22 points", "Has the answer: 28 of 56 points", "Most points are lost in Has the answer: 28.", "Checked by file"].every(s => page.includes(s)), "22 + 22 + 28 = 72");
  const part = draw({ tab: "score", part: "missing" });
  const links = [...part.matchAll(/href="([^"]+goal=i1[^"]*)"/g)].map(m => m[1]!.replaceAll("&amp;", "&"));
  ctx.check("Every contributing session has its own goal address", new Set(links).size === 3);
  for (const link of links) {
    const route = parseRoute(link);
    const html = draw(route);
    const session = data.score.sessions.find((s: {sessionId: string}) => s.sessionId === route.session);
    const goal = session.details.find((g: {id:string}) => g.id === route.goal);
    const trace = /href="([^"]+\/view\/[^"]+)".*?>See the trace</.exec(html)?.[1];
    ctx.check("The saved goal opens at its first message with its analysis trace", html.includes(goal.name) &&
      html.includes(`/session/${session.sessionId}?transcript=1&amp;message=${goal.from}`) && !!trace && (await ctx.get(trace)).status === 200, goal.name);
    const older = structuredClone(data);
    older.score.sessions.find((s: {sessionId: string}) => s.sessionId === route.session).trace = null;
    ctx.check("An older goal keeps its session link alone", !ctx.draw(older, route).includes("See the trace"));
  }
}
