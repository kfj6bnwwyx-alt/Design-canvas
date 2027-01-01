import { reachPlace } from '../shared/componentReach.ts';
import type { Change, ComponentReach, CssFramework, Edit, Framework } from '../shared/edit.ts';
import { kindOf, sameKind } from '../shared/elementKind.ts';
import { coversPrivate } from '../shared/privateSelectors.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { SimilarReach } from '../shared/similar.ts';
import { isSourcePlace } from '../shared/sourcePlace.ts';
import { splitParts } from '../shared/valueParts.ts';
import type { CornerTokens } from './cornerTokens.ts';
import { type EditPages, NO_ROUTES } from './editPages.ts';
import { leftBy, startedAt, startedOver } from './editRestart.ts';
import { sameCssValueIn, unitsFor } from './unitSizes.ts';

/** An edit plus the inspector id of the live element it came from (not part of the payload). */
export interface TrackedEdit {
  /** The canvas frame the element lives in. */
  frameId: string;
  elementId: string;
  /**
   * Which screens share this edit: '' for the ordinary screens (it mirrors to
   * every one on its page), or a variant's frame id (it stays in that variant).
   */
  group: string;
  /** Another version of its page was sent instead: kept for reference, never sent or previewed. */
  notChosen?: true;
  /** Undo took an edit off the board that the source still has: this one puts the old value back (undoRebase.ts). */
  putBack?: true;
  /** Its element is in a dialog, menu or fixed box (inspector/inLayer.ts). */
  inLayer?: true;
  /** It said how far it went, and was put on an element whose component isn't known: its row says so (reanchor.ts). */
  reachDropped?: true;
  edit: Edit;
  /**
   * The raw CSS behind each change, keyed by `changeKey`. The payload may say
   * `pt-3 → pt-4`; previews, replays and "back to the original" need `12px → 16px`.
   */
  values: Record<string, ValuePair>;
}

/** Whether this edit is about a design token's own value, board-wide, rather than an element (tokenEdits.ts). */
export const isTokenTracked = (t: TrackedEdit): boolean => t.edit.token !== undefined;

/**
 * Whether this is an element edit on `page`, or on another address of its route where `pages` knows of one. A token's
 * edit is on no page: it is about a declaration.
 */
export const onPage = (t: TrackedEdit, page: string, pages: EditPages = NO_ROUTES): boolean =>
  t.edit.element !== undefined && pages.same(t.edit.element.page, page);

/** A change's two ends: payload values (classes or CSS) or raw CSS values. */
export interface Pair {
  from: string;
  to: string;
}

/** A change's raw CSS ends, and the token the page's own value came from before any change (not a preview's). */
export interface ValuePair extends Pair {
  fromToken?: string;
  /** A radius only: the token each corner came from on the page (`cornerTokens.ts`). */
  fromCorners?: CornerTokens;
}

/**
 * How a change reads in the payload, plus whether `to` is off the scale (see CssScale.onScale), the token `to` uses and
 * the token the value came from before (changes.ts in the payload: `token`, `fromToken`).
 */
export interface PayloadPair extends Pair {
  offScale?: boolean;
  token?: string;
  fromToken?: string;
  /** The class under a width variant that sets the prop at the screen's width (`md:p-6`); see `Change.overriddenBy`. */
  overriddenBy?: string;
}

export interface EditContext {
  framework: Framework;
  css: CssFramework;
  /**
   * The payload id for an element's edit. Must return the same id for the same
   * element: React may run state updaters twice.
   */
  idFor: (elementId: string) => string;
  /**
   * Whether an edit has been verified: it is in the source, so the next change to it starts from what it left
   * (editRestart.ts). Absent: none is.
   */
  verified?: (t: TrackedEdit) => boolean;
  /** Whether an edit that is in the source shows only by its preview (a new token no page uses). Absent: none does. */
  unshown?: (t: TrackedEdit) => boolean;
  /** Which addresses are one page for edits. Absent: each is its own. */
  pages?: EditPages;
  /** The component an element is written in and how far a change to it goes, where the component is certain. */
  reachOf?: (el: Pick<ElementSnapshot, 'id'>, had?: ComponentReach['reach']) => ComponentReach | undefined;
  /** How many elements are like this one, where Show similar has counted them. */
  similarOf?: (el: Pick<ElementSnapshot, 'page' | 'selector'>) => SimilarReach | undefined;
}

