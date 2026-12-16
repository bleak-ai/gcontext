import { Fragment, useMemo, type MouseEvent, type ReactNode } from "react";
import { Lexer, type Token, type Tokens } from "marked";
import { cn } from "./lib/utils.ts";

// One Markdown view for the viewer: the files of the Handbook page, the prompts of How
// it works, and the rule texts of the Rules page. The lexer of marked cuts the text into tokens, and each token becomes a
// React element, so React escapes every text and no HTML string reaches the page.
// - HTML in a text never runs: a tag shows as its text, in mono (failure 16).
// - A link of a handbook file opens another .md file of the handbook in the Handbook mode, only when its path stays
//   inside the handbook (failure 17). A link to the web opens in a new tab. Any other link shows as text.
// - A prompt gives a blank view: each {{name}} becomes what it returns, a mark or a value (failure 18).

// Where a blank is: a paragraph alone, inside a line of text, or inside code.
export type Where = "block" | "inline" | "code";
export type BlankView = (name: string, where: Where) => ReactNode;
// The links of a handbook file: from, the path of the file in the handbook; href, the address of another file of the
// handbook; open, an action in place of the address. false: no link at all, for a text inside a button.
export type HandbookLinks = { from: string; href: (path: string) => string; open?: (path: string) => void };
type Links = HandbookLinks | null | false;
// added: the lines of the text that a change added (1 is the first line). Each block, list item, and table row that holds
// one of them is marked.
// notes: marked paragraphs of a file (the Files page): each with the lines it covers (1 is the first line), its kind, and
// a line that shows above it. A block at the top of the text that holds one of those lines is in the note; the blocks of
// one note that follow each other share one frame and one line.
export type MarkNote = { key: string; kind: "added" | "problem"; lines: readonly number[]; label: ReactNode };
export type MarkdownProps = { text: string; links?: Links; blank?: BlankView | null; className?: string; added?: readonly number[]; notes?: readonly MarkNote[] };
type Context = { links: Links; blank: BlankView | null; added?: ReadonlySet<number> };

// A blank: {{name}}. Outside code, any {{...}} is a blank: a prompt has the blanks that code fills (fill() of
// src/gateway/prompt.ts), and a template has blanks for the seed, such as {{one sentence: what the project is}}. Inside
// code, only a name of code is a blank, so a mention such as `{{...}}` stays as written.
const BLANK = /\{\{([^{}\n]+?)\}\}/;
const CODE_NAME = /^[A-Za-z0-9_-]+$/;
const ALONE = /^\s*\{\{([^{}\n]+?)\}\}\s*$/;

// ---------- links ----------

export type LinkTarget = { kind: "web"; href: string } | { kind: "file"; path: string } | { kind: "none"; why: string };
const WEB = /^https?:\/\//i;
const SCHEME = /^[a-z][a-z0-9+.-]*:/i;
// Where a link goes. A path is relative to the folder of the file. A path that leaves the handbook, an absolute path, a
// path that is not a .md file, and any scheme but http and https open nothing.
export function linkTarget(href: string, links: Links): LinkTarget {
  const value = href.trim();
  if (links === false) return { kind: "none", why: value };
  if (WEB.test(value)) return { kind: "web", href: value };
  if (!links || SCHEME.test(value) || value.startsWith("//")) return { kind: "none", why: `Not a file of the handbook: ${value}` };
  let path: string;
  try { path = decodeURIComponent(value.replace(/[?#].*$/, "")); } catch { return { kind: "none", why: `Not a file of the handbook: ${value}` }; }
  if (!path) return { kind: "none", why: value };
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0")) return { kind: "none", why: `Outside the handbook: ${value}` };
  const parts = links.from.split("/").slice(0, -1).filter(Boolean);
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part !== "..") { parts.push(part); continue; }
    if (!parts.length) return { kind: "none", why: `Outside the handbook: ${value}` };
    parts.pop();
  }
  if (!parts.length || !/\.md$/i.test(parts.at(-1)!) || parts.some((part) => part.startsWith("."))) return { kind: "none", why: `Not a page of the handbook: ${value}` };
  return { kind: "file", path: parts.join("/") };
}

// ---------- text ----------

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: "\u00a0" };
// The character references of a text, as the characters. React escapes the result again.
const decode = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, name: string) => {
  if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? all;
  const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code < 0x110000 && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : "\ufffd";
});

