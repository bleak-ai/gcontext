// Score: how well the agent finds what it needs in the handbook, from the sessions that a check scored. The number,
// when it was checked, three parts with a bar and one sentence each, how a goal counts, the sessions with a score,
// and "Check again" with its cost. Another version than the handbook has no score: no session used it.
import { useScreen } from "./index.tsx";
import { Btn, CardList, CheckAgain as Check, day, hm, placeName, plural } from "./kit.tsx";
import type { Goal, Problem, ProblemType, Score, ScoreNeed, ScorePart } from "./types.ts";
import "./score.css";

const Bar = ({ value }: { value: number }) => <span className="ps-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>;

export function ScoreView() {
  const { data, viewed, atHandbook, href, place } = useScreen();
  const score = data.score;
  if (!atHandbook) {
    const version = data.versions.list.find((item) => item.id === viewed);
    const inHandbook = data.versions.list.find((item) => item.id === data.versions.inHandbook && !data.versions.changed);
    const other = version?.parentId ?? inHandbook?.id ?? null;
    const otherName = data.versions.list.find((item) => item.id === other)?.name;
    return <div className="ps-score-view" data-score="none">
      <div className="ps-score-big"><span className="ps-score-none">No score yet</span></div>
      <p className="ps-now">No session has used {version?.draft ? "this draft" : "this version"}. The score comes from real sessions, so only the tests can compare it for now.
        {other && otherName && viewed && <> <a href={href({ tab: "versions", sub: "compare", a: other, b: viewed })}>Compare with {otherName}</a></>}</p>
      {score.value != null && <p className="ps-now">{inHandbook ? `The last score was ${score.value}, on ${inHandbook.name}.` : `The score of the ${placeName(data)} is ${score.value}.`}</p>}
    </div>;
  }
  if (score.value == null) return <div className="ps-score-view" data-score="none">
    <div className="ps-score-big"><span className="ps-score-none">No score yet</span></div>
    <p className="ps-now">{score.recheck.sessions === 0 ? "Work in this project with your agent. A session with at least two messages from you can be checked." : "Check your sessions to see which goals have a score."}</p>
    <Goals part="goals" />
    <CheckAgain />
  </div>;

  const scored = score.sessions.filter(s => s.score != null);
  const lost = partKeys.map(key => ({ key, points: (score.parts[key].possible ?? 0) - (score.parts[key].got ?? 0) }))
    .sort((a, b) => b.points - a.points)[0]!;
  return <div className="ps-score-view" data-score={score.value} data-level={score.label}>
    <div className="ps-score-big"><span className="ps-score-n">{score.value}</span><span>of 100 · Checked by file</span></div>
    <p className="ps-now">{score.checkedAt && <>Checked {day(score.checkedAt)} at {hm(score.checkedAt)}. </>}
      <a href={href({tab:"score", part:place.part === "goals" ? undefined : "goals"})}>{plural(score.goals,"goal")} in {plural(scored.length,"session")}</a></p>
    {score.change && <p className="ps-now">{score.change.points === 0 ? "Same score as" :
      `${score.change.points > 0 ? "Up" : "Down"} ${plural(Math.abs(score.change.points),"point")} since`} {day(score.change.at)}.
      {score.change.points !== 0 && score.change.sameSessions && " The files changed. No later session has used them yet."}</p>}
    {place.part === "goals" && <Goals part="goals" />}
    <NextActions />
    <h2 className="ps-h2">How the score is made</h2>
    <p>Each goal has 100 points, split equally between the parts we could measure for it. The score is the average of the goals.</p>
    {lost.points > 0 && <p>Most points are lost in {names[lost.key]}: {lost.points}.</p>}
    <CardList className="ps-parts">{partKeys.map(key => <Part key={key} id={key} part={score.parts[key]} />)}</CardList>
    <CheckAgain />
  </div>;
}

const names = { found: "Finds the file", cheap: "Reads little", missing: "Has the answer" };
type PartKey = keyof typeof names;
const partKeys: PartKey[] = ["found", "cheap", "missing"];

