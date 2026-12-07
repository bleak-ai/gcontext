// Score: how well the agent finds what it needs in the handbook, from the sessions that a check scored. The number,
// when it was checked, three parts with a bar and one sentence each, how a goal counts, the sessions with a score,
// and "Check again" with its cost. Another version than the handbook has no score: no session used it.
import { useScreen } from "./index.tsx";
import { CardList, CheckAgain as Check, day, fmtTok, hm, placeName, plural } from "./kit.tsx";
import type { ProblemType, ScorePart } from "./types.ts";
import "./score.css";

const Bar = ({ value }: { value: number }) => <span className="ps-bar" aria-hidden="true"><span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></span>;

export function ScoreView() {
  const { data, viewed, atHandbook, href } = useScreen();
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
    <p className="ps-now">No session has a score yet. A check reads your sessions and scores each thing you asked for.</p>
    <CheckAgain />
  </div>;

  const total = data.sessions.you + data.sessions.agents;
  const { found, cheap, missing } = score.parts;
  const firstOf = (type: ProblemType) => data.problems.open.find((problem) => problem.type === type);
  const parts = [found.value, cheap.value, missing.value].filter((value): value is number => value != null);
  const average = parts.length ? Math.round(parts.reduce((sum, value) => sum + value, 0) / parts.length) : null;
  return <div className="ps-score-view" data-score={score.value} data-level={score.label}>
    <div className="ps-score-big">
      <span className="ps-score-n">{score.value}</span>
      <span className="ps-now">of 100. Checked{score.checkedAt ? ` ${day(score.checkedAt)} at ${hm(score.checkedAt)}` : ""}, from {score.sessions.length} of the {plural(total, "session")} read.</span>
    </div>
    <CardList className="ps-parts">
      <Part name="Finds the file" part={found} text={foundText(found, placeName(data))} link={firstOf("hard-to-find")?.id} linkName="Hard to find" />
      <Part name="Reads little" part={cheap} text={cheapText(cheap)} />
      <Part name="Has the answer" part={missing} text={missingText(missing, placeName(data))} link={firstOf("missing")?.id} linkName="Missing" />
    </CardList>
    <p className="ps-now">A goal is one thing you asked for in a session. Each goal gets the average of its parts, and the score is the average of the {plural(score.goals, "goal")}.
      {average != null && average !== score.value && <> A part counts only in the goals where it applies, so the three parts do not average to {score.value}.</>}</p>
    {score.sessions.length > 0 && <>
      <h2 className="ps-h2">The {plural(score.sessions.length, "session")} with a score</h2>
      <CardList>{score.sessions.map((session) => <ScoredRow key={session.sessionId} {...session} />)}</CardList>
    </>}
    <CheckAgain />
  </div>;
}

function foundText(part: ScorePart, word: string): string {
  const { found, counted, searched, noLink } = part.facts;
  const out: string[] = [];
  if (counted) out.push(`The agent reached ${found ?? 0} of the ${plural(counted, "file")} it needed through the ${word} (start files or a link).`);
  if (searched) out.push(`It searched for ${searched}${noLink ? `, and ${noLink} had no link` : ""}.`);
  return out.join(" ") || "No goal needed a file yet.";
}
function cheapText(part: ScorePart): string {
  const { readTokens, neededTokens } = part.facts;
  if (!readTokens) return "The agent read no file it needed yet.";
  return `It read ${fmtTok(readTokens)} tokens to get the ${fmtTok(neededTokens ?? 0)} it needed. Repeat reads and searches cost the rest.`;
}
function missingText(part: ScorePart, word: string): string {
  const count = part.facts.count ?? 0;
  if (!count) return `Each time, the ${word} had what the agent needed.`;
  return `${count === 1 ? "One time" : `${count} times`} the ${word} did not have what the agent needed, so you explained it.`;
}

function Part({ name, part, text, link, linkName }: { name: string; part: ScorePart; text: string; link?: string; linkName?: string }) {
  const { href } = useScreen();
  return <div className="ps-part" data-part={name}>
    <div className="ps-part-head"><span className="ps-part-name">{name}</span><Bar value={part.value ?? 0} /><span className="ps-part-n">{part.value ?? ""}</span></div>
    <p className="ps-now">{text}{link && linkName && <> <a href={href({ tab: "problems", open: link })}>{linkName}</a></>}</p>
  </div>;
}

function ScoredRow({ sessionId, startedAt, score, goals }: { sessionId: string; startedAt: string | null; score: number; goals: number[] }) {
  const { sessionHref } = useScreen();
  return <a className="ps-session-link ps-score-row" href={sessionHref(sessionId)} data-session={sessionId}>
    <span>{day(startedAt)}, {hm(startedAt)}<span className="ps-s-meta">{plural(goals.length, "goal")}: {goals.join(", ")}</span></span>
    <span className="ps-score-row-n"><Bar value={score} /><span className="ps-part-n">{score}</span></span>
  </a>;
}

function CheckAgain() {
  const { data } = useScreen();
  const agents = data.sessions.agents;
  return <Check extra={agents ? `The ${plural(agents, "session")} started by agents get no score.` : undefined} />;
}
