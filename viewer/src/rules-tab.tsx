import { TextsPage } from "./texts-page.tsx";

// The page This handbook (the mode rules keeps its code name): the texts of this handbook only, with their full paths.
// rules.md and settings.json of the state folder, the index.md guides of the handbook folder, and the load blocks and
// the handbook skill of the project (handbook-texts, viewer/server/texts.ts). Read only: the person edits the files in an
// editor and presses Refresh. round: the Refresh of the top bar.
export function RulesTab({ instance, round }: { instance: string; round: number }) {
  return <TextsPage page="handbook" title="This handbook" action="handbook-texts" body={{ instance }} round={round}
    sub="The texts of this handbook, by the step they drive." />;
}
