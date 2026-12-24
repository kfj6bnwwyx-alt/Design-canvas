// What kind of element a recorded opening tag is of: its tag and its classes, less those a framework toggles. Two
// addresses of one param route show different records, so an element there is told by its selector and its kind, never
// by its text (inspector/anchors.ts, and `findEdit` in shell/edits.ts).

import { stableClassNames } from './stateClasses.ts';

export interface ElementKind {
  tag: string;
  classes: string[];
}

const OPENING = /^<([\w-]+)((?:\s+[^\s=>"]+(?:="[^"]*")?)*)\s*\/?>/;
const CLASS = /\sclass="([^"]*)"/;
const ENTITIES: Record<string, string> = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&amp;': '&' };
const decoded = (text: string) => text.replace(/&(?:lt|gt|quot|amp);/g, (e) => ENTITIES[e]);

/** The kind a recorded outerHTML begins with; null where its opening tag isn't all there (it was clipped). */
export function kindOf(html: string | undefined): ElementKind | null {
  const opening = OPENING.exec(html ?? '');
  if (!opening) return null;
  const classes = CLASS.exec(opening[2])?.[1] ?? '';
  return { tag: opening[1].toLowerCase(), classes: stableClassNames(decoded(classes)) };
}

/**
 * Whether `got` is the kind `want` is. `changed` are classes an edit applied to source has replaced: those may be gone,
 * and what replaced them may be there, but every other class still has to be.
 */
export function sameKind(want: ElementKind, got: ElementKind, changed: readonly string[] = []): boolean {
  if (want.tag !== got.tag) return false;
  const has = new Set(got.classes);
  if (!want.classes.every((c) => has.has(c) || changed.includes(c))) return false;
  const known = new Set(want.classes);
  return changed.length > 0 || got.classes.every((c) => known.has(c));
}
