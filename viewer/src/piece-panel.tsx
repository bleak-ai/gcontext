import { useContext, type ReactNode } from "react";
import { Mono, NavContext } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { clock, pieceView, type AdditionOperation, type CaptureView } from "./loader.ts";
import { EscHint, SidePanel } from "./shell.tsx";

// The piece modal (viewer/mockups/piece-modal-2.html of the tag before-cleanup), 940px, two columns. Left: the text
// of the piece alone, centered, with the close hint at the bottom. Right: the quotes with the part each came from, the keep line of the rules, and
// what the proposal did with the piece in the handbook: each operation with its file and its text, or the words of the
// call when it changed nothing. Escape or a click outside closes it. A quote part opens the source step under the modal.
export function PiecePanel({ id, capture, close }: { id: string | null; capture: CaptureView; close: () => void }) {
  return (
    <SidePanel open={!!id} title={id ? `Piece ${id}` : "Piece of information"} onClose={close} width={940} bare>
      {id && <Flow key={id} id={id} capture={capture} />}
    </SidePanel>
  );
}

// The words of an operation: "added to", "updated in", "removed from", "new file".
const OP_WORDS: Record<string, string> = { add: "added to", update: "updated in", supersede: "removed from", new_file: "new file", remove_file: "removed file" };
const opWords = (operation: AdditionOperation) => OP_WORDS[operation.op] ?? operation.op;

function Flow({ id, capture }: { id: string; capture: CaptureView }) {
  const view = pieceView(capture, id);
  const { piece, addition } = view;
  const status = capture.addition?.status ?? null;
  const notIn = !capture.addition ? "The capture has no proposal: the piece did not reach the handbook."
    : status === "waiting" || status === "running" ? "The proposal runs. The piece gets its place when it ends."
    : "The proposal does not name this piece.";
  return (
    <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]" data-piece-modal>
      {/* The text of the piece alone, centered in its column. The close hint sits at the bottom left. */}
      <div className="relative flex min-h-[420px] flex-col justify-center px-8 pt-[30px] pb-16" data-piece-head data-piece-id={view.id}>
        {piece ? <p className="m-0 text-[16px] leading-[1.6] text-pretty break-words whitespace-pre-line">{piece.text}</p>
          : <p className="text-muted-foreground">This piece is not in units.json of the capture {capture.id}.</p>}
        {piece && <p className="mt-3 text-[13px] text-muted-foreground">{piece.type ?? "no type"} · {view.line ? <>kept as {view.line.id}{view.line.text ? `: ${view.line.text}` : ""}</> : "no keep line"}</p>}
        <div className="absolute bottom-6 left-8"><EscHint /></div>
      </div>

      <div className="rounded-r-xl bg-background px-8 py-[30px]">
        {view.quotes.length > 0 && (
          <section data-section="from-the-source">
            <h3 className="mb-2.5 text-[13px] font-medium text-faint">{view.quotes.length === 1 ? "1 quote" : `${view.quotes.length} quotes`} from the source</h3>
            <div className="flex flex-col gap-4">
              {view.quotes.map((quote, position) => (
                <div key={position} data-quote={quote.part ?? "not found"}>
                  <div className="text-[13px] text-pretty">“{quote.text}”</div>
                  {quote.part === null
                    ? <div className="mt-[3px] text-[12px] text-faint">No entry of the source has these words.</div>
                    : <QuotePart capture={capture} index={quote.part} />}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className={cn(view.quotes.length > 0 && "mt-[34px]")} data-section="handbook">
          <h3 className="mb-3 text-[13px] font-medium text-faint">In the handbook</h3>
          {!addition ? <p className="text-[12.5px] text-faint">{notIn}</p> : (
            <div className="flex flex-col gap-3 text-[12.5px]">
              {addition.operations.length ? addition.operations.map((operation, index) => (
                <div key={index} data-operation={operation.op}>
                  <div className="text-muted-foreground">{opWords(operation)} <Mono className="text-foreground">{operation.file ?? (operation.id ? `the fact ${operation.id}` : "an unknown file")}</Mono></div>
                  {operation.text && <p className="mt-1 text-pretty break-words whitespace-pre-line text-foreground">{operation.text}</p>}
                </div>
              )) : <p className="text-muted-foreground">No change.</p>}
              {addition.summary && <p className="text-pretty text-faint" data-piece-summary>{addition.summary}</p>}
              {addition.errors.map((error, index) => <p key={index} className="text-pretty break-words text-bad" data-piece-error>Did not apply: {error}</p>)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// The title of a part of the source: its first line when it is a markdown heading, the # marks taken off. null when
// the part does not start with a heading.
const partTitle = (text: string) => {
  const first = (text.split("\n").find((line) => line.trim() !== "") ?? "").trim();
  return /^#+\s/.test(first) ? first.replace(/^#+\s*/, "") : null;
};

// The part of the source a quote came from: its index in mono, then its title, else its kind and time. On the capture
// page a click opens the part in step 1.1 under the modal.
function QuotePart({ capture, index }: { capture: CaptureView; index: number }) {
  const nav = useContext(NavContext);
  const part = capture.source?.paragraphs.find((item) => item.index === index) ?? null;
  const title = part ? partTitle(part.text) ?? [part.kind, clock(part.at)].filter(Boolean).join(", ") : "";
  const className = "mt-[3px] block text-left text-[12px] text-faint";
  const body: ReactNode = <><span className="mr-1.5 font-mono tabular-nums">#{index}</span>{title}</>;
  if (!nav) return <div className={className}>{body}</div>;
  return (
    <button type="button" data-paragraph-link={index} className={cn(className, "cursor-pointer rounded-sm hover:text-foreground")}
      onClick={(event) => { event.stopPropagation(); nav.openStep("source", `source:${index}`); }}>
      {body}
    </button>
  );
}
