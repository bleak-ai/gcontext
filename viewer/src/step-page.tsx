import { useContext, useState, type MouseEvent, type ReactNode } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { Info } from "lucide-react";
import { NavContext, plural, tokens } from "./common.tsx";
import { cn } from "./lib/utils.ts";
import { duration, type Block, type CallView, type CaptureView, type StepView } from "./loader.ts";
import { Filter, ListEmpty } from "./list.tsx";
import { Switch } from "./shell.tsx";
import { stageLabel, stepLabel, type Tone } from "./step-lines.ts";

// ---------- the step frame ----------

// One option of the filter above the list.
export type ListFilter = { value: string; label: string; count?: number; tone?: Tone };

export type StepFrameProps = {
  step: StepView; capture: CaptureView;
  // The filter above the list, when the output has groups. The first option is the default.
  filters?: ListFilter[];
  // The filter as a segmented control, as Read | Left out of 1.1. By default plain text options.
  segmented?: boolean;
  // The filter to open with, for an old link to a step that is now a filter. By default the first option.
  startFilter?: string;
  // A switch of the list, after the filter. Off at first.
  toggle?: string;
  // The left of the bar, before the filter.
  head?: ReactNode;
  // "Read the call" on the right of the bar.
  callLink?: boolean;
  // A link on the right of the bar, before "Raw files".
  extra?: ReactNode;
  // The list of the step. It gets the filter and the switch.
  children?: (view: { filter: string; toggle: boolean }) => ReactNode;
};

// The stage of a step, for the context line: "1.2 · Extraction".
const stageOf = (capture: CaptureView, step: StepView) => capture.stages.find((stage) => stage.steps.includes(step)) ?? null;

// The mode of a step at the end of the context line: the time, the calls and the model of a model step, "code" for a
// code step, "not reached" for a step after a stop or a failure.
function stepMode(step: StepView): string {
  if (step.status === "not reached") return "not reached";
  if (step.mode === "code") return "code";
  const models = [...new Set(step.calls.map((call) => call.model).filter((model): model is string => !!model))];
  return [duration(step.durationMs), step.calls.length ? plural(step.calls.length, "model call", "model calls") : "", ...models].filter(Boolean).join(", ");
}

// A quiet text link: "Read the call" and "Raw files" on the right of the bar.
export function BarLink({ open, faint, onClick, children, data, className }: {
  open: boolean; faint?: boolean; onClick: (event: MouseEvent) => void; children: ReactNode; data: Record<`data-${string}`, string>; className?: string;
}) {
  return (
    <button type="button" aria-expanded={open} onClick={onClick} {...data}
      className={cn("h-7 cursor-pointer rounded-sm px-1 text-[13px] underline decoration-line-strong underline-offset-[3px] hover:text-foreground",
        faint ? "text-faint" : "text-muted-foreground", className)}>
      {children}
    </button>
  );
}

