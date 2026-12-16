import { Button } from "./components/ui/button.tsx";

// What is left of the old sessions section of the instance page: small parts that other pages use.

export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);

// A path with the home folder of the server as ~.
export const homePath = (path: string, home?: string) => home && (path === home || path.startsWith(`${home}/`)) ? `~${path.slice(home.length)}` : path;

// Stop of the capture that runs, on the capture page.
export function StopButton({ storing, stopping, stop, size = "xs" }: { storing: boolean; stopping: boolean; stop: () => void; size?: "xs" | "default" }) {
  return (
    <Button variant="ghost" size={size} disabled={storing || stopping} onClick={stop} data-stop={storing ? "writing" : stopping ? "stopping" : "ready"}>
      {storing ? "Making the proposal" : stopping ? "Stopping" : "Stop"}
    </Button>
  );
}
