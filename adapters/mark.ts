// Putting each host element's place on it, as text beside its name (SPEC.md section 4). Pure.

import MagicString, { type SourceMap } from 'magic-string';
import { positionsIn, SOURCE_ATTRIBUTE, writeSourcePlace } from '../src/shared/sourcePlace.ts';
import type { Adapter, Parse } from './adapter.ts';

/** The map back, whose source is named from the file's own folder, as Vite reads one. */
const mapOf = (out: MagicString, file: string) =>
  out.generateMap({ source: file.slice(file.lastIndexOf('/') + 1), hires: 'boundary' });

/**
 * A file's code with the attribute on each host element, or null where there is nothing to add. `file` is relative to the
 * project, with `/`. No line is added, so every line keeps its number, and the map keeps the columns.
 */
export function marked(
  code: string,
  file: string,
  adapter: Adapter,
  parse: Parse,
): { code: string; map: SourceMap } | null {
  const positionOf = positionsIn(code);
  const out = new MagicString(code);
  for (const tag of adapter.tags(code, file, parse)) {
    const place = writeSourcePlace({ file, ...positionOf(tag.start) });
    if (place) out.appendLeft(tag.attributesAt, ` ${adapter.write(SOURCE_ATTRIBUTE, place)}`);
  }
  return out.hasChanged() ? { code: out.toString(), map: mapOf(out, file) } : null;
}
