import type { Change, CssFramework, Edit, EditStatus, Framework } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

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
  edit: Edit;
  /**
   * The raw CSS behind each change, keyed by `changeKey`. The payload may say
   * `pt-3 → pt-4`; previews, replays and "back to the original" need `12px → 16px`.
   */
  values: Record<string, Pair>;
}

/** A change's two ends: payload values (classes or CSS) or raw CSS values. */
export interface Pair {
  from: string;
  to: string;
}

/** How a change reads in the payload, plus whether `to` is off the scale (see CssScale.onScale). */
export interface PayloadPair extends Pair {
  offScale?: boolean;
}

export interface EditContext {
  framework: Framework;
  css: CssFramework;
  /**
   * The payload id for an element's edit. Must return the same id for the same
   * element: React may run state updaters twice.
   */
  idFor: (elementId: string) => string;
}

/** A breakpoint a change is limited to; null means all widths. */
export interface Scope {
  breakpoint: string;
  media: string;
}

/** One change per prop and scope. */
export const changeKey = (prop: string, media: string | null | undefined) => `${prop}|${media ?? ''}`;

const sameChange = (c: Change, prop: string, scope: Scope | null) =>
  c.prop === prop && (c.media ?? null) === (scope?.media ?? null);

/**
 * A short random tag for this page load, part of every edit id it makes
 * (`e_k3f9_01`), so ids never repeat across reloads, server restarts or
 * withdrawn edits, and a send never overwrites an older edit.
 */
export const SESSION_TAG = Math.random().toString(36).slice(2, 6).padEnd(4, '0');

export function formatEditId(n: number, tag = SESSION_TAG): string {
  return `e_${tag}_${String(n).padStart(2, '0')}`;
}

/** What identifies an element across screens: the page's id for it, and its selector and page. */
export type ElementRef = Pick<ElementSnapshot, 'id' | 'selector' | 'page'>;

/**
 * The edit on an element within a group: by the page's id for it, else by
 * selector and page, since the same element in another screen of the group
 * (or a forked copy of an edit) carries a different id.
 */
export function findEdit(edits: TrackedEdit[], el: ElementRef, group = ''): TrackedEdit | undefined {
  return (
    edits.find((t) => t.elementId === el.id) ??
    edits.find(
      (t) =>
        t.group === group && t.edit.element.selector === el.selector && pageOf(t.edit.element.page) === pageOf(el.page),
    )
  );
}

/** A page without its #hash: the same page, as samePage in board.ts compares them. */
const pageOf = (page: string) => page.split('#')[0];

/** The CSS value a prop had (in this scope) before any change in this session, if it has been changed. */
export function originalValue(
  edits: TrackedEdit[],
  el: ElementRef,
  prop: string,
  scope: Scope | null,
  group = '',
): string | undefined {
  return findEdit(edits, el, group)?.values[changeKey(prop, scope?.media)]?.from;
}

/**
 * Record `prop` going from `css.from` to `css.to` on `el`, for all widths or
 * one breakpoint; `payload` is how the change reads in the payload (the same
 * CSS values, or framework classes). One edit per element; a prop changed
 * twice in the same scope keeps its first `from`. A change back to the
 * original CSS value drops it, and an edit with no changes left is dropped.
 * `thread` links the edit to the comment thread it answers (suggest_edits); a
 * later change without one keeps the link.
 */
export function recordChange(
  edits: TrackedEdit[],
  el: ElementSnapshot,
  prop: string,
  css: Pair,
  payload: PayloadPair,
  ctx: EditContext,
  scope: Scope | null = null,
  frameId = '',
  group = '',
  thread?: string,
): TrackedEdit[] {
  const key = changeKey(prop, scope?.media);
  const existing = findEdit(edits, el, group);
  const prior = existing?.edit.changes ?? [];
  const had = prior.find((c) => sameChange(c, prop, scope));
  const values = { ...existing?.values };
  const original = values[key]?.from ?? css.from;
  let changes: Change[];
  if (original === css.to) {
    changes = prior.filter((c) => c !== had);
    delete values[key];
  } else if (had) {
    changes = prior.map((c) => (c === had ? withFlag({ ...c, to: payload.to }, payload.offScale) : c));
    values[key] = { from: original, to: css.to };
  } else {
    const change: Change = {
      prop,
      from: payload.from,
      to: payload.to,
      ...(scope && { breakpoint: scope.breakpoint, media: scope.media }),
    };
    changes = [...prior, withFlag(change, payload.offScale)];
    values[key] = { from: original, to: css.to };
  }

  if (!existing) {
    if (!changes.length) return edits;
    const edit: Edit = {
      id: ctx.idFor(el.id),
      framework: ctx.framework,
      css: ctx.css,
      element: {
        source: null,
        page: el.page,
        selector: el.selector,
        classes: el.classes,
        text: el.text,
        html: el.html,
        similar: el.similar,
      },
      changes,
      status: 'pending',
      ...(thread && { thread }),
    };
    return [...edits, { frameId, elementId: el.id, group, edit, values }];
  }
  if (!changes.length) return edits.filter((t) => t !== existing);
  // Editing a version that wasn't chosen brings it back into play.
  return edits.map((t) => {
    if (t !== existing) return t;
    const { notChosen: _, ...rest } = t;
    return { ...rest, edit: { ...t.edit, changes, ...(thread && { thread }) }, values };
  });
}