// The frame of every step page, top to bottom: the context line (number, stage, name, mode), then the sticky bar (the
// controls of the step on the left, "Read the call" and "Raw files" on the right), the call and the raw files when open,
// and the list. No result line and no check line: they are in the rail row and the overview.
export function StepFrame({ step, capture, filters, segmented, startFilter, toggle, head, callLink = true, extra, children }: StepFrameProps) {
  const [filter, setFilter] = useState(() => (startFilter && filters?.some((item) => item.value === startFilter) ? startFilter : filters?.[0]?.value ?? ""));
  const [toggleOn, setToggleOn] = useState(false);
  const [callOpen, setCallOpen] = useState(false);
  const [rawOpen, setRawOpen] = useState(false);
  const failed = step.status === "failed";
  const showFilter = !!filters && filters.length > 1;
  const hasCall = callLink && step.mode === "model" && step.calls.length > 0;
  const hasRaw = step.raw.length > 0;
  const several = step.calls.length > 1;
  const rawLink = hasRaw && <BarLink faint open={rawOpen} onClick={() => setRawOpen(!rawOpen)} data={{ "data-raw-link": "" }}>{rawOpen ? "Hide raw files" : "Raw files"}</BarLink>;
  const bar = showFilter || toggle || head || extra || hasCall || hasRaw;
  return (
    <div data-step-page={step.id}>
      <StepHeader step={step} capture={capture} />
      {failed && <p className="mt-9 break-words whitespace-pre-line text-pretty" data-step-error>{step.error ?? "The step failed"}</p>}
      {bar && (
        // The bar stays under the top bar while the list scrolls.
        <div className="sticky top-14 z-10 mt-5 flex min-h-[52px] items-center justify-between gap-4 border-b border-line bg-background py-2.5" data-list-bar>
          <div className="flex min-w-0 flex-col items-start gap-y-1.5">
            {head}
            {(showFilter || toggle) && (
              <div className="flex min-w-0 flex-wrap items-center gap-x-[18px] gap-y-2">
                {showFilter && <Filter text={!segmented} options={filters!.map(({ tone: _tone, ...item }) => item)} value={filter} onChange={setFilter} />}
                {toggle && <Switch pill on={toggleOn} onChange={setToggleOn} label={toggle} />}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {hasCall && (
              <BarLink open={callOpen} onClick={() => setCallOpen(!callOpen)} data={{ "data-call-link": "" }}>
                {callOpen ? (several ? "Hide the calls" : "Hide the call") : several ? "Read the calls" : "Read the call"}
              </BarLink>
            )}
            {extra}
            {rawLink}
          </div>
        </div>
      )}
      <div className="mt-2">
        {callOpen && hasCall && <Calls step={step} capture={capture} />}
        {rawOpen && hasRaw && <RawFiles blocks={step.raw} />}
        <div data-step-list>
          {children ? children({ filter, toggle: !!toggle && toggleOn }) : <DefaultResult step={step} />}
        </div>
        {step.note && <p className="mt-4 flex items-center gap-2 text-[13px] text-muted-foreground"><Info aria-hidden className="size-3.5" />{step.note}</p>}
      </div>
    </div>
  );
}

// A step with no list: a failed step, or a step with no result.
function DefaultResult({ step }: { step: StepView }) {
  return <ListEmpty>{step.status === "failed" ? "The step failed: no result. The call and the raw files hold what the step left." : "No result to show"}</ListEmpty>;
}

// The header of a step: one faint context line (number, stage, name, mode).
export function StepHeader({ step, capture }: { step: StepView; capture: CaptureView }) {
  const stage = stageOf(capture, step);
  return (
    <div className="flex items-start justify-between gap-6" data-step-header>
      <p className="min-w-0 pt-2 text-[13px] text-pretty text-faint tabular-nums">
        <span className="font-mono text-[12px]">{step.number}</span>
        {stage && <> · {stageLabel(stage)}</>} · <span className="text-muted-foreground">{stepLabel(step)}</span> · <span data-step-mode>{stepMode(step)}</span>
      </p>
    </div>
  );
}

// A step that was not reached: the context line, then one line with a link to the step that ended the capture.
export function NotReachedPage({ step, capture }: { step: StepView; capture: CaptureView }) {
  const nav = useContext(NavContext);
  const steps = capture.stages.flatMap((stage) => stage.steps);
  const failedStep = steps.find((item) => item.status === "failed");
  const failedStage = capture.stages.find((stage) => stage.status === "failed");
  const lastReached = steps.filter((item) => item.status !== "not reached").at(-1) ?? null;
  const link = (label: string, id: string | null) => (
    <button type="button" className="cursor-pointer rounded-sm text-left text-foreground underline decoration-line-strong underline-offset-[3px] hover:text-muted-foreground" onClick={() => nav?.openStep(id)}>{label}</button>
  );
  // A step of a capture that runs (plans/sessions-any-rows.md, D36): it runs now, or it waits for the steps before it.
  if (step.status === "running" || step.status === "waiting") {
    const progress = step.id === "addition" && step.out ? `, ${step.out} so far` : step.calls.length ? `, ${plural(step.calls.length, "call", "calls")} so far` : "";
    return (
      <div data-step-page={step.id} data-live-step={step.status}>
        <StepHeader step={step} capture={capture} />
        <p className="mt-9 text-[14px] text-pretty text-muted-foreground">
          {step.status === "running" ? `Running${progress}. The page shows the result when the step ends.` : "Waiting. The step runs after the steps before it."}
        </p>
      </div>
    );
  }
  const stage = stageOf(capture, step);
  return (
    <div data-step-page={step.id} data-not-reached>
      <StepHeader step={step} capture={capture} />
      <p className="mt-9 text-[14px] text-pretty text-muted-foreground">
        Not reached.{" "}
        {failedStep ? link(`${failedStep.number} ${stepLabel(failedStep)} failed before it. Open ${failedStep.number}.`, failedStep.id)
          : failedStage ? link(`The ${stageLabel(failedStage).toLowerCase()} failed before it. Open the overview.`, null)
          : stage?.line && stage.line.text !== "not reached" ? `${stage.line.text.replace(/^not reached: /, "")[0]?.toUpperCase()}${stage.line.text.replace(/^not reached: /, "").slice(1)}.`
          : capture.status === "stopped" && lastReached ? link(`${capture.stoppedAfter === "user" ? "The user stopped the capture." : `The capture stopped after ${pointWord(capture, capture.stoppedAfter ?? "")}.`} Open ${lastReached.number}, the last step reached.`, lastReached.id)
          : lastReached ? link(`Open ${lastReached.number}, the last step reached.`, lastReached.id)
          : null}
      </p>
    </div>
  );
}

// A stop point in the words of the page: "the extraction" for the extract call, else the point itself.
export const pointWord = (_capture: CaptureView, value: string): string => (value === "extract" ? "the extraction" : value);

// ---------- the call and the raw files ----------

// The text box of a call and of a raw file.
const TEXT_BOX = "mt-2.5 max-h-[640px] overflow-auto rounded-[10px] border border-line-strong bg-popover px-4 py-3.5 font-mono text-[12px] leading-[1.6] whitespace-pre-wrap text-foreground [overflow-wrap:anywhere]";
const asText = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 2));
const count = (value: unknown, key: string): number | null => {
  const list = value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
  return Array.isArray(list) ? list.length : null;
};

