import * as React from "react";
import { cn } from "../../lib/utils.ts";

// The one badge of the viewer: a status, a 7px dot plus a lowercase word, never a value. No ring, no fill, no border.
function Badge({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span data-slot="badge"
      className={cn("inline-flex w-fit shrink-0 items-center gap-2 whitespace-nowrap text-[13px] text-muted-foreground", className)}
      {...props} />
  );
}

export { Badge };
