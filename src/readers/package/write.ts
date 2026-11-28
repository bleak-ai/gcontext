import { randomUUID } from "node:crypto";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { SessionPackage } from "./contract.js";

export async function writePackage(inbox: string, input: unknown): Promise<string> {
  const value = SessionPackage.parse(input);
  await mkdir(inbox, { recursive: true, mode: 0o700 });
  const target = resolve(inbox, `${value.session}.json`);
  const temporary = resolve(inbox, `.${value.session}.${randomUUID()}.next`);
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, target);
  return target;
}