// What a call read and gave, on the right of its name: "69 s, 15 entries in, 4 pieces and 2 discards out". The extract
// call reads the parts of the source. The out counts come from the answer. A call with no out counts shows its tokens.
function callMeta(call: CallView, capture: CaptureView): string {
  const pieces = count(call.answer, "pieces");
  const discards = count(call.answer, "discards");
  const read = call.step === "extract" && capture.source ? plural(capture.source.paragraphs.length, "entry in", "entries in")
    : call.pieceIds !== null ? plural(call.pieceIds.length, "piece in", "pieces in") : null;
  const out = pieces !== null ? `${plural(pieces, "piece", "pieces")}${discards !== null ? ` and ${plural(discards, "discard", "discards")}` : ""} out` : null;
  const used = call.tokensIn === null && call.tokensOut === null ? null : `${tokens(call.tokensIn) || "unknown"} tokens in, ${tokens(call.tokensOut) || "unknown"} out`;
  return [call.recorded ? "recorded" : null, duration(call.durationMs) || "no time", read, out ?? used].filter((item): item is string => !!item).join(", ");
}

// The calls of a model step, above the list: one block per call, each with Prompt, Answer, and System prompt.
function Calls({ step, capture }: { step: StepView; capture: CaptureView }) {
  const one = step.calls.length === 1;
  return (
    <div className="mb-6" data-step-calls>
      {step.calls.map((call) => (
        <CallBlock key={call.file} call={call} name={one ? "The call" : `Call ${call.call ?? "?"}`} meta={callMeta(call, capture)} />
      ))}
    </div>
  );
}

