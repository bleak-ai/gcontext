// The two fonts of the pages: Geist and Geist Mono (latin, variable weight, OFL license in vendor/fonts).
// The faces are inline data, so a report works as one file, offline, and inside the sandboxed frame of the dashboard.
import { readFileSync } from 'node:fs';

let faces = null;

export function fontFaces() {
  if (faces != null) return faces;
  const face = (family, file) => {
    try {
      const data = readFileSync(new URL('../vendor/fonts/' + file, import.meta.url)).toString('base64');
      return `@font-face{font-family:"${family}";font-style:normal;font-display:swap;font-weight:100 900;src:url(data:font/woff2;base64,${data}) format("woff2")}`;
    } catch {
      return ''; // Without the files, the pages use the system fonts.
    }
  };
  faces = face('Geist', 'geist.woff2') + '\n' + face('Geist Mono', 'geist-mono.woff2') + '\n';
  return faces;
}