/** A breakpoint a change is limited to; null means all widths. */
export interface Scope {
  breakpoint: string;
  media: string;
}

/** One change per prop and scope. */
export const changeKey = (prop: string, media: string | null | undefined) => `${prop}|${media ?? ''}`;

/**
 * Whether another edit's change is previewed on this element under any of its own: one made at the same place of a
 * component, to every instance or to the rows of its list. Without a change of its own the element shows that one, so
 * going back to what the page had is itself a change.
 */
export function isUnderAnother(
  edits: TrackedEdit[],
  own: TrackedEdit | undefined,
  el: Pick<ElementRef, 'source'>,
  key: string,
  value: string,
  group: string,
): boolean {
  if (!el.source) return false;
  return edits.some((t) => {
    if (t === own || t.group !== group || t.notChosen || reachPlace(t.edit) !== el.source) return false;
    const reach = t.edit.componentReach;
    const theirs = t.values[key]?.to;
    return (reach?.reach === 'every' || !!reach?.inList) && theirs !== undefined && theirs !== value;
  });
}

const sameChange = (c: Change, prop: string, scope: Scope | null) =>
  c.prop === prop && (c.media ?? null) === (scope?.media ?? null);

/**
 * A short random tag for this page load, part of every edit id it makes
 * (`e_k3f9_01`), so ids never repeat across reloads, server restarts or
 * withdrawn edits, and a send never overwrites an older edit.
 */
const SESSION_TAG = Math.random().toString(36).slice(2, 6).padEnd(4, '0');

export function formatEditId(n: number, tag = SESSION_TAG): string {
  return `e_${tag}_${String(n).padStart(2, '0')}`;
}

/** What identifies an element across screens: the page's id for it, and its selector and page. */
export type ElementRef = Pick<ElementSnapshot, 'id' | 'selector' | 'page'> &
  Partial<Pick<ElementSnapshot, 'html' | 'source'>>;

/**
 * The edit on an element within a group: by the page's id for it, else by
 * selector and page, since the same element in another screen of the group
 * (or a forked copy of an edit) carries a different id. On another address of
 * its route the element also has to be of the same kind (its tag and classes),
 * as the page there finds it (inspector/anchors.ts).
 */
export function findEdit(
  edits: TrackedEdit[],
  el: ElementRef,
  group = '',
  pages: EditPages = NO_ROUTES,
): TrackedEdit | undefined {
  const here = (t: TrackedEdit) => t.group === group && t.edit.element?.selector === el.selector;
  return (
    edits.find((t) => t.elementId === el.id) ??
    edits.find((t) => here(t) && onPage(t, el.page)) ??
    edits.find((t) => here(t) && onSiblingOf(t, el, pages)) ??
    edits.find((t) => t.group === group && reaches(t, el))
  );
}

/**
 * Whether an edit that goes to every instance of a component is this element's too: written at the same tag of the
 * component, and of the same kind, since a variant's classes would make the change start from other values.
 */
export function reaches(t: TrackedEdit, el: Pick<ElementRef, 'html' | 'source'>): boolean {
  const { edit } = t;
  if (!el.source || edit.componentReach?.reach !== 'every' || reachPlace(edit) !== el.source) return false;
  const [mine, other] = [kindOf(edit.element?.html), kindOf(el.html)];
  return mine !== null && other !== null && sameKind(mine, other);
}

/**
 * The edit a change to the element goes into: `findEdit`'s, less another instance's edit where this one was kept to
 * itself, or where that one is in the source already.
 */
export function editFor(
  edits: TrackedEdit[],
  el: ElementSnapshot,
  group: string,
  ctx: EditContext,
): TrackedEdit | undefined {
  const t = findEdit(edits, el, group, ctx.pages);
  if (!t || isOwn(t, el, ctx.pages)) return t;
  return ctx.verified?.(t) || ctx.reachOf?.(el)?.reach === 'one' ? undefined : t;
}

/** Whether the edit was made on this very element, in whatever screen it is. */
export function isOwn(t: TrackedEdit, el: ElementRef, pages: EditPages = NO_ROUTES): boolean {
  if (t.elementId === el.id) return true;
  return t.edit.element?.selector === el.selector && (onPage(t, el.page) || onSiblingOf(t, el, pages));
}