function CallBlock({ call, name, meta }: { call: CallView; name: string; meta: string }) {
  const [view, setView] = useState("prompt");
  return (
    <div className="border-t border-line pt-3 pb-4 first:border-t-0" data-call={call.file}>
      <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3.5", call.recorded && "opacity-55")} data-recorded={call.recorded || undefined}>
        <span className="min-w-0 truncate" title={`calls/${call.file}`}>
          {name} <span className="text-[13px] text-muted-foreground">{call.model ?? "no model"}</span>
          {call.error && <span className="ml-2 text-[13px] text-muted-foreground">with an error</span>}
        </span>
        <span className="text-[13px] text-faint tabular-nums">{meta}</span>
      </div>
      <CallTabs call={call} view={view} onView={setView} className="mt-3" />
    </div>
  );
}

// The texts of one call: the sub-tabs Prompt, Answer, and System prompt, then the text of the tab that is on. view is
// "prompt", "answer", or "system".
export function CallTabs({ call, view, onView, className }: { call: CallView; view: string; onView: (view: string) => void; className?: string }) {
  const views = [{ value: "prompt", label: "Prompt" }, { value: "answer", label: "Answer" }, { value: "system", label: "System prompt" }];
  return (
    <TabsPrimitive.Root value={view} onValueChange={onView} className={className}>
      <TabsPrimitive.List aria-label="what the call shows" className="flex flex-wrap items-center gap-0.5">
        {views.map((item) => (
          <TabsPrimitive.Trigger key={item.value} value={item.value} data-call-view={item.value}
            className="h-[26px] cursor-pointer rounded-[7px] px-[9px] text-[13px] text-muted-foreground hover:text-foreground data-[state=active]:bg-muted data-[state=active]:text-foreground">
            {item.label}
          </TabsPrimitive.Trigger>
        ))}
      </TabsPrimitive.List>
      <TabsPrimitive.Content value="prompt"><pre className={TEXT_BOX}>{call.prompt ?? "The call record has no prompt."}</pre></TabsPrimitive.Content>
      <TabsPrimitive.Content value="answer">
        <pre className={TEXT_BOX}>{call.hasAnswer ? asText(call.answer) : call.error ? `No answer: ${call.error}` : call.text ?? "The call record has no answer."}</pre>
      </TabsPrimitive.Content>
      <TabsPrimitive.Content value="system"><pre className={TEXT_BOX}>{call.system ?? "The call record has no system prompt."}</pre></TabsPrimitive.Content>
    </TabsPrimitive.Root>
  );
}

// The raw files of a step, above the list: one row per file, the name in mono and the field on the right. A click
// shows its JSON.
function RawFiles({ blocks }: { blocks: Block[] }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="mb-6" data-step-raw>
      {blocks.map((block, index) => {
        const [name, field] = block.label.split("#");
        return (
          <div key={index} className="-mx-3 border-t border-line first:border-t-0" data-raw-file={block.label}>
            <button type="button" aria-expanded={open === index} onClick={() => setOpen(open === index ? null : index)}
              className={cn("grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3.5 rounded-[10px] px-3 py-3 text-left hover:bg-card", open === index && "bg-muted hover:bg-muted")}>
              <span className="truncate font-mono text-[12px]">{name}</span>
              <span className="text-[13px] text-faint">{field ? `#${field}` : name?.startsWith("calls/") ? "the call record" : ""}</span>
            </button>
            {open === index && <pre className={cn(TEXT_BOX, "mx-3 mt-1 mb-3")}>{asText(block.value)}</pre>}
          </div>
        );
      })}
    </div>
  );
}
