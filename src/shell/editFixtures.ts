// What the edit tests build on: elements, plain changes and a context with predictable ids.
import type { ElementSnapshot } from '../shared/protocol.ts';
import { type EditContext, formatEditId } from './edits.ts';

// Distinct elements need distinct selectors: within a group, the same selector and page is the same element.
export const el = (id: string) =>
  ({
    id,
    selector: id === 'b' ? '.card > .footer' : '.card > .header',
    classes: 'header',
    text: 'Recent orders',
    html: '<div class="header">Recent orders</div>',
    page: '/',
  }) as ElementSnapshot;

/** A change whose payload reads the same as its CSS (plain CSS, no framework classes). */
export const same = (from: string, to: string) => ({ from, to });

export const ctx = (verified?: EditContext['verified']): EditContext => {
  const ids = new Map<string, string>();
  return {
    framework: 'unknown',
    css: 'none',
    ...(verified && { verified }),
    idFor: (id) => {
      if (!ids.has(id)) ids.set(id, formatEditId(ids.size + 1, 'tst0'));
      return ids.get(id) ?? '';
    },
  };
};