function Part({ id, part }: { id: PartKey; part: ScorePart }) {
  const { place, href, data } = useScreen();
  const open = place.part === id;
  const facts = part.facts;
  const count = data.score.sessions.flatMap(s => s.details ?? []).filter(g => g[id]?.score != null).length;
  return <div className="ps-part" data-part={id}>
    <a className="ps-part-head" aria-expanded={open} href={href({tab:"score", part:open ? undefined : id})}>
      <strong>{names[id]}{part.got != null && <>: {part.got} of {part.possible} points</>}</strong>
      <Bar value={part.possible ? 100 * (part.got ?? 0) / part.possible : part.value ?? 0} />
    </a>
    {open && <>
      <p>{part.value == null ? "No measured goal." : `Mark: ${part.value} of 100 across ${plural(count,"goal")}.`}
        {id === "found" && <> {facts.found ?? 0} of {plural(facts.counted ?? 0,"file use")} had a route.
          {!!facts.searched && <> The agent searched for {facts.searched}.</>}
          {!!facts.noLink && <> {facts.noLink} have no link from a start file in the files now. The session start named {facts.namedAtStart ?? 0} of them.</>}</>}
        {id === "cheap" && <> The agent needed {facts.neededTokens ?? 0} of {facts.readTokens ?? 0} tokens read.</>}
        {id === "missing" && <> You supplied {plural(facts.count ?? 0,"correction")}.</>}
      </p>
      <ProblemGroups part={id} />
      <Goals part={id} />
    </>}
  </div>;
}

const problemNames: Record<ProblemType,string> = {
  "hard-to-find":"Hard to find", missing:"Missing", "not-followed":"Not followed", "out-of-date":"Out of date", contradicts:"Contradicts"
};
const effects: Record<ProblemType,string> = {
  "hard-to-find":"Make the route easier to follow in a later session.", missing:"Write down the answer for the next session.",
  "not-followed":"Check whether the agent can follow the rule without a reminder.", "out-of-date":"Point the agent to the current file.",
  contradicts:"Choose which answer the agent should use."
};

function NextActions() {
  const {data, href} = useScreen();
  const actions = data.score.actions ?? [];
  return <section className="ps-score-actions"><h2 className="ps-h2">What to do next</h2>
    {!actions.length && !data.oldProblems.open.length && <p>No change suggested.</p>}
    {actions.map((action,i) => {
      const p = data.oldProblems.open.find(row => row.id === action.id);
      if (!p) return null;
      const url = href({tab:"problems",open:p.id});
      const files = p.fix.how === "agent" ? p.fix.files : [];
      const title = p.type === "hard-to-find" && files.length && action.points ? `Link ${files[0]}${files.length > 1 ? ` and ${plural(files.length - 1,"other file")}` : ""} from the start.` : p.title;
      return <div key={p.id} className="ps-part"><strong>{title}</strong>
        <p>{action.points ? `Up to ${action.points}${i ? " more" : ""} ${action.points === 1 ? "point" : "points"} after Check again, if the fix links these files.` : effects[p.type]}</p>
        {i === 0 ? <Btn href={url}>Open problem</Btn> : <a href={url}>Open problem</a>}
        {action.points != null && <details><summary>See the goals</summary>
          {action.uses.map(u => <p key={u.session + u.goal}><a href={href({tab:"score",part:"found",session:u.session,goal:u.goal})}>{u.name}</a> · {u.files.join(", ")}</p>)}
        </details>}
      </div>;
    })}
    {data.oldProblems.fixed[0] && <a href={href({tab:"problems",open:data.oldProblems.fixed[0].id})}>Fixed, waiting to see</a>}
  </section>;
}

function matchingRule(problem: Problem, need: ScoreNeed) {
  const line = (s?: string | null) => s?.trim().replace(/^[-*] +/, "");
  return problem.type === "not-followed" && need.kind === "missing" && !!need.savedQuote &&
    problem.files.includes(need.savedPath ?? "") && line(problem.rule) === line(need.savedQuote);
}

function ProblemGroups({part}: {part:PartKey}) {
  const {data, href} = useScreen();
  const types: ProblemType[] = part === "found" ? ["hard-to-find","out-of-date"] : part === "missing" ? ["missing","not-followed","contradicts"] : [];
  const needs = data.score.sessions.flatMap(s => s.details ?? []).filter(g => g.score != null).flatMap(g => g.needs);
  return <>{types.map(type => {
    const rows = data.oldProblems.open.filter(p => p.type === type);
    if (!rows.length) return null;
    return <details key={type}><summary>{problemNames[type]} ({rows.length})</summary>
      {rows.filter(p => type === "not-followed" && needs.some(n => matchingRule(p,n))).map(p =>
        <p key={p.id}><a href={href({tab:"problems",open:p.id})}>{p.title}</a></p>)}
      {rows.some(p => type === "not-followed" && !needs.some(n => matchingRule(p,n))) && <strong>Related problems</strong>}
      {rows.filter(p => type !== "not-followed" || !needs.some(n => matchingRule(p,n))).map(p =>
        <p key={p.id}><a href={href({tab:"problems",open:p.id})}>{p.title}</a></p>)}
    </details>;
  })}</>;
}