// A text with its blanks. Each blank is what the blank view gives, else the text stays as written.
function plain(text: string, context: Context, where: Where): ReactNode[] {
  if (!context.blank || !BLANK.test(text)) return [text];
  const out: ReactNode[] = [];
  text.split(BLANK).forEach((part, index) => {
    const node = index % 2 === 0 ? part : where === "code" && !CODE_NAME.test(part) ? `{{${part}}}` : context.blank!(part, where);
    if (typeof node === "string" && typeof out.at(-1) === "string") out[out.length - 1] += node;
    else if (node !== "") out.push(node);
  });
  return out;
}
// A list of children, each with its key.
const keyed = (nodes: ReactNode[]) => nodes.map((node, index) => <Fragment key={index}>{node}</Fragment>);

// ---------- inline ----------

function inline(tokens: Token[], context: Context): ReactNode[] {
  const out: ReactNode[] = [];
  // Plain texts next to each other join, so a text is one text node.
  let text = "";
  const flush = () => { if (text) out.push(...plain(text, context, "inline")); text = ""; };
  for (const token of tokens) {
    if (token.type === "escape") { text += token.text; continue; }
    if (token.type === "text" && !token.tokens?.length) { text += decode(token.text); continue; }
    flush();
    out.push(inlineToken(token, context));
  }
  flush();
  return keyed(out);
}

function inlineToken(token: Token, context: Context): ReactNode {
  switch (token.type) {
    case "text": return inline(token.tokens ?? [], context);
    case "strong": return <strong>{inline(token.tokens ?? [], context)}</strong>;
    case "em": return <em>{inline(token.tokens ?? [], context)}</em>;
    case "del": return <del>{inline(token.tokens ?? [], context)}</del>;
    case "codespan": return <code>{keyed(plain(token.text, context, "code"))}</code>;
    case "br": return <br />;
    case "html": return <span className="md-tag" data-md-tag="">{keyed(plain(token.text, context, "inline"))}</span>;
    case "link": return <Link token={token as Tokens.Link} context={context} />;
    case "image": { const image = token as Tokens.Image; return <span className="md-image" title={image.href}>{image.text || image.href}</span>; }
    case "checkbox": return <Check checked={(token as Tokens.Checkbox).checked} />;
    default: return token.raw;
  }
}

function Link({ token, context }: { token: Tokens.Link; context: Context }) {
  const target = linkTarget(token.href, context.links);
  const children = inline(token.tokens ?? [], context);
  if (target.kind === "web") return <a href={target.href} target="_blank" rel="noopener noreferrer" data-md-link="web" title={token.title || undefined}>{children}</a>;
  if (target.kind === "none" || !context.links) return <span className="md-link-off" data-md-link="none" title={target.kind === "none" && target.why ? target.why : undefined}>{children}</span>;
  const links = context.links, path = target.path;
  const open = links.open && ((event: MouseEvent) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return; event.preventDefault(); links.open!(path); });
  return <a href={links.href(path)} data-md-link="file" data-path={path} title={path} onClick={open || undefined}>{children}</a>;
}

const Check = ({ checked }: { checked?: boolean }) => <span className="md-task"><span aria-hidden="true">{checked ? "\u2611" : "\u2610"}</span><span className="visually-hidden">{checked ? "Done: " : "Not done: "}</span></span>;

// ---------- blocks ----------

