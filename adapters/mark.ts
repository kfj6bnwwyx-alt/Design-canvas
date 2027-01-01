// Putting each host element's place on it, as text beside its name, and after the last line which components the file has
// (SPEC.md section 4). Pure.

import MagicString, { type SourceMap } from 'magic-string';
import { positionsIn, SOURCE_ATTRIBUTE, writeSourcePlace } from '../src/shared/sourcePlace.ts';
import type { Adapter, Parse } from './adapter.ts';

/** The map back, whose source is named from the file's own folder, as Vite reads one. */
const mapOf = (out: MagicString, file: string) =>
  out.generateMap({ source: file.slice(file.lastIndexOf('/') + 1), hires: 'boundary' });

const REGISTER = '__canvasComponents';

/** What says a file's components to the part in the page, or nothing for none, or where the name is taken. */
function said(code: string, file: string, components: string[], inPage: string | undefined): string {
  const isWritable = writeSourcePlace({ file, line: 1, column: 1 }) !== null;
  if (!inPage || !components.length || !isWritable || code.includes(REGISTER)) return '';
  const from = `import { register as ${REGISTER} } from ${JSON.stringify(inPage)};`;
  return `\n${from}\n${REGISTER}(${JSON.stringify(file)}, { ${components.join(', ')} });\n`;
}

/**
 * A file's code with the attribute on each host element, or null where there is nothing to add. `file` is relative to the
 * project, with `/`. No line is added above its last, so every line keeps its number, and the map keeps the columns.
 * `inPage` is the module its components are said to, if any.
 */
export function marked(
  code: string,
  file: string,
  adapter: Adapter,
  parse: Parse,
  inPage?: string,
): { code: string; map: SourceMap } | null {
  const positionOf = positionsIn(code);
  const out = new MagicString(code);
  const { tags, components } = adapter.read(code, file, parse);
  for (const tag of tags) {
    const place = writeSourcePlace({ file, ...positionOf(tag.start) });
    if (place) out.appendLeft(tag.attributesAt, ` ${adapter.write(SOURCE_ATTRIBUTE, place)}`);
  }
  out.append(said(code, file, components, inPage));
  return out.hasChanged() ? { code: out.toString(), map: mapOf(out, file) } : null;
}
