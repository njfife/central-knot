// One block of src/style.css as written, from its header to its closing brace, found by the header and a selector inside it:
// a test pins the rule it means wherever the block sits in the file, and wherever another block shares the header.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');

/** The first block headed exactly `header` (an at-rule such as `@media (max-height: 600px)`) that contains `selector`. */
export function cssBlock(header: string, selector: string): string {
  for (let start = css.indexOf(header); start >= 0; start = css.indexOf(header, start + 1)) {
    const open = start + header.length;
    if (!/^\s*\{/.test(css.slice(open, open + 8))) continue;
    for (let i = css.indexOf('{', open), depth = 0; i < css.length; i++) {
      if (css[i] === '{') depth++;
      else if (css[i] === '}' && --depth === 0) {
        if (css.slice(start, i + 1).includes(selector)) return css.slice(start, i + 1);
        break;
      }
    }
  }
  throw new Error(`style.css has no ${header} block containing ${selector}`);
}
