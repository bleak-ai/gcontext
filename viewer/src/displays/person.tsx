import * as React from "react";
import { Component, useEffect, useState, type ComponentType, type ReactNode } from "react";
import type { SavedDisplay } from "../../server/contract.js";
import { compileDisplay } from "./compile.ts";
import type { DisplayProps } from "./types.ts";

// The compiled displays of a person, by their code. A display compiles once for each page load.
const compiled = new Map<string, Promise<ComponentType<DisplayProps>>>();
export const compileOnce = (code: string) => {
  let found = compiled.get(code);
  if (!found) { found = compileDisplay(code, React); compiled.set(code, found); found.catch(() => compiled.delete(code)); }
  return found;
};

// An error of a display of a person shows in its place. The rest of the page keeps working.
class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() { return this.state.error ? <DisplayError title="This display stopped with an error." message={this.state.error.message} /> : this.props.children; }
}
const DisplayError = ({ title, message }: { title: string; message: string }) => (
  <div className="rounded-lg border border-dashed border-line-strong p-3.5" role="alert" data-display-error>
    <b className="font-semibold">{title}</b>
    <p className="mt-1 font-mono text-[12px] whitespace-pre-wrap text-bad">{message}</p>
  </div>
);

// A display of a person: its code compiled in the browser, inside the boundary.
export function PersonDisplay({ display, files, openFile }: DisplayProps & { display: SavedDisplay }) {
  const [state, setState] = useState<{ code: string; component?: ComponentType<DisplayProps>; error?: string } | null>(null);
  useEffect(() => {
    let live = true;
    compileOnce(display.code).then(
      (component) => live && setState({ code: display.code, component }),
      (error: unknown) => live && setState({ code: display.code, error: error instanceof Error ? error.message : String(error) }),
    );
    return () => { live = false; };
  }, [display.code]);
  if (!state || state.code !== display.code) return <p className="text-muted-foreground" aria-busy="true">Reading the display</p>;
  if (state.error !== undefined || !state.component) return <DisplayError title="This display does not compile." message={state.error ?? ""} />;
  const Display = state.component;
  return <div data-person-display={display.id}><Boundary key={display.id}><Display files={files} openFile={openFile} /></Boundary></div>;
}
