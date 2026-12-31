// The rules of the faces nothing on a page uses, which a last-seen snapshot is kept with (pageFonts.ts): a draft made of
// the page may use one. They have a limit. A face there is no room for gets a rule that can't load, so that a draft
// that uses it is seen to be drawn without it (missingFonts.ts) rather than in letters that stand in for it unsaid. Pure.

import { isFaceRules, MAX_SNAPSHOT_FACES } from '../shared/snapshots.ts';
import { type FaceDescriptor, normalFace } from './fontFaces.ts';

/** A face as its rule describes it, and the whole rule. */
export interface SpareFace extends FaceDescriptor {
  text: string;
}

/** What is kept for the rules that can't load, where not every face has room. */
const ROOM_FOR_STUBS = 20_000;

/** What several files share that hold one font at one weight, each for its own characters. */
const kindOf = (face: FaceDescriptor): string => {
  const { family, weight, style } = normalFace(face);
  return [family, weight, style].join('|');
};

/** Those that fit in `room`, one after another, a smaller one after one that doesn't. */
function fitting<T extends { text: string }>(faces: readonly T[], room: number): T[] {
  let left = room;
  return faces.filter(({ text }) => {
    if (!isFaceRules(text) || text.length + 1 > left) return false;
    left -= text.length + 1;
    return true;
  });
}

/** A rule that can't load for faces of one kind, for their characters alone where others of the kind are `there`. */
function stub(faces: readonly FaceDescriptor[], there: ReadonlySet<string>): { text: string } {
  const [{ family, weight, style }] = faces;
  const ranges = faces.map(({ range }) => range.replace(/\s+/g, ''));
  const range = there.has(kindOf(faces[0])) && ranges.every(Boolean) ? ranges.join(',') : '';
  const parts = Object.entries({
    'font-family': family,
    'font-weight': weight,
    'font-style': style,
    'unicode-range': range,
  })
    .filter(([, value]) => value)
    .map(([name, value]) => `${name}:${value}`);
  return { text: `@font-face{${parts.join(';')};src:url("data:,")}` };
}

/** The rules of `spare`, families in use first: another weight of one is what a change most often wants. */
export function spareFaces(spare: readonly SpareFace[], inUse: readonly FaceDescriptor[]): string {
  const families = new Set(inUse.map((face) => normalFace(face).family));
  const isInUse = (face: SpareFace) => families.has(normalFace(face).family);
  const ordered = [...spare.filter(isInUse), ...spare.filter((face) => !isInUse(face))];
  const whole = fitting(ordered, MAX_SNAPSHOT_FACES);
  if (whole.length === ordered.length) return whole.map(({ text }) => text).join('\n');
  const kept = fitting(ordered, MAX_SNAPSHOT_FACES - ROOM_FOR_STUBS);
  const there = new Set([...inUse, ...kept].map(kindOf));
  const cut = new Map<string, SpareFace[]>();
  for (const face of ordered) {
    if (!kept.includes(face)) cut.set(kindOf(face), [...(cut.get(kindOf(face)) ?? []), face]);
  }
  const stubs = fitting(
    [...cut.values()].map((faces) => stub(faces, there)),
    ROOM_FOR_STUBS,
  );
  // First, so that a rule of the same characters that does load is the one that counts.
  return [...stubs, ...kept].map(({ text }) => text).join('\n');
}
