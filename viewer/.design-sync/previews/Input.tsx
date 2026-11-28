import { Input } from "gcontext-trace-viewer";

export const Search = () => (
  <div className="w-[320px] bg-background p-4">
    <Input placeholder="Search sessions" />
  </div>
);

export const Filled = () => (
  <div className="w-[320px] bg-background p-4">
    <Input defaultValue="seo-site-2" />
  </div>
);
