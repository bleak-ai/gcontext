import type * as ReactModule from "react";
import type { ComponentType } from "react";
import type { DisplayProps } from "./types.ts";

// The example of the guide: the code block in the jsx fence of guide.md. The New display dialog pastes it, and the proof
// compiles it, so the guide has one example.
export function exampleOf(guide: string): string {
  return /```jsx\n([\s\S]*?)\n```/.exec(guide)?.[1] ?? "";
}

// The code of a display that a person pastes, as a component. The code is one React component named Display, in JSX,
// with no imports. Import lines and the words export and export default are dropped first, so a component written
// for a file works too. The JSX transform (sucrase) loads only here, at the first display of a person. The code runs
// with new Function and gets the React of the viewer. An error says what is wrong: a syntax error of the transform, or
// no function named Display.
export async function compileDisplay(code: string, react: typeof ReactModule): Promise<ComponentType<DisplayProps>> {
  let source = code
    .replace(/^\s*import\s[\s\S]*?\sfrom\s*["'][^"']+["'];?[ \t]*$/gm, "")
    .replace(/^\s*import\s*["'][^"']+["'];?[ \t]*$/gm, "");
  let name = "Display";
  const declared = /export\s+default\s+function\s+([A-Za-z_$][\w$]*)/.exec(source);
  const alone = /^\s*export\s+default\s+([A-Za-z_$][\w$]*)\s*;?[ \t]*$/m;
  if (declared) name = declared[1]!;
  else { const found = alone.exec(source); if (found) { name = found[1]!; source = source.replace(alone, ""); } }
  source = source.replace(/export\s+default\s+/g, "").replace(/^(\s*)export\s+/gm, "$1");
  const { transform } = await import("sucrase");
  const js = transform(source, { transforms: ["jsx", "typescript"], jsxRuntime: "classic", production: true }).code;
  const component = new Function("React", `${js}\n;return typeof ${name} !== "undefined" ? ${name} : undefined;`)(react) as unknown;
  if (typeof component !== "function") throw new Error(`No function named ${name}. Write: function Display({ files, openFile }) { ... }`);
  return component as ComponentType<DisplayProps>;
}