const breaks = (raw: string) => raw.split("\n").length - 1;
// true: a line from first to the last line of raw is an added one.
function holds(context: Context, first: number, raw: string): boolean {
  if (!context.added) return false;
  for (let line = first, end = first + breaks(raw.replace(/\n+$/, "")); line <= end; line++) if (context.added.has(line)) return true;
  return false;
}
// line: the line of the text that the tokens start at.
function blocks(tokens: Token[], context: Context, line = 1): ReactNode[] {
  let at = line;
  return keyed(tokens.map((token) => {
    const start = at + breaks(/^\n*/.exec(token.raw)![0]);
    at += breaks(token.raw);
    const view = block(token, context, start);
    const whole = context.added && !["space", "def", "list", "table"].includes(token.type) && holds(context, start, token.raw.replace(/^\n+/, ""));
    return whole && token.type !== "text" ? <div className="md-added" data-md-added="">{view}</div> : view;
  }));
}

function block(token: Token, context: Context, line: number): ReactNode {
  switch (token.type) {
    case "space": case "def": return null;
    case "heading": {
      const Heading = `h${Math.min(6, Math.max(1, (token as Tokens.Heading).depth))}` as "h1";
      return <Heading>{inline(token.tokens ?? [], context)}</Heading>;
    }
    case "paragraph": {
      const alone = context.blank ? ALONE.exec(token.text) : null;
      if (alone) return context.blank!(alone[1]!, "block");
      // A paragraph with a blank can hold the text of the blank as blocks, so it is a div.
      return context.blank && BLANK.test(token.text) ? <div className="md-p">{inline(token.tokens ?? [], context)}</div> : <p>{inline(token.tokens ?? [], context)}</p>;
    }
    case "text": return token.tokens?.length ? inline(token.tokens, context) : keyed(plain(decode(token.text as string), context, "inline"));
    case "code": return <pre><code>{keyed(plain((token as Tokens.Code).text, context, "code"))}</code></pre>;
    case "blockquote": return <blockquote>{blocks(token.tokens ?? [], { ...context, added: undefined })}</blockquote>;
    case "list": {
      const list = token as Tokens.List;
      let at = line;
      const items = list.items.map((item) => {
        const first = at, nested = item.tokens.findIndex((part) => part.type === "list");
        at += breaks(item.raw);
        // The lines of the item itself: a nested list marks its own.
        const own = nested < 0 ? item.raw : "\n".repeat(breaks(item.tokens.slice(0, nested).map((part) => part.raw).join("").replace(/\n+$/, ""))) + ".";
        return <li className={holds(context, first, own) ? "md-added" : undefined} data-md-added={holds(context, first, own) ? "" : undefined}>{item.task && !item.tokens.some((part) => part.type === "checkbox") && <Check checked={item.checked} />}{item.tokens.some((part) => part.type === "list") ? nestedBlocks(item.tokens, context, first) : blocks(item.tokens, { ...context, added: undefined })}</li>;
      });
      return list.ordered ? <ol start={typeof list.start === "number" && list.start !== 1 ? list.start : undefined}>{keyed(items)}</ol> : <ul>{keyed(items)}</ul>;
    }
    case "checkbox": return <Check checked={(token as Tokens.Checkbox).checked} />;
    case "table": {
      const table = token as Tokens.Table;
      const align = (value: Tokens.TableCell["align"]) => value ? { textAlign: value } : undefined;
      return <table>
        <thead><tr className={holds(context, line, "") ? "md-added" : undefined}>{keyed(table.header.map((cell) => <th style={align(cell.align)}>{inline(cell.tokens, context)}</th>))}</tr></thead>
        <tbody>{keyed(table.rows.map((row, index) => <tr className={holds(context, line + 2 + index, "") ? "md-added" : undefined}>{keyed(row.map((cell) => <td style={align(cell.align)}>{inline(cell.tokens, context)}</td>))}</tr>))}</tbody>
      </table>;
    }
    case "hr": return <hr />;
    case "html": return <div className="md-tag" data-md-tag="">{keyed(plain((token as Tokens.HTML).text.replace(/\n+$/, ""), context, "inline"))}</div>;
    default: return <p>{token.raw}</p>;
  }
}

