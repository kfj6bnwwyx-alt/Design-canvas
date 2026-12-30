import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { sendState } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import { offerable, reanchored } from './reanchor.ts';

const snap = (over: Partial<ElementSnapshot> = {}) =>
  ({
    id: 'n-2',
    page: '/a',
    selector: 'main > button.new',
    classes: 'new',
    text: 'Save all',
    html: '<button class="new">Save all</button>',
    similar: 1,
    ...over,
  }) as ElementSnapshot;

const tracked = (id = 'e_1', selector = 'main > button.old'): TrackedEdit => ({
  frameId: 'f1',
  elementId: 'o-1',
  group: '',
  values: {},
  edit: {
    id,
    framework: 'unknown',
    css: 'none',
    status: 'pending',
    changes: [{ prop: 'padding-top', from: '8px', to: '10px' }],
    element: { source: null, page: '/a', selector, classes: 'old', text: 'Save', html: '<button>', similar: 1 },
  },
});

describe('reanchored', () => {
  it('moves the edit to the element picked, keeping its id and changes', () => {
    const t = reanchored(tracked(), snap(), 'f2');
    expect(t).toMatchObject({ frameId: 'f2', elementId: 'n-2' });
    expect(t.edit).toMatchObject({ id: 'e_1', changes: tracked().edit.changes });
    expect(t.edit.element).toMatchObject({ selector: 'main > button.new', text: 'Save all' });
  });

  it('reads as changed since sent, so it is sent again', () => {
    const sent = tracked().edit;
    expect(sendState(tracked(), sent)).toBe('pending');
    expect(sendState(reanchored(tracked(), snap(), 'f1'), sent)).toBe('changed');
  });

  it('leaves behind what it knew of the component it was in', () => {
    const t = tracked();
    const componentReach = { name: 'Button', file: 'src/ui/Button.tsx', line: 3, reach: 'one' as const };
    const inButton = { ...t, edit: { ...t.edit, componentReach } } as TrackedEdit;
    const moved = reanchored(inButton, snap({ source: 'src/pages/Home.tsx:9:3' }), 'f2');
    expect(moved.edit.element?.source).toBe('src/pages/Home.tsx:9:3');
    expect(moved.edit).not.toHaveProperty('componentReach');
  });

  it('is not offered an element another edit is on', () => {
    const t = tracked();
    const other = tracked('e_2', 'main > button.new');
    expect(offerable([t, other], t, [snap(), snap({ id: 'n-3', selector: 'main > a' })])).toHaveLength(1);
  });
});