/** Whether the edit is on an element of this kind, on another address of this one's route. */
export function onSiblingOf(t: TrackedEdit, el: Pick<ElementRef, 'page' | 'html'>, pages: EditPages): boolean {
  if (!t.edit.element || !pages.isSibling(t.edit.element.page, el.page)) return false;
  const [mine, other] = [kindOf(t.edit.element.html), kindOf(el.html)];
  return mine !== null && other !== null && sameKind(mine, other);
}

/**
 * The CSS value a prop had (in this scope) before any change in this session, if it has been changed: the value the
 * source holds if the edit has been `verified` (it is what a change goes back to now).
 */
export function originalValue(
  edits: TrackedEdit[],
  el: ElementRef,
  prop: string,
  scope: Scope | null,
  group = '',
  verified?: EditContext['verified'],
  pages?: EditPages,
): string | undefined {
  return originalIn(findEdit(edits, el, group, pages), prop, scope, verified);
}

/** The same of an edit already found. */
export function originalIn(
  t: TrackedEdit | undefined,
  prop: string,
  scope: Scope | null,
  verified?: EditContext['verified'],
): string | undefined {
  const value = t?.values[changeKey(prop, scope?.media)];
  return t && verified?.(t) ? value?.to : value?.from;
}

/**
 * The token the page itself used for a prop before this edit changed it: `{ token }` when the edit knows (`{}` when the
 * value came from none), nothing when it has not changed the prop. A snapshot taken under a preview names the preview's
 * token, or none, so this is read from the edit, as `originalValue` is. Another scope's change of the prop knows too.
 */
export function originalToken(
  edits: TrackedEdit[],
  el: ElementRef,
  prop: string,
  scope: Scope | null,
  group = '',
  verified?: EditContext['verified'],
  pages?: EditPages,
): { token?: string } | undefined {
  const t = findEdit(edits, el, group, pages);
  if (!t) return undefined;
  if (verified?.(t)) {
    const had = findChange(t.edit.changes, prop, scope);
    return had ? { ...(had.token && { token: had.token }) } : undefined;
  }
  return tokenKnown(t.values, prop, changeKey(prop, scope?.media));
}

/** What the edit holds of a prop: this scope's values, else another scope's. */
const pairOf = (values: Record<string, ValuePair>, prop: string, key: string): ValuePair | undefined =>
  values[key] ?? Object.entries(values).find(([k]) => k.startsWith(`${prop}|`))?.[1];

/** The tokens a radius's corners had on the page: the edit's to say once it has changed it, else the element's. */
function pageCorners(values: Record<string, ValuePair>, prop: string, key: string, el: ElementSnapshot) {
  if (prop !== 'border-radius') return undefined;
  const entry = pairOf(values, prop, key);
  return entry ? entry.fromCorners : el.cornerTokens;
}

/** A prop's values as the edit keeps them, with the token or the corners' tokens they came from. */
const pairNow = (pair: Pair, fromToken: string | undefined, fromCorners: CornerTokens | undefined): ValuePair => ({
  ...pair,
  ...(fromToken && { fromToken }),
  ...(fromCorners && { fromCorners }),
});

function tokenKnown(values: Record<string, ValuePair>, prop: string, key: string): { token?: string } | undefined {
  const entry = pairOf(values, prop, key);
  return entry ? { ...(entry.fromToken && { token: entry.fromToken }) } : undefined;
}

const isToken = ({ token }: PayloadPair, name: string | undefined): boolean => !!token && token === name;

/**
 * Whether a change from a token's value still writes that token, so that it replaces nothing: the class that writes the
 * variable (`bg-(--surface)/30`), or, in a value of several parts (a radius's corners), a part that is still it.
 */
export const stillWrites = (token: string, { css, payload }: { css: string; payload: string }): boolean =>
  payload.includes(`(${token})`) || (splitParts(css).length > 1 && css.includes(`var(${token})`));

/**
 * The token the page's value came from, which is the edit's to say and not the snapshot's (that may show a preview), and
 * the payload saying it only where the new value no longer writes it.
 */
