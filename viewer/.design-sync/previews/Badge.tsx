import { Badge } from "gcontext-trace-viewer";

export const Status = () => (
  <div className="flex items-center gap-2 bg-background p-4">
    <Badge><span className="size-[7px] rounded-full bg-ok" />captured</Badge>
    <Badge><span className="size-[7px] rounded-full bg-warn" />running</Badge>
    <Badge><span className="size-[7px] rounded-full bg-bad" />failed</Badge>
    <Badge><span className="size-[7px] rounded-full bg-new" />new</Badge>
  </div>
);