/** The change with `offScale` set or cleared; the payload only carries the flag when it's true. */
function withFlag(c: Change, offScale: boolean | undefined): Change {
  const { offScale: _, ...rest } = c;
  return offScale ? { ...rest, offScale: true } : rest;
}

/** The payload: each edit as Claude gets it, named after its variant when it came from one. */
export function toPayload(
  edits: TrackedEdit[],
  variantName: (group: string) => string | undefined = () => undefined,
): Edit[] {
  return edits.map((t) => {
    const name = t.group ? variantName(t.group) : undefined;
    return name ? { ...t.edit, variant: name } : t.edit;
  });
}

/**
 * Copies of the edits `source` shows (its group, on its page) for a new
 * variant, so it starts as the same version and only later differences count.
 * Copies get their own ids; their element ids are synthetic until the
 * variant's page reports its own (findEdit matches them by selector meanwhile).
 */
export function forkEdits(
  edits: TrackedEdit[],
  sourceGroup: string,
  page: string,
  variantId: string,
  idFor: (elementId: string) => string,
  samePage: (a: string, b: string) => boolean,
  inSource: (t: TrackedEdit) => boolean = () => false,
): TrackedEdit[] {
  // Only what the source previews: not edits already in the source (the variant's page shows those anyway).
  return edits
    .filter((t) => t.group === sourceGroup && samePage(t.edit.element.page, page) && !t.notChosen && !inSource(t))
    .map((t) => {
      const elementId = `${t.elementId}~${variantId}`;
      const { notChosen: _, ...rest } = t;
      return { ...rest, frameId: variantId, group: variantId, elementId, edit: { ...t.edit, id: idFor(elementId) } };
    });
}

/** Bring a page's versions back into play (the chosen variant was discarded). */
export function unchoose(
  edits: TrackedEdit[],
  page: string,
  samePage: (a: string, b: string) => boolean,
): TrackedEdit[] {
  return edits.map((t) => {
    if (!t.notChosen || !samePage(t.edit.element.page, page)) return t;
    const { notChosen: _, ...rest } = t;
    return rest;
  });
}

/** Where an edit stands with Claude: not sent yet, changed since it was sent, or the server's status. */
export type SendState = 'unsent' | 'changed' | EditStatus;

export function sendState(t: TrackedEdit, sent: Edit | undefined): SendState {
  if (!sent) return 'unsent';
  if (JSON.stringify(sent.changes) !== JSON.stringify(t.edit.changes)) return 'changed';
  return sent.status;
}

/**
 * Edit ids on pages with more than one version (edits from the ordinary
 * screens and a variant, or several variants) where none has been chosen:
 * sending them all would ask Claude for two versions of the same thing.
 */
export function undecided(
  edits: TrackedEdit[],
  samePage: (a: string, b: string) => boolean,
  inSource: (t: TrackedEdit) => boolean = () => false,
): Set<string> {
  // In play: neither set aside as not chosen nor already in the source.
  const live = edits.filter((t) => !t.notChosen && !inSource(t));
  const out = new Set<string>();
  for (const t of live) {
    const page = t.edit.element.page;
    const groups = new Set(live.filter((e) => samePage(e.edit.element.page, page)).map((e) => e.group));
    if (groups.size > 1) out.add(t.edit.id);
  }
  return out;
}

/** Edits that need (re)sending: never sent, changed since, or failed; never a version not chosen or not yet picked. */
export function needsSending(
  edits: TrackedEdit[],
  sent: Record<string, Edit>,
  held: Set<string> = new Set(),
): TrackedEdit[] {
  return edits.filter((t) => {
    if (t.notChosen || held.has(t.edit.id)) return false;
    const s = sendState(t, sent[t.edit.id]);
    return s === 'unsent' || s === 'changed' || s === 'failed';
  });
}

/** Mark one group's edits on a page as the chosen version, every other group's on that page as not chosen. */
export function chooseVersion(
  edits: TrackedEdit[],
  group: string,
  page: string,
  samePage: (a: string, b: string) => boolean,
  inSource: (t: TrackedEdit) => boolean = () => false,
): TrackedEdit[] {
  return edits.map((t) => {
    // Edits already in the source aren't a version to choose between.
    if (!samePage(t.edit.element.page, page) || inSource(t)) return t;
    const { notChosen: _, ...rest } = t;
    return t.group === group ? rest : { ...rest, notChosen: true };
  });
}