function withPageToken(
  values: Record<string, ValuePair>,
  prop: string,
  key: string,
  { css, payload }: { css: ValuePair; payload: PayloadPair },
) {
  const known = tokenKnown(values, prop, key);
  const fromToken = known ? known.token : (css.fromToken ?? payload.fromToken);
  const replaced = fromToken && !stillWrites(fromToken, { css: css.to, payload: payload.to });
  return { fromToken, payload: withFromToken(payload, replaced ? fromToken : undefined) };
}

/** Whether a value of tokens comes to the classes it came from, so that there is nothing to change in the source. */
const sameClasses = (css: string, payload: PayloadPair, from: string): boolean =>
  css.includes('var(') && payload.to === from && !payload.overriddenBy;

/** The payload with the token its value came from set or cleared. */
function withFromToken({ fromToken: _, ...rest }: PayloadPair, fromToken: string | undefined): PayloadPair {
  return { ...rest, ...(fromToken && { fromToken }) };
}

/**
 * Record `prop` going from `css.from` to `css.to` on `el`, for all widths or
 * one breakpoint; `payload` is how the change reads in the payload (the same
 * CSS values, or framework classes). One edit per element; a prop changed
 * twice in the same scope keeps its first `from`, unless the edit has been
 * verified (`ctx.verified`): then the source holds it, so the change starts
 * over from what the edit left and the rest of its changes are let go
 * (editRestart.ts). A change back to the original CSS value drops it, and an
 * edit with no changes left is dropped.
 * `thread` links the edit to the comment thread it answers (suggest_edits); a
 * later change without one keeps the link.
 */
export function recordChange(
  edits: TrackedEdit[],
  el: ElementSnapshot,
  prop: string,
  start: ValuePair,
  firstPayload: PayloadPair,
  ctx: EditContext,
  scope: Scope | null = null,
  frameId = '',
  group = '',
  thread?: string,
): TrackedEdit[] {
  const key = changeKey(prop, scope?.media);
  const existing = editFor(edits, el, group, ctx);
  const { base, left } = baseFor(existing, el, ctx, key, findChange(existing?.edit.changes ?? [], prop, scope));
  const started = startedAt(start, firstPayload, left);
  const { css } = started;
  const prior = base?.edit.changes ?? [];
  const values = { ...base?.values };
  const { payload, fromToken } = withPageToken(values, prop, key, started);
  const original = values[key]?.from ?? css.from;
  // Back to the original value, or to the token it came from: nothing is changed any more.
  const same =
    sameCssValueIn(original, css.to, unitsFor(el, prop, existing)) ||
    isToken(payload, fromToken) ||
    sameClasses(css.to, payload, findChange(prior, prop, scope)?.from ?? payload.from);
  const backToOriginal = same && !isUnderAnother(edits, existing, el, key, css.to, group);
  const changes = backToOriginal ? dropChange(prior, prop, scope) : putChange(prior, prop, payload, scope);
  if (backToOriginal) delete values[key];
  else values[key] = pairNow({ from: original, to: css.to }, fromToken, pageCorners(values, prop, key, el));

  if (!existing) {
    if (!changes.length) return edits;
    const layer = el.inLayer && { inLayer: true as const };
    const fresh = withReachOf(newEdit(el, changes, ctx, thread), el, ctx);
    return [...edits, { frameId, elementId: el.id, group, edit: fresh, values, ...layer }];
  }
  if (!changes.length) return edits.filter((t) => t !== existing);
  // Editing a version that wasn't chosen brings it back into play.
  return edits.map((t) => {
    if (t !== existing) return t;
    const { notChosen: _, putBack: __, ...rest } = t;
    const from = describedAgain((base ?? t).edit, el);
    const next = { ...from, changes, ...counted(el, ctx), ...(thread && { thread }) } as Edit;
    // Started over, it goes as far as is chosen now, and no longer as the one in the source went.
    const edit = withReachOf(next, el, ctx, base !== existing);
    // Started over on another address of its route: it was made there, so it's found in that screen from now on.
    const moved = edit.element && !onPage(t, edit.element.page) && frameId ? { frameId } : {};
    return { ...rest, ...moved, edit, values };
  });
}

/**
 * What a change builds on: the edit as it is, or, once it has verified, as the source now has it (this change goes from
 * what it left there, and what else it changed is in the source too).
 */
