import { describe, expect, it, vi } from 'vitest';
import type { ClickedElement, ElementSnapshot, InspectorMessage } from '../shared/protocol.ts';
import { MenuPicks, PICK_WITHIN } from './menuPicks.ts';

const el: ClickedElement = { id: 'e1', tag: 'button', selector: '#buy', classes: '', text: 'Buy', html: '<button>' };
const selected = (id: string, more: Partial<Extract<InspectorMessage, { type: 'selected' }>> = {}, selector = '#x') =>
  ({ type: 'selected', element: { id, selector } as ElementSnapshot, ...more }) as Extract<
    InspectorMessage,
    { type: 'selected' }
  >;

describe('MenuPicks', () => {
  it('gives what waits once, for that element in that screen', () => {
    const picks = new MenuPicks();
    const then = vi.fn();
    picks.wait('f1', el, then);
    expect(picks.taken('f2', selected('e1'))).toBeNull();
    expect(picks.taken('f1', selected('e9'))).toBeNull();
    expect(picks.taken('f1', selected('e1', { again: true }))).toBeNull();
    expect(picks.taken('f1', selected('e1'))).toBe(then);
    expect(picks.taken('f1', selected('e1'))).toBeNull();
  });

  it('knows the element by its selector on a page that loaded since', () => {
    const picks = new MenuPicks();
    const then = vi.fn();
    picks.wait('f1', el, then);
    expect(picks.taken('f1', selected('new', {}, '#buy'))).toBe(then);
  });

  it('drops what waited when the person picks something, or the page takes too long', () => {
    let now = 0;
    const picks = new MenuPicks(() => now);
    picks.wait('f1', el, vi.fn());
    expect(picks.taken('f1', selected('e1', { under: 'inspect' }))).toBeNull();
    expect(picks.taken('f1', selected('e1'))).toBeNull();
    picks.wait('f1', el, vi.fn());
    now = PICK_WITHIN + 1;
    expect(picks.taken('f1', selected('e1'))).toBeNull();
  });
});
