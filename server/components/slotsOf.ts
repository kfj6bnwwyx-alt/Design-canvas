// What each slot of one instance holds, told from the source places of what is in it (ElementSnapshot.contents). Which
// slot something is in can only be told where there is one place for it to be: one slot, all the props read, and none of
// a kind that can't be told that may hold something too. Where it can't be told who put a thing there, nothing is
// said of what the slot holds.

import {
  type ComponentDetail,
  type ComponentInfo,
  type Contents,
  NOTHING_SHOWN,
  type SlotRow,
} from '../../src/shared/components.ts';
import { parseSourcePlace, type SourcePlace } from '../../src/shared/sourcePlace.ts';

const inLines = (c: ComponentInfo, place: SourcePlace) =>
  place.file === c.file && place.line >= c.line && place.line <= c.end;

/** Whether the element is the outermost one of an instance of the component. */
function isRoot(one: ComponentInfo, { at, around }: Contents): boolean {
  const own = parseSourcePlace(at);
  if (!own || !inLines(one, own)) return false;
  const outer = parseSourcePlace(around);
  return !outer || !inLines(one, outer);
}

/** The name of one thing in it: a component a caller passed in, or text written where it is used. Else null. */
function nameOf(all: ComponentInfo[], one: ComponentInfo, held: Contents['held'][number]): string | null {
  const place = parseSourcePlace(held.source);
  if (!place) return null;
  if (one.uses.includes(place.file)) return held.text ? 'text' : null;
  const inner = all.filter((c) => inLines(c, place)).sort((a, b) => a.end - a.line - (b.end - b.line))[0];
  if (!inner || inner.page || inner.uses.includes(one.file)) return null;
  return inner.uses.some((file) => one.uses.includes(file)) ? inner.name : null;
}

function holdsOf(all: ComponentInfo[], one: ComponentInfo, { held, bare, more }: Contents): string | null {
  if (bare) return NOTHING_SHOWN;
  if (more || held.length === 0) return null;
  const names = held.map((h) => nameOf(all, one, h));
  return names.includes(null) ? null : [...new Set(names)].join(', ');
}

export function slotsOf(all: ComponentInfo[], detail: ComponentDetail, contents: Contents): SlotRow[] {
  const slots = detail.parts.filter((p) => p.kind === 'slot');
  if (!isRoot(detail, contents)) return [];
  const onlyOne = slots.length === 1 && !detail.unread && !detail.parts.some((p) => p.mayHold);
  const holds = onlyOne ? holdsOf(all, detail, contents) : null;
  return slots.map((p) => ({
    name: p.name,
    holds,
    usual: slots.length > 1 ? p.used.map((u) => u.value) : [],
  }));
}