function baseFor(
  existing: TrackedEdit | undefined,
  el: ElementSnapshot,
  ctx: EditContext,
  key: string,
  had: Change | undefined,
) {
  if (!existing || !ctx.verified?.(existing)) return { base: existing, left: undefined };
  return { base: startedOver(existing, described(el)), left: leftBy(existing, key, had) };
}

const findChange = (changes: Change[], prop: string, scope: Scope | null) =>
  changes.find((c) => sameChange(c, prop, scope));

function dropChange(prior: Change[], prop: string, scope: Scope | null): Change[] {
  const had = findChange(prior, prop, scope);
  return prior.filter((c) => c !== had);
}

/** The changes with this one added, or moved on from where it was: only its `to` changes. */
function putChange(prior: Change[], prop: string, payload: PayloadPair, scope: Scope | null): Change[] {
  const had = findChange(prior, prop, scope);
  // Moving on from where it was changes only its `to`, and whether the token it came from is still written.
  if (had) return prior.map((c) => (c === had ? movedOn(c, payload) : c));
  const change: Change = {
    prop,
    from: payload.from,
    to: payload.to,
    ...(scope && { breakpoint: scope.breakpoint, media: scope.media }),
    ...(payload.fromToken && { fromToken: payload.fromToken }),
  };
  return [...prior, withFlags(change, payload)];
}

function movedOn({ fromToken: _, ...c }: Change, payload: PayloadPair): Change {
  const { to, fromToken } = payload;
  return withFlags({ ...c, to, ...(fromToken && { fromToken }) }, payload);
}

function newEdit(el: ElementSnapshot, changes: Change[], ctx: EditContext, thread: string | undefined): Edit {
  return {
    id: ctx.idFor(el.id),
    framework: ctx.framework,
    css: ctx.css,
    element: described(el),
    changes,
    ...counted(el, ctx),
    status: 'pending',
    ...(thread && { thread }),
  };
}

/** The edit with the component it is in, where it has none yet: one chosen on it already stands. */
function withReachOf(edit: Edit, el: ElementSnapshot, ctx: EditContext, afresh = false): Edit {
  const had = edit.componentReach;
  const said = edit.element && (afresh || !had) ? ctx.reachOf?.(el, had?.reach) : undefined;
  return said ? ({ ...edit, componentReach: said } as Edit) : edit;
}

/** How far the edit reaches, where that has been counted. */
function counted(el: ElementSnapshot, ctx: EditContext): { similar?: SimilarReach } {
  const similar = ctx.similarOf?.(el);
  return similar ? { similar } : {};
}

/**
 * The edit with its element as the page says it now, where the project has named more to leave out of a page since it was
 * recorded: until then nobody but the person is given what it said (server/privateElement.ts).
 */
function describedAgain(edit: Edit, { page, selector, text, html, leftOut }: ElementSnapshot): Edit {
  const { element } = edit;
  if (!element || element.page !== page || element.selector !== selector) return edit;
  if (coversPrivate(element.leftOut, leftOut ?? [])) return edit;
  return { ...edit, element: { ...element, text, html, leftOut } };
}

/** Where the page says an element is written, where it says it in words the canvas takes; nothing is left of an older say. */
export const placed = (el: Pick<ElementSnapshot, 'source' | 'sourceWithin'>) => ({
  source: isSourcePlace(el.source) ? el.source : null,
  sourceWithin: isSourcePlace(el.sourceWithin) ? el.sourceWithin : undefined,
});

/** How the payload tells Claude which element it is, from the selection as it is now. */
export const described = (el: ElementSnapshot) => ({
  ...placed(el),
  page: el.page,
  selector: el.selector,
  classes: el.classes,
  text: el.text,
  html: el.html,
  leftOut: el.leftOut,
  similar: el.similar,
});

/** The change with `offScale`, `token` and `overriddenBy` set or cleared; the payload only carries them when they hold. */
function withFlags(c: Change, { offScale, token, overriddenBy }: PayloadPair): Change {
  const { offScale: _, token: __, overriddenBy: ___, ...rest } = c;
  return {
    ...rest,
    ...(offScale && { offScale: true as const }),
    ...(token && { token }),
    ...(overriddenBy && { overriddenBy }),
  };
}