// The parts of a list item with a list in it: only that list marks its lines again.
function nestedBlocks(tokens: Token[], context: Context, line: number): ReactNode[] {
  let at = line;
  return keyed(tokens.map((token) => {
    const start = at + breaks(/^\n*/.exec(token.raw)![0]);
    at += breaks(token.raw);
    return block(token, token.type === "list" ? context : { ...context, added: undefined }, start);
  }));
}

// The front matter of a file, such as the name and the description of a skill, shows as written, above the text.
function frontMatter(text: string): { front: string | null; body: string; lines?: number } {
  const found = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  return found ? { front: found[1]!, body: text.slice(found[0].length), lines: breaks(found[0]) } : { front: null, body: text };
}

// The blocks at the top of a text, with the notes around the blocks that hold their lines.
function noted(tokens: Token[], context: Context, line: number, notes: readonly MarkNote[]): ReactNode[] {
  const out: ReactNode[] = [];
  let at = line, group: { note: MarkNote; views: ReactNode[] } | null = null;
  const close = () => { if (group) out.push(<div key={`note ${out.length}`} className="md-note" data-md-note={group.note.kind} data-note={group.note.key}><div className="md-note-line">{group.note.label}</div>{group.views}</div>); group = null; };
  tokens.forEach((token, index) => {
    const start = at + breaks(/^\n*/.exec(token.raw)![0]);
    at += breaks(token.raw);
    const end = start + breaks(token.raw.replace(/^\n+/, "").replace(/\n+$/, ""));
    const view = <Fragment key={index}>{block(token, context, start)}</Fragment>;
    if (token.type === "space" || token.type === "def") { (group ? group.views : out).push(view); return; }
    const note = notes.find((item) => item.lines.some((value) => value >= start && value <= end));
    if (group && note?.key !== group.note.key) close();
    if (note) { group ??= { note, views: [] }; group.views.push(view); }
    else out.push(view);
  });
  close();
  return out;
}

// A text as a page.
export function Markdown({ text, links = null, blank = null, className, added, notes }: MarkdownProps) {
  const { front, body, lines = 0 } = frontMatter(text);
  const tokens = useMemo(() => Lexer.lex(body, { gfm: true }), [body]);
  const context: Context = { links, blank, ...(added?.length && { added: new Set(added) }) };
  return <div className={cn("md", className)}>{front !== null && <pre className={cn("md-front", holds(context, 1, `${"\n".repeat(Math.max(0, lines - 1))}.`) && "md-added")} data-md-front="">{front}</pre>}{notes?.length ? noted(tokens, context, lines + 1, notes) : blocks(tokens, context, lines + 1)}</div>;
}

// One line of text, such as a rule: its inline Markdown only.
export function MarkdownInline({ text, links = null, blank = null, className }: MarkdownProps) {
  const tokens = useMemo(() => Lexer.lexInline(text, { gfm: true }), [text]);
  return <span className={cn("md-inline", className)}>{inline(tokens, { links, blank })}</span>;
}

// The exact text. blanks: each {{...}} shows in the accent.
export function RawText({ text, blanks = false, added }: { text: string; blanks?: boolean; added?: readonly number[] }) {
  if (added?.length) {
    const lines = new Set(added);
    return <pre className="md-raw" data-raw="">{keyed(text.split("\n").map((line, index) => lines.has(index + 1) ? <span className="md-added" data-md-added="">{`${line}\n`}</span> : `${line}\n`))}</pre>;
  }
  const parts = blanks ? text.split(/(\{\{[^{}\n]+?\}\})/) : [text];
  return <pre className="md-raw" data-raw="">{keyed(parts.map((part, index) => index % 2 ? <span className="md-raw-blank">{part}</span> : part))}</pre>;
}

// The switch of a text that shows whole: Read, the page, or Raw, the exact text.
export function ReadRaw({ raw, onRaw }: { raw: boolean; onRaw: (raw: boolean) => void }) {
  return <div className="rules-tabs md-switch" role="group" aria-label="Read or raw">
    <button type="button" aria-pressed={!raw} onClick={() => onRaw(false)}>Read</button>
    <button type="button" aria-pressed={raw} onClick={() => onRaw(true)}>Raw</button>
  </div>;
}
