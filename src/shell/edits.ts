import type { Change, CssFramework, Edit, Framework } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

/** An edit plus the inspector id of the live element it came from (not part of the payload). */
export interface TrackedEdit {
  /** The canvas frame the element lives in. */
  frameId: string;
  elementId: string;
  edit: Edit;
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

const sameChange = (c: Change, prop: string, scope: Scope | null) =>
  c.prop === prop && (c.media ?? null) === (scope?.media ?? null);

export function formatEditId(n: number): string {
  return `e_${String(n).padStart(2, '0')}`;
}

/** The value a prop had (in this scope) before any change in this session, if it has been changed. */
export function originalValue(
  edits: TrackedEdit[],
  elementId: string,
  prop: string,
  scope: Scope | null,
): string | undefined {
  return edits.find((t) => t.elementId === elementId)?.edit.changes.find((c) => sameChange(c, prop, scope))?.from;
}

/**
 * Record `prop` going from `from` to `to` on `el`, for all widths or one
 * breakpoint. One edit per element; a prop changed twice in the same scope
 * keeps its first `from`. A change back to the original value drops it, and
 * an edit with no changes left is dropped.
 */
export function recordChange(
  edits: TrackedEdit[],
  el: ElementSnapshot,
  prop: string,
  from: string,
  to: string,
  ctx: EditContext,
  scope: Scope | null = null,
  frameId = '',
): TrackedEdit[] {
  const existing = edits.find((t) => t.elementId === el.id);
  const prior = existing?.edit.changes ?? [];
  const had = prior.find((c) => sameChange(c, prop, scope));
  const original = had?.from ?? from;
  let changes: Change[];
  if (original === to) changes = prior.filter((c) => c !== had);
  else if (had) changes = prior.map((c) => (c === had ? { ...c, to } : c));
  else
    changes = [
      ...prior,
      { prop, from: original, to, ...(scope && { breakpoint: scope.breakpoint, media: scope.media }) },
    ];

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
      },
      changes,
      status: 'pending',
    };
    return [...edits, { frameId, elementId: el.id, edit }];
  }
  if (!changes.length) return edits.filter((t) => t !== existing);
  return edits.map((t) => (t === existing ? { ...t, edit: { ...t.edit, changes } } : t));
}

export function toPayload(edits: TrackedEdit[]): Edit[] {
  return edits.map((t) => t.edit);
}
