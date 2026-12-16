// Relearning (the address /i): what the agent had to learn again and again, in two groups ("What <project>
// is", "How to work on it"), each a list with the head of a table. A row opens in place: the dated words of the person (each opens its session), one
// sentence about the handbook, one button to where the work is (Problems or Tests), and small links.
import { useScreen } from "./index.tsx";
import { Act, Btn, CardList, CheckStatus, Links, Quotes, Row, WithCode, groupTitle, momentLine, placeName, plural, shortPath, useOpenRow, type QuoteLine } from "./kit.tsx";
import { plainClick } from "./test-expected.tsx";
import type { Intent } from "./types.ts";

export function IntentsView() {
  const { data, place } = useScreen();
  const [open, toggle] = useOpenRow();
  const { status, list } = data.intents;
  const missing = place.open && (status === "ok" || status === "not-needed") && !list.some(intent => intent.id === place.open);
  const notice = missing && <p className="ps-view-intro">This intent is missing from the current report.</p>;
  if (status !== "ok" || !list.length) return <>{notice}<NoIntents /></>;
  const groups = (["knowledge", "know-how"] as const)
    .map((group) => ({ group, items: list.filter((intent) => intent.group === group).sort((a, b) => b.sessions - a.sessions) }))
    .filter(({ items }) => items.length);
  return <>{notice}{groups.map(({ group, items }) => <section key={group} data-group={group}>
    <h2 className="ps-h2">{groupTitle(group, data.name)}</h2>
    <CardList><div className="ps-list-head" aria-hidden="true"><span>What the agent learned again</span><span>How often</span></div>{items.map((intent) => <Row key={intent.id} id={intent.id} open={open === intent.id} onToggle={() => toggle(intent.id)}
      title={intent.name} meta={intent.meaning} side={`asked in ${plural(intent.sessions, "session")}`}>
      <IntentDetail intent={intent} />
    </Row>)}</CardList>
  </section>)}</>;
}

function IntentDetail({ intent }: { intent: Intent }) {
  const { data, href, place, replace, atHandbook } = useScreen();
  const tests = data.tests.list.filter(test => intent.tests.includes(test.id));
  // The map link names the file of the verdict. The problems are no longer linked here: the Problems view finds them
  // in the sessions, not by intent (.handoff/problems-build-plan.md, slice 4).
  const homes = intent.homes.filter((item) => !item.missing);
  const home = homes.find((item) => item.path === intent.verdictFile) ?? homes[0];
  const verdict = <WithCode text={intent.verdict} />;
  const button = tests.length === 1 ? <Btn href={href({ tab: "tests", open: tests[0]!.id })}>Open the test</Btn> : null;
  const mapLink = home && <a href={href({ tab: "lanes", intent: intent.id })}>{atHandbook ? shortPath(home.path) + " on the map" : "View this intent on the version map"}</a>;
  // The words of the person, each a line. All the read moments are one line: the file most sessions read, and how
  // many more files.
  const quotes: QuoteLine[] = intent.moments.filter((moment) => moment.kind !== "read").map((moment) => momentLine(moment, () => null));
  const reads = intent.moments.filter((moment) => moment.kind === "read" && moment.path).sort((a, b) => (b.sessions ?? 0) - (a.sessions ?? 0));
  const top = reads[0];
  if (top) {
    const others = new Set(reads.slice(1).map((moment) => moment.path)).size;
    const at = reads.map((moment) => moment.at).filter((value): value is string => !!value).sort().at(-1) ?? null;
    quotes.push({ at, href: href({ tab: "sessions" }), text: <>{plural(top.sessions ?? 0, "session")} read <code>{top.path}</code> to learn this{others ? <>, and {plural(others, "more code file")}</> : null}.</> });
  }
  return <div onClick={event => {
    if ((event.target as Element).closest?.("a[href]") && !event.defaultPrevented && plainClick(event)) replace({ ...place, open: intent.id });
  }}>
    <Quotes items={quotes} />
    <p className="ps-hb">{!atHandbook && <><strong>Current {placeName(data)}</strong><br /></>}{verdict}</p>
    {tests.length > 1 && <><h3 className="ps-sub">Related tests</h3>
      <ul>{tests.map(test => <li key={test.id}><a href={href({ tab: "tests", open: test.id })}>{test.question}</a></li>)}</ul>
    </>}
    {(button || mapLink) && <Act>{button}{mapLink && <Links>{mapLink}</Links>}</Act>}
  </div>;
}

// No intents to show: the check has not looked for them yet, it failed, or too few sessions came back to one thing.
function NoIntents() {
  const { data } = useScreen();
  const { status } = data.intents;
  const sentence = status === "failed" ? "The search for intents failed. Retry the check to try once more."
    : status === "not-analysed" ? "No intents yet. A check reads your sessions and finds what the agent had to learn again and again."
    : "No intents yet. No piece of the project came back in two or more sessions.";
  return <section className="ps-none" data-intents={status}>
    <p className="ps-view-intro">{sentence}</p>
    <CheckStatus />
  </section>;
}
