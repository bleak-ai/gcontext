import * as React from "react";
import { cn } from "../../lib/utils.ts";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input type={type} data-slot="input"
      className={cn("flex h-8 w-full min-w-0 rounded-md border border-input bg-popover px-3 py-1 text-[13px] placeholder:text-faint", className)}
      {...props} />
  );
}

export { Input };
