#!/usr/bin/env node
// The gcontext command from any working folder. In a checkout it runs the sources (dev.js, with a TypeScript runner), also
// when a dist/ of an earlier build is there. In the installed package it runs the bundle in dist/. npm link and npm
// install -g link this file as the gcontext command. "gcontext hook" is the command of the Claude Code hooks: it runs at
// each turn, so it loads the small hook module only, and it never prints an error and never fails.
import { existsSync } from "node:fs";

const load = async (name) => existsSync(new URL("../src/cli/gcontext.ts", import.meta.url))
  ? (await import("./dev.js")).load(name) : import(new URL(`../dist/${name}.js`, import.meta.url).href);

if (process.argv[2] === "hook") {
  process.on("uncaughtException", () => process.exit(0));
  try {
    const { hookCommand } = await load("hook");
    await hookCommand(process.argv.slice(3));
  } catch { /* Nothing: a hook never blocks a session. */ }
} else {
  await load("cli");
}
