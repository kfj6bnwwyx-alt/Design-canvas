// What makes two elements alike (SPEC.md, "Show similar"): worked out from the page's DOM alone, so it holds for any
// framework and knows no component names. Plain functions; the page is read by src/inspector/similarMarks.ts.
//
// The rule: B is like A when it has the same tag, the same classes once the ones that come and go are left out, and
// children of the same kinds in the same order, two levels down. A class comes and goes when, among A and the siblings
// of A's tag and shape that share at least half their classes with it, some have it and some don't (`is-open`).
// Beside those, a variant of A counts too: built the same, with its classes but for one modifier swapped, added or left
// out (`btn-primary` for `btn-secondary`, `card--wide` beside `card`).

import { isObject, str } from './guards.ts';
import { MAX_SCREENS } from './proposal.ts';

/** What travels to every screen: a description of the element, not where it is, so other pages can answer too. */
export interface Likeness {
  tag: string;
  /** The classes one like it must have, and no others but those in `loose`. Sorted. */
  classes: string[];
  /** Classes one like it may have or not. */
  loose: string[];
  /** The element's own classes, as they are: what a variant differs from by one modifier. */
  own: string[];
  /** The kinds of its children, as `shapeOf` (src/inspector/similarMarks.ts) writes them. */
  shape: string;
}

/** An element as it is compared: its tag, its classes less those a framework toggles, and its shape. */
export interface Look {
  tag: string;
  classes: string[];
  shape: string;
}

/** The most matches outlined and counted in one screen. */
export const MAX_MATCHES = 200;
/** The most elements of the tag looked at in one screen. */
export const MAX_LOOKED = 5000;
/** The most classes of one element compared, and the most of each one's name. */
export const MAX_CLASSES = 80;
export const MAX_CLASS = 500;
export const MAX_SHAPE = 500;

/** Whether two elements share at least half of all the classes they have between them; two with none do. */
function mostlyShared(a: string[], b: string[]): boolean {
  const all = new Set([...a, ...b]);
  const shared = a.filter((c) => b.includes(c)).length;
  return shared * 2 >= all.size;
}

/** What to look for, from an element and its siblings. */
export function likenessOf(el: Look, siblings: readonly Look[]): Likeness {
  const kin = siblings.filter((s) => s.tag === el.tag && s.shape === el.shape && mostlyShared(s.classes, el.classes));
  const group = [el, ...kin];
  const seen = [...new Set(group.flatMap((g) => g.classes))].sort();
  const steady = seen.filter((c) => group.every((g) => g.classes.includes(c)));
  // Nothing they all have is nothing to go by: the element's own classes are, as they are.
  const [classes, loose] =
    steady.length || !seen.length ? [steady, seen.filter((c) => !steady.includes(c))] : [[...el.classes].sort(), []];
  return { tag: el.tag, classes, loose: loose.slice(0, MAX_CLASSES), own: [...el.classes].sort(), shape: el.shape };
}

/** Whether an element has the classes asked for, leaving out the loose ones: the cheap half of `isLike`. */
export function hasClassesOf(like: Likeness, classes: readonly string[]): boolean {
  const firm = new Set(classes.filter((c) => !like.loose.includes(c)));
  return firm.size === like.classes.length && like.classes.every((c) => firm.has(c));
}

/** Whether an element is like the one described. */
export const isLike = (like: Likeness, look: Look): boolean =>
  look.tag === like.tag && look.shape === like.shape && hasClassesOf(like, look.classes);

/** What a modifier class is a modifier of: the name up to its last `-`, `--` or `:`; null where it has none. */
export function stemOf(name: string): string | null {
  const at = Math.max(name.lastIndexOf('-'), name.lastIndexOf(':'));
  return name.slice(0, Math.max(at, 0)).replace(/-+$/, '') || null;
}

/** The classes only one side has, less those that come and go by themselves (a loose one with no kin to either). */
function differences(like: Likeness, classes: readonly string[]): [removed: string[], added: string[]] {
  const removed = like.own.filter((c) => !classes.includes(c));
  const added = classes.filter((c) => !like.own.includes(c));
  const all = [...like.own, ...classes];
  const kin = (c: string) => {
    const stem = stemOf(c);
    return stem !== null && all.some((o) => o !== c && (o === stem || stemOf(o) === stem));
  };
  const counts = (c: string) => !like.loose.includes(c) || kin(c);
  return [removed.filter(counts), added.filter(counts)];
}

/** Whether one modifier class is all that tells these classes from the selection's. */
export function hasVariantClasses(like: Likeness, classes: readonly string[]): boolean {
  const [removed, added] = differences(like, classes);
  const [out, came] = [removed[0], added[0]];
  if (removed.length > 1 || added.length > 1) return false;
  if (out !== undefined && came !== undefined) return stemOf(out) !== null && stemOf(out) === stemOf(came);
  if (came !== undefined) return like.own.includes(stemOf(came) ?? '');
  return out !== undefined && classes.includes(stemOf(out) ?? '');
}

/** Whether an element is a variant of the one described. */
export const isVariant = (like: Likeness, look: Look): boolean =>
  look.tag === like.tag && look.shape === like.shape && hasVariantClasses(like, look.classes);

const classList = (v: unknown): v is string[] =>
  Array.isArray(v) && v.length <= MAX_CLASSES && v.every((c) => str(c, MAX_CLASS));

/** Whether this is a whole description: a page says it, and the board sends it on to every other. */
/** A match the person took out of *Show similar*: never saved. */
export interface TakenOut {
  page: string;
  selector: string;
}

export const isLikeness = (v: unknown): v is Likeness =>
  isObject(v) &&
  str(v.tag, 1000) &&
  classList(v.classes) &&
  classList(v.loose) &&
  classList(v.own) &&
  str(v.shape, MAX_SHAPE);

/** How far an edit reaches, as Show similar last counted it. */
export interface SimilarReach {
  /**
   * Elements like the one edited, itself included, each page counted once however many screens show it: 1 is only this
   * one, more is probably a shared component or markup that repeats.
   */
  count: number;
  /** How many of them are variants: built the same, but for one modifier class. */
  variants?: number;
  /** The screens showing at least one of them. */
  screens: number;
  /** There may be more: a screen has over `MAX_MATCHES`, couldn't be counted, or hadn't answered yet. */
  atLeast?: true;
}

/** The most a count can say: every screen of a full board at its cap. */
const MAX_COUNT = (MAX_MATCHES + 1) * MAX_SCREENS;

/** A reach within what an edit may carry: a board filled by hand can hold more screens than Claude may add to. */
export function boundedReach({ count, variants, screens, atLeast }: SimilarReach): SimilarReach {
  const over = count > MAX_COUNT || screens > MAX_SCREENS;
  return {
    count: Math.min(count, MAX_COUNT),
    ...(variants && { variants: Math.min(variants, MAX_COUNT) }),
    screens: Math.min(screens, MAX_SCREENS),
    ...((atLeast || over) && { atLeast: true as const }),
  };
}

const countTo = (max: number, v: unknown): v is number =>
  Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max;

export const isSimilarReach = (v: unknown): v is SimilarReach =>
  isObject(v) &&
  countTo(MAX_COUNT, v.count) &&
  countTo(MAX_SCREENS, v.screens) &&
  (v.variants === undefined || countTo(MAX_COUNT, v.variants)) &&
  (v.atLeast === undefined || v.atLeast === true);
