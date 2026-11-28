import { basename, extname } from "node:path";
import { defineAdapter } from "../define.js";
import type { AdapterInput } from "../../gateway/contracts/connection.js";
import { Source } from "../../gateway/contracts/source.js";
import { SessionPackage, type SessionPackage as SessionPackageValue } from "./contract.js";
import { promptFile } from "../../gateway/prompt.js";

// The description of a session for the model, in the extraction and in the Preanalyse (about.md).
export const about = promptFile(new URL("./about.md", import.meta.url))();

export function packageValue(input: AdapterInput): SessionPackageValue {
  if (extname(input.file) !== ".json") throw new Error("A session package must be a .json file.");
  if (input.records.length !== 1) throw new Error(`A session package is one JSON file. ${input.file} has ${input.records.length} records.`);
  const value = SessionPackage.parse(input.records[0]!.value);
  const fileName = basename(input.file, extname(input.file));
  if (value.session !== fileName) throw new Error(`The package session "${value.session}" is not the file name "${fileName}".`);
  return value;
}

export function packageForHandbook(input: AdapterInput, handbook: string): SessionPackageValue {
  const value = packageValue(input);
  if (value.handbook !== handbook) throw new Error(`The package is for handbook "${value.handbook}", not "${handbook}".`);
  return value;
}

export function sourceOfPackage(value: SessionPackageValue): Source {
  // Use the same field order as the preview schema for prepared source digests.
  return Source.parse({
    id: value.session,
    ...(value.startedAt && { startedAt: value.startedAt }),
    ...(value.endedAt && { endedAt: value.endedAt }),
    paragraphs: value.parts.map((part, index) => ({ index, text: part.text, origin: part.origin, ...(part.kind && { kind: part.kind }), ...(part.at && { at: part.at }) })),
    excluded: value.excluded,
  });
}

export function toSource(input: AdapterInput): Source {
  return sourceOfPackage(packageValue(input));
}

export function packageState(value: SessionPackageValue, at = new Date()): "open" | "done" {
  if (value.ended) return "done";
  const activity = value.parts.map((part) => part.at).filter((time): time is string => !!time).map((time) => Date.parse(time));
  const last = activity.length ? Math.max(...activity) : Date.parse(value.sentAt);
  return at.getTime() - last >= value.quietMinutes * 60_000 ? "done" : "open";
}

// True when the record is a request (kind "request" of the package). A record that does not read is no request.
export function isRequest(input: AdapterInput): boolean {
  const value = input.records.length === 1 ? input.records[0]!.value : null;
  return !!value && typeof value === "object" && (value as { kind?: unknown }).kind === "request";
}

export function titleOf(input: AdapterInput): string | null {
  const value = packageValue(input);
  return value.title ?? value.parts[0]!.text.split(/\r?\n/)[0]!.trim();
}

export const packageAdapter = defineAdapter({ name: "package/1", about, toSource }, { guide: "src/readers/package/", title: titleOf });
