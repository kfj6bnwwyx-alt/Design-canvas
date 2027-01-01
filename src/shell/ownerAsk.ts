// Asking the server where a selected element is written, and telling when it has to be asked again.

import { type ElementAsked, type Owner, UNKNOWN_WHYS } from '../shared/components.ts';
import { draftSlug } from '../shared/drafts.ts';
import { isObject, str } from '../shared/guards.ts';
import { acting } from './pageKey.ts';

export type Asked = Pick<ElementAsked, 'classes' | 'html' | 'text'> & {
  id: string;
  selector: string;
  source?: string | null;
  sourceWithin?: string | null;
};

export interface OwnerSubject {
  frameId: string;
  el: Asked;
  /** The project's build could say where each element is written, and this page doesn't. */
  couldMark: boolean;
}

/** What to ask about: nothing where the canvas doesn't say, and nothing in a draft, which no source file is behind. */
export function ownerSubject(
  selected: { frameId: string; el: Asked } | null,
  frames: { id: string; path: string }[],
  { componentsOn, canMarkSource }: { componentsOn: boolean; canMarkSource: boolean },
): OwnerSubject | null {
  const frame = selected && frames.find((f) => f.id === selected.frameId);
  if (!selected || !componentsOn || !frame || draftSlug(frame.path) !== null) return null;
  const { frameId, el } = selected;
  return { frameId, el, couldMark: canMarkSource && !el.source && !el.sourceWithin };
}

/** What an answer is kept by: the element, and what of it the answer goes by. */
export const ownerKey = ({ frameId, el }: Pick<OwnerSubject, 'frameId' | 'el'>): string =>
  JSON.stringify([frameId, el.id, el.selector, el.classes, el.source ?? null]);

const isLine = (v: unknown): v is number => Number.isSafeInteger(v);

/** Whether an answer has all that its kind says. */
function isOwner(v: unknown): v is Owner {
  if (!isObject(v)) return false;
  if (v.kind === 'unknown') return UNKNOWN_WHYS.some((why) => why === v.why);
  if (!str(v.file) || !isLine(v.line)) return false;
  if (v.kind === 'page') return true;
  return v.kind === 'component' && str(v.id) && str(v.name) && isLine(v.declaredAt) && isLine(v.uses);
}

/** Where an element is written; null when the server couldn't say. */
export async function askOwner(el: Asked, ask: typeof acting = acting): Promise<Owner | null> {
  const { classes, html, text, source = null } = el;
  try {
    const res = await ask('/__canvas/api/components/owner', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ classes, html, text, source }),
    });
    const said: unknown = res.ok ? await res.json() : null;
    return isOwner(said) ? said : null;
  } catch {
    return null;
  }
}
