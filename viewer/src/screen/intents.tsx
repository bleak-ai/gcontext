// The first view of the project screen: what the agent had to learn again and again, in two groups ("What <project>
// is", "How to work on it"). A row opens in place: the dated words of the person (each opens its session), one
// sentence about the handbook, one button to where the work is (Problems or Tests), and small links.
import { useScreen } from "./index.tsx";
import { Act, Btn, CardList, CheckAgain, Links, Quotes, Row, WithCode, groupTitle, momentLine, plural, shortPath, useOpenRow, type QuoteLine } from "./kit.tsx";
import type { Intent } from "./types.ts";

export function IntentsView() {
  const { data } = useScreen();
  const [open, toggle] = useOpenRow();
  const { status, list } = data.intents;
  if (status !== "ok" || !list.length) return <NoIntents />;
  const groups = (["knowledge", "know-how"] as const)
    .map((group) => ({ group, items: list.filter((intent) => intent.group === group).sort((a, b) => b.sessions - a.sessions) }))
    .filter(({ items }) => items.length);
  return <>{groups.map(({ group, items }) => <section key={group} data-group={group}>
    <h2 className="ps-h2">{groupTitle(group, data.name)}</h2>
    <CardList>{items.map((intent) => <Row key={intent.id} id={intent.id} open={open === intent.id} onToggle={() => toggle(intent.id)}
      title={intent.name} meta={intent.meaning} side={`asked in ${plural(intent.sessions, "session")}`}>
      <IntentDetail intent={intent} />
    </Row>)}</CardList>
  </section>)}</>;
}

function IntentDetail({ intent }: { intent: Intent }) {
  const { data, href } = useScreen();
  const open = intent.problems.map((id) => data.problems.open.find((problem) => problem.id === id)).filter((problem) => problem !== undefined);
  const fixed = intent.problems.map((id) => data.problems.fixed.find((item) => item.id === id)).find((item) => item !== undefined);
  const tests = intent.tests.filter((id) => data.tests.list.some((test) => test.id === id));
  // The one problem whose fix answers the intent: the first open one. The others are a link.
  const main = open[0];
  const others = open.slice(1);
  // The map link names the file of the verdict.
  const home = intent.homes.find((item) => item.path === intent.verdictFile) ?? intent.homes.find((item) => !item.missing) ?? intent.homes[0];
  // A fixed problem and nothing open: the fix waits for the next session that needs this intent.
  const verdict = !main && fixed
    ? <>Fixed in <code>{shortPath(fixed.where.split(",")[0]!.trim())}</code>. Waiting for the next session to see if it holds.</>
    : <WithCode text={intent.verdict} />;
  const testButton = !main && !fixed && tests[0];
  const button = main ? <Btn href={href({ tab: "problems", open: main.id })}>See the fix</Btn>
    : testButton ? <Btn href={href({ tab: "tests", open: testButton })}>Open the test</Btn> : null;
  const fixedCount = intent.problems.filter((id) => data.problems.fixed.some((item) => item.id === id)).length;
  const links = [
    home && <a key="map" href={href({ tab: "lanes", intent: intent.id })}>{shortPath(home.path)} on the map</a>,
    others[0] && <a key="problems" href={href({ tab: "problems", open: others[0].id })}>{plural(others.length, "more problem")}</a>,
    !main && fixed && <a key="fixed" href={href({ tab: "problems", open: fixed.id })}>{plural(fixedCount, "problem")}</a>,
    tests[0] && (!testButton || tests.length > 1) && <a key="tests" href={href({ tab: "tests", open: tests[0] })}>{plural(tests.length, "test")}</a>,
  ].filter(Boolean);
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
  return <>
    <Quotes items={quotes} />
    <p className="ps-hb">{verdict}</p>
    {(button || links.length > 0) && <Act>{button}{links.length > 0 && <Links>{links}</Links>}</Act>}
  </>;
}

// No intents to show: the check has not looked for them yet, it failed, or too few sessions came back to one thing.
function NoIntents() {
  const { data } = useScreen();
  const { status } = data.intents;
  const sentence = status === "failed" ? "The search for intents failed. Check again to try once more."
    : status === "not-analysed" ? "No intents yet. A check reads your sessions and finds what the agent had to learn again and again."
    : "No intents yet. No piece of the project came back in two or more sessions.";
  return <section className="ps-none" data-intents={status}>
    <p className="ps-view-intro">{sentence}</p>
    <CheckAgain />
  </section>;
}
