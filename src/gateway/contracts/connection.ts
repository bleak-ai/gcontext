import type { Source } from "./source.js";

// The shared boundary between a reader and the gateway. A reader lives in src/readers/. The extraction needs only its
// source conversion. Conversion reads no file and calls no model.

// The metadata of one model call. step: the step name. The trace writes it into the call file.
export type CallMetadata = { step: string };

// The model provider of a JSON call, as src/models/provider.ts gives it. Written here so the contracts import nothing
// of gcontext. metadata.mode: the name of the model runner.
export type ModelProvider = {
  metadata?: { mode: string };
  health: () => Promise<unknown>;
  generate: (input: { system?: string; prompt: string; response_format?: { type: "json_schema"; schema: unknown }; model?: string; metadata?: CallMetadata }) => Promise<unknown>;
};

// One line of a record. One JSON file gives one line. A JSONL file gives one line for each line of the file.
// origin: "<file name>" for a JSON file, "<file name>#<line number>" for a JSONL file.
export type RecordLine = { origin: string; value: unknown };

// What the record reader hands toSource. src/readers/record.ts makes it.
// id: the base name of the record file without its extension. The reader may take another id from the record.
// file: the absolute path of the record file. assets: the other files of the record folder, relative paths, sorted.
export type AdapterInput = { id: string; file: string; records: RecordLine[]; assets: string[] };

export type SourceAdapter = {
  // The format and its version: claude-code/2. The reader list knows the readers by it, and trace.json holds it.
  name: string;
  // Three to five sentences for the model: what this source is, what each kind of part means, what it lacks.
  about: string;
  toSource: (input: AdapterInput) => Source;
  // The handbook files that the session read, as the record names them (a path of the handbook, or an absolute path).
  // The capture gives the extract the index.md files of their folders. A reader with no such member: none.
  handbookReads?: (input: AdapterInput) => string[];
};
