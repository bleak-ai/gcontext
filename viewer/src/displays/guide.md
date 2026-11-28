# Write a display for a gcontext handbook

A display is one React component named Display. gcontext gives it the files of the handbook. The display draws them in any way it wants. It only shows the handbook. It does not change it.

## Props

```text
files: HandbookFile[]      every file of the handbook (after the "Find a file" filter)
openFile(path: string)     opens that file in the file panel of the viewer

type HandbookFile = {
  path: string        // "modules/nomad-europe/index.md". The folders are the parts split by "/"
  size: number        // size in bytes
  date: string        // day of the last change, "2026-11-13"
  title: string       // the first "# " heading of the file, can be ""
  lead: string        // the first line of text under the title, can be ""
  sections: number    // number of "## " headings
  pending: string[]   // the captures whose proposal to review changes this file, [] if none
}
```

Most displays only need `pending.length`: more than 0 means a proposal to review changes the file.

## Rules

- Write one function named Display. JSX works.
- React is a global. Use React.useState, React.useMemo, React.useEffect.
- No import lines, no other libraries, no network calls.
- The folders are not fixed. Each handbook has its own. Build the folders from the paths. Do not expect names like "connections".
- Make each file clickable: onClick={() => openFile(file.path)}.
- Use the colors of the viewer, so the display looks like the rest of the page:
  var(--foreground) text, var(--muted-foreground) and var(--faint) quiet text,
  var(--background) page, var(--card) and var(--popover) panels,
  var(--line-strong) borders, var(--new) the mark of a proposal to review.
- Use inline styles, or a <style> element inside the component.
- The display gets the full width of the page. Keep it usable at phone width.

## Example

```jsx
function Display({ files, openFile }) {
  // Group the files by their top folder.
  const groups = React.useMemo(() => {
    const byTop = {};
    for (const f of files) {
      const top = f.path.includes("/") ? f.path.split("/")[0] : "top";
      (byTop[top] ||= []).push(f);
    }
    return Object.entries(byTop);
  }, [files]);

  // Each file is a chip. A bigger file gets bigger text.
  return (
    <div style={{ display: "grid", gap: 24 }}>
      {groups.map(([name, list]) => (
        <section key={name}>
          <h3 style={{ margin: "0 0 8px", fontSize: 14 }}>
            {name} <span style={{ color: "var(--faint)", fontWeight: 400 }}>{list.length}</span>
          </h3>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {list.map((f) => (
              <button key={f.path} title={f.path} onClick={() => openFile(f.path)}
                style={{ fontSize: 11 + Math.min(9, Math.sqrt(f.size) / 14), padding: "3px 10px",
                  borderRadius: 999, border: "1px solid var(--line-strong)", cursor: "pointer",
                  background: f.pending.length ? "var(--new)" : "var(--card)",
                  color: f.pending.length ? "var(--popover)" : "var(--foreground)" }}>
                {f.title || f.path.split("/").pop()}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
```
