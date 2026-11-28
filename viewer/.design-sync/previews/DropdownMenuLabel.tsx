import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuItem, Button } from "gcontext-trace-viewer";

export const InMenu = () => (
  <div className="h-[200px] bg-background p-4">
    <DropdownMenu open modal={false}>
      <DropdownMenuTrigger asChild><Button variant="outline">Instance</Button></DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuLabel>Instances</DropdownMenuLabel>
        <DropdownMenuItem>seo-site-2</DropdownMenuItem>
        <DropdownMenuItem>recipes</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
);
