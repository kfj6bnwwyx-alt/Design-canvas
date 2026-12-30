// Asking the server where a selected element is written, and telling when it has to be asked again.

import type { ElementAsked, Owner } from '../shared/components.ts';
import { isObject, str } from '../shared/guards.ts';

export type Asked = Pick<ElementAsked, 'classes' | 'html' | 'text'> & {
  id: string;
  selector: string;
  source?: string | null;
};

const KINDS = ['component', 'page', 'unknown'];

/** What an answer is kept by: the element, and what of it the answer goes by. */
export const ownerKey = (frameId: string, el: Asked): string =>
  JSON.stringify([frameId, el.id, el.selector, el.classes, el.source ?? null]);

const isOwner = (v: unknown): v is Owner => isObject(v) && str(v.kind) && KINDS.includes(v.kind);

export async function askOwner(el: Asked, ask: typeof fetch = fetch): Promise<Owner | null> {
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
