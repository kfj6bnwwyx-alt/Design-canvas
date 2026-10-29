import type { Change, CssFramework, Edit, EditStatus, Framework } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

/** An edit plus the inspector id of the live element it came from (not part of the payload). */
export interface TrackedEdit {
  /** The canvas frame the element lives in. */
  frameId: string;
  elementId: string;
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

/** The CSS value a prop had (in this scope) before any change in this session, if it has been changed. */
export function originalValue(
  edits: TrackedEdit[],
  elementId: string,
  prop: string,
  scope: Scope | null,
): string | undefined {
  return edits.find((t) => t.elementId === elementId)?.values[changeKey(prop, scope?.media)]?.from;
}

/**
 * Record `prop` going from `css.from` to `css.to` on `el`, for all widths or
 * one breakpoint; `payload` is how the change reads in the payload (the same
 * CSS values, or framework classes). One edit per element; a prop changed
 * twice in the same scope keeps its first `from`. A change back to the
 * original CSS value drops it, and an edit with no changes left is dropped.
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
): TrackedEdit[] {
  const key = changeKey(prop, scope?.media);
  const existing = edits.find((t) => t.elementId === el.id);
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
    };
    return [...edits, { frameId, elementId: el.id, edit, values }];
  }
  if (!changes.length) return edits.filter((t) => t !== existing);
  return edits.map((t) => (t === existing ? { ...t, edit: { ...t.edit, changes }, values } : t));
}

/** The change with `offScale` set or cleared; the payload only carries the flag when it's true. */
function withFlag(c: Change, offScale: boolean | undefined): Change {
  const { offScale: _, ...rest } = c;
  return offScale ? { ...rest, offScale: true } : rest;
}

export function toPayload(edits: TrackedEdit[]): Edit[] {
  return edits.map((t) => t.edit);
}

/** Where an edit stands with Claude: not sent yet, changed since it was sent, or the server's status. */
export type SendState = 'unsent' | 'changed' | EditStatus;

export function sendState(t: TrackedEdit, sent: Edit | undefined): SendState {
  if (!sent) return 'unsent';
  if (JSON.stringify(sent.changes) !== JSON.stringify(t.edit.changes)) return 'changed';
  return sent.status;
}

/** Edits that need (re)sending: never sent, changed since, or failed and edited or retried. */
export function needsSending(edits: TrackedEdit[], sent: Record<string, Edit>): TrackedEdit[] {
  return edits.filter((t) => {
    const s = sendState(t, sent[t.edit.id]);
    return s === 'unsent' || s === 'changed' || s === 'failed';
  });
}
