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
import type { PlacedClass } from './classLiterals.ts';

/** The one place in everything searched that holds the element's classes. */
export interface SolePlace {
  /** Relative to the project, with `/`; null in a folder outside it, which is never named. */
  file: string | null;
  /** The hash of the file as it was searched. */
  hash: string;
  line: number;
  /** The classes and where they are, or null when they're in a string that is no attribute's whole value. */
  classes: PlacedClass[] | null;
  /** The tag the list is on, null when it can't be told to be on one. */
  tag: string | null;
  commented: boolean;
  generated: string | null;
  /** Why the guard wouldn't write the file. */
  unwritable: SourceRefusal | null;
}

/** What a search came to. */
export interface SearchOutcome {
  /** Places holding exactly the element's classes, in anything searched. */
  count: number;
  /** Why something may have been missed; null when everything was searched. */
  incomplete: 'tooMuch' | 'unread' | 'link' | null;
  /** The place, when there is just one. */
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

/** An HTML tag's name, as against a component's (`Card`, `motion.div`), which renders what it likes. */
const HTML_TAG = /^[a-z][a-z0-9-]*$/;

/** Whether a list on this tag in the source can be the element's, whose markup is `html`. */
function fitsTag(tag: string, html: string): boolean {
  const own = /^\s*<([a-z][\w.-]*)/i.exec(html)?.[1].toLowerCase();
  return own !== undefined && (!HTML_TAG.test(tag) || tag === own);
}

/** Why the one place isn't one to write to; null when it is. */
function whyNotThere(place: SolePlace, html: string): NotPlaced | null {
  if (place.file === null) return 'outside';
  if (place.generated !== null) return 'generated';
  if (place.classes === null || place.tag === null) return 'notList';
  if (place.commented) return 'comment';
  if (!fitsTag(place.tag, html)) return 'tag';
  return place.unwritable === null ? null : 'file';
}

/** Each swap at its class's place in the list, or null if the list has one of them twice or not at all. */
function placed(swaps: ClassSwap[], classes: PlacedClass[]): PlacedSwap[] | null {
  const out: PlacedSwap[] = [];
  for (const swap of swaps) {
    const there = classes.filter((c) => c.name === swap.from);
    if (there.length !== 1) return null;
    out.push({ ...swap, offset: there[0].offset });
  }
  return out;
}

/** Where to write an edit, from what the search for its classes came to, or why it's Claude's. */
export function planSwap(edit: Edit, { count, incomplete, sole }: SearchOutcome): { plan: SwapPlan } | Refused {
  const direct = swapsOf(edit);
  if ('refused' in direct) return refusal(direct.refused);
  // More than one is more than one, whatever else there may be.
  if (count > 1) return refusal('several', count);
  if (incomplete) return refusal(incomplete, count);
  if (count === 0 || !sole) return refusal('none');
  const why = whyNotThere(sole, edit.element?.html ?? '');
  if (why || sole.file === null || !sole.classes) return refusal(why ?? 'notList', 1);
  const swaps = placed(direct.swaps, sole.classes);
  if (!swaps) return refusal('repeated', 1);
  return { plan: { file: sole.file, line: sole.line, hash: sole.hash, swaps } };
}