function needText(need: ScoreNeed) {
  switch (need.state) {
    case "search": return "The agent searched for it.";
    case "no_path": {
      const known = need.knownFrom;
      if ((known?.kind === "start" || known?.kind === "file") && known.path) return `${known.path} named it in this session. No start file leads to it in the files now.`;
      return known?.kind === "user" ? "You gave the path in a message." : "No link leads to it in the files now.";
    }
    case "in_context": return "Already in context.";
    case "path": return "A start file or link leads to it.";
    case "gone": return "The file is gone now.";
    default: return need.quote ?? need.text;
  }
}

function Goals({part}: {part: PartKey | "goals"}) {
  const {data, place, href} = useScreen();
  const sessions = data.score.sessions;
  const included = (g: Goal) => part === "goals" ? g.score != null : g[part]?.score != null;
  const group = (outside: boolean) => sessions.map(s => {
    const goals = (s.details ?? []).filter(g => included(g) !== outside);
    if (!goals.length) return null;
    return <section key={s.sessionId} className="ps-goals"><h3>{s.title || s.sessionId} · {day(s.startedAt)}{s.score != null && ` · ${s.score} of 100`}</h3>
      {goals.map(g => {
        const open = place.goal === g.id && place.session === s.sessionId;
        return <div key={g.id}>
          <a aria-expanded={open} href={href({tab:"score", part, ...(open ? {} : {session:s.sessionId, goal:g.id})})}>{g.name}</a>
          {g.score != null ? ` · ${g.score} of 100` : g.reason === "only-gone-files" ? " · Only files that are gone now" : " · Needed no project context"}
          {open && <GoalDetail goal={g} session={s} />}
        </div>;
      })}
    </section>;
  });
  const excluded = sessions.flatMap(s => s.details ?? []).filter(g => !included(g));
  const selectedOutside = sessions.find(s => s.sessionId === place.session)?.details?.some(g => g.id === place.goal && !included(g));
  return <>{group(false)}{excluded.length > 0 && <details open={selectedOutside || undefined}>
    <summary>{part === "goals" ? "Goals without a score" : "Goals without this part"} ({excluded.length})</summary>{group(true)}
  </details>}</>;
}

function GoalDetail({goal, session}: {goal: Goal; session: Score["sessions"][number]}) {
  const {sessionHref, project, data, href} = useScreen();
  const trace = session.trace;
  return <div className="ps-goal-detail"><p>Messages {goal.from} to {goal.to}</p>
    {partKeys.map(key => <p key={key}><strong>{names[key]}</strong> · {goal[key]?.score == null ? "Not measured" : `${goal[key].score} of 100`}
      {key === "found" && goal.found && ` · ${goal.found.found} of ${goal.found.counted} file uses`}
      {key === "cheap" && goal.cheap && ` · ${goal.cheap.neededTokens} of ${goal.cheap.readTokens} tokens read`}
      {key === "missing" && goal.missing && ` · ${plural(goal.missing.count,"correction")}`}</p>)}
    {goal.needs.length > 0 && <ul>{goal.needs.map((n, i) => <li key={i}>{n.path && <><code>{n.path}</code> · </>}{needText(n)}
      {data.oldProblems.open.filter(p => matchingRule(p,n)).map(p => <span key={p.id}> · <a href={href({tab:"problems",open:p.id})}>{p.title}</a></span>)}</li>)}</ul>}
    <a href={sessionHref(session.sessionId, goal.from)}>Open session at message {goal.from}</a>
    {trace && <> · <a target="_blank" rel="noopener" href={`/workspace/trace/${encodeURIComponent(project)}/view/${trace.runId}?call=${trace.callId}`}>See the trace</a></>}
  </div>;
}

function CheckAgain() {
  const { data } = useScreen();
  const agents = data.sessions.agents;
  return <Check secondary={data.score.value != null && !!data.score.actions?.length} extra={agents ? `The ${plural(agents, "session")} started by agents get no score.` : undefined} />;
}
