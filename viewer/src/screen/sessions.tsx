// Sessions: every session of the project by day, newest first. A row is the first message, the time, who started it,
// and the messages. Sessions of one day that agents started with the same first message are one row that opens to
// their times. A row opens the session page of the app.
import { useState } from "react";
import { useScreen } from "./index.tsx";
import { CardList, Detail, Icon, OpenRow, day, hm, plural } from "./kit.tsx";
import type { SessionRow } from "./types.ts";

const cut = (text: string) => text.length > 120 ? `${text.slice(0, 120)}...` : text;
type Line = { one: SessionRow } | { group: SessionRow[] };

export function SessionsView() {
  const { data, href } = useScreen();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const list = data.sessions.list.slice().sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
  if (!list.length) return <p className="ps-view-intro">No sessions in the project report yet. <a href={href({ tab: "problems", v: undefined })}>View check status</a></p>;
  const days: Array<{ day: string; lines: Line[] }> = [];
  for (const session of list) {
    const name = day(session.at) || "No date";
    let current = days[days.length - 1];
    if (!current || current.day !== name) { current = { day: name, lines: [] }; days.push(current); }
    if (session.by === "agent") {
      const same = current.lines.find((line): line is { group: SessionRow[] } => "group" in line && line.group[0]!.first === session.first);
      if (same) { same.group.push(session); continue; }
      current.lines.push({ group: [session] });
    } else current.lines.push({ one: session });
  }
  return <>{days.map(({ day: name, lines }) => <section key={name}>
    <h2 className="ps-h2">{name}</h2>
    <CardList>{lines.map((line) => {
      const rows = "one" in line ? [line.one] : line.group;
      if (rows.length === 1) return <div key={rows[0]!.id} className="ps-row-block"><SessionLink session={rows[0]!} /></div>;
      const key = rows[0]!.id;
      const times = rows.map((row) => hm(row.at));
      return <div key={key} className="ps-row-block">
        <OpenRow id={key} open={Boolean(open[key])} onToggle={() => setOpen((now) => ({ ...now, [key]: !now[key] }))} className="ps-s-group" controls={`ps-sg-${key}`}
          title={cut(rows[0]!.first)} meta={`${times[times.length - 1]} to ${times[0]} · ${rows.length} agents got this same instruction`} />
        <Detail open={Boolean(open[key])} id={`ps-sg-${key}`} className="ps-fold-body">
          <div className="ps-s-times">{rows.slice().reverse().map((row) => <TimeLink key={row.id} session={row} />)}</div>
        </Detail>
      </div>;
    })}</CardList>
  </section>)}</>;
}

function SessionLink({ session }: { session: SessionRow }) {
  const { sessionHref } = useScreen();
  return <a className="ps-session-link" href={sessionHref(session.id)} data-session={session.id}>
    <span className="ps-s-text"><span className="ps-s-title">{cut(session.first) || "No message"}</span>
    <span className="ps-s-meta">{hm(session.at)} · {session.by === "you" ? `you · ${plural(session.messages, "message")}` : "an agent"}</span></span>
    <Icon name="chev" className="ps-chev" />
  </a>;
}

function TimeLink({ session }: { session: SessionRow }) {
  const { sessionHref } = useScreen();
  return <a href={sessionHref(session.id)} data-session={session.id}>{hm(session.at)}</a>;
}
