import { Button } from "gcontext-trace-viewer";

export const Variants = () => (
  <div className="flex items-center gap-2 bg-background p-4">
    <Button>Save rerun</Button>
    <Button variant="outline">Open source</Button>
    <Button variant="ghost">Discard</Button>
    <Button variant="link">Details</Button>
  </div>
);

export const Sizes = () => (
  <div className="flex items-center gap-2 bg-background p-4">
    <Button variant="outline">Default</Button>
    <Button variant="outline" size="sm">Small</Button>
    <Button variant="outline" size="xs">Extra small</Button>
  </div>
);
