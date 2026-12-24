// Whether the one place an edit's classes are written is certain (SPEC.md section 6b): a rule, not a score. Pure.

import {
  type ClassSwap,
  type DirectAnswer,
  NOT_A_SWAP,
  NOT_PLACED,
  type NotASwap,
  type NotPlaced,
  swapsOf,
} from '../../src/shared/directSwap.ts';
import type { Edit } from '../../src/shared/edit.ts';
import type { PlacedSwap, SourceRefusal } from '../sourceFile.ts';
import type { PlaceKind } from './candidates.ts';
import type { PlacedClass } from './classLiterals.ts';
import { fitsTag, ownTag } from './tags.ts';

/** The one place in everything searched that gives the element its classes. */
export interface SolePlace {
  /** Relative to the project, with `/`; null in a folder outside it, which is never named. */
  file: string | null;
  /** The hash of the file as it was searched. */
  hash: string;
  line: number;
  kind: Exclude<PlaceKind, 'conditional'>;
  /** The classes and where they are, or null in a string that isn't written to. */
  classes: PlacedClass[] | null;
  /** The tag the list is on, null when it can't be told to be on one; undefined for a helper's string that is on none. */
  tag: string | null | undefined;
  commented: boolean;
  generated: string | null;
  /** Why the guard wouldn't write the file. */
  unwritable: SourceRefusal | null;
}

/** What a search came to. */
export interface SearchOutcome {
  /** Places that may give the element its classes, in anything searched. */
  count: number;
  /** Whether one of the classes to change is given by a condition somewhere, for an element like this one. */
  conditional: boolean;
  /** Why something may have been missed; null when everything was searched. */
  incomplete: 'tooMuch' | 'unread' | 'link' | null;
  /** The place, when there is just one, or one of several whose tag holds the element's text. */
  sole: SolePlace | null;
}

/** Where to write an edit: what `swapInSourceFile` takes, and the line to tell a person. */
export interface SwapPlan {
  file: string;
  line: number;
  hash: string;
  swaps: PlacedSwap[];
}

type Refused = Extract<DirectAnswer, { refused: unknown }>;

/** The answer that an edit isn't a direct swap, or that its place isn't certain. */
export function refusal(reason: NotASwap | NotPlaced, count = 0): Refused {
  const why = { ...NOT_A_SWAP, ...NOT_PLACED }[reason];
  return { refused: { reason, why, count } };
}

/** Why the one place isn't one to write to, whoever's file it is in; null when it is. */
function whyNotList({ kind, tag, commented }: SolePlace, html: string): NotPlaced | null {
  if (kind === 'part') return 'part';
  if (kind === 'string' || tag === null) return 'notList';
  if (commented) return 'comment';
  return tag === undefined || fitsTag(tag, ownTag(html)) ? null : 'tag';
}

/** Why the one place isn't one to write to; null when it is. */
function whyNotThere(place: SolePlace, html: string): NotPlaced | null {
  if (place.file === null) return 'outside';
  if (place.generated !== null) return 'generated';
  return whyNotList(place, html) ?? (place.unwritable === null ? null : 'file');
}

/** Each swap at its class's place in the list, or why one isn't there just once. */
function placed(swaps: ClassSwap[], classes: PlacedClass[]): PlacedSwap[] | 'repeated' | 'split' {
  const out: PlacedSwap[] = [];
  for (const swap of swaps) {
    const there = classes.filter((c) => c.name === swap.from);
    if (there.length !== 1) return there.length ? 'repeated' : 'split';
    out.push({ ...swap, offset: there[0].offset });
  }
  return out;
}

/** Why no one place is certain, whatever it is like; null when one is. */
function whyNotOne({ count, conditional, incomplete, sole }: SearchOutcome): NotPlaced | null {
  if (conditional) return 'conditional';
  // More than one is more than one, whatever else there may be.
  if (!sole && count > 1) return 'several';
  return incomplete ?? (sole ? null : 'none');
}

/** Where to write an edit, from what the search for its classes came to, or why it's Claude's. */
export function planSwap(edit: Edit, found: SearchOutcome): { plan: SwapPlan } | Refused {
  const direct = swapsOf(edit);
  if ('refused' in direct) return refusal(direct.refused);
  const { sole, count } = found;
  const why = whyNotOne(found) ?? (sole && whyNotThere(sole, edit.element?.html ?? ''));
  if (why) return refusal(why, count);
  if (!sole?.classes || sole.file === null) return refusal('none');
  const swaps = placed(direct.swaps, sole.classes);
  if (typeof swaps === 'string') return refusal(swaps, count);
  return { plan: { file: sole.file, line: sole.line, hash: sole.hash, swaps } };
}
