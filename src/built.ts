// What differs between a checkout, which runs the TypeScript sources with tsx, and the installed package, which runs the
// bundle of scripts/build-package.mjs. The build gives GCONTEXT_BUILD a value, so the bundle holds no part of the checkout.
// In the bundle, import.meta.url of a source file is its place under dist/ (dist/src/..., dist/viewer/...), so a path from
// it finds the prompt files, the templates, and the skills there. The code files are at the top of dist/.
import { fileURLToPath } from "node:url";

declare const GCONTEXT_BUILD: string | undefined;

// The version of the code of the bundle, or undefined in a checkout.
export const BUILD: string | undefined = typeof GCONTEXT_BUILD === "string" ? GCONTEXT_BUILD : undefined;

const inDist = (name: string) => new URL(`../${name}.js`, import.meta.url);

// The arguments of node that run a source file as a process of its own. name: its code file in dist/.
export const nodeArgs = (source: URL, name: string): string[] =>
  typeof GCONTEXT_BUILD === "string" ? [fileURLToPath(inDist(name))] : ["--import", import.meta.resolve("tsx"), fileURLToPath(source)];

// A source file as a module of this process, when the code around it may be a bundle of Vite (the viewer config).
export async function importSource<T>(source: URL, name: string): Promise<T> {
  if (typeof GCONTEXT_BUILD === "string") return await import(inDist(name).href) as T;
  // else, not only a return: the build then leaves this part out.
  else return await (await import("tsx/esm/api")).tsImport(source.href, import.meta.url) as T;
}
