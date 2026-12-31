import { describe, expect, it } from 'vitest';
import type { ComponentReach } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { ctx, el, same } from './editFixtures.ts';
import { setReach, stampReach } from './editReach.ts';
import { sendState } from './editSending.ts';
import { type EditContext, findEdit, recordChange, type TrackedEdit } from './edits.ts';
import { mergeEdits } from './editsMerge.ts';

const subject = { name: 'Button', file: 'src/ui/Button.tsx', line: 3 };
const every: ComponentReach = { ...subject, reach: 'every' };
const marked = (id: string, more: Partial<ElementSnapshot> = {}): ElementSnapshot => ({
  ...el(id),
  source: 'src/ui/Button.tsx:5:5',
  ...more,
});
const of = (reach: ComponentReach | undefined): EditContext => ({ ...ctx(), reachOf: () => reach });
const add = (list: TrackedEdit[], e: ElementSnapshot, c = of(every), prop = 'gap', group = '', to = '20px') =>
  recordChange(list, e, prop, same('10px', to), same('10px', to), c, null, 'f1', group);
const reaches = (list: TrackedEdit[]) => list.map((t) => t.edit.componentReach?.reach);

describe('an edit’s reach', () => {
  it('is put on an edit of a certain component, and left off any other', () => {
    expect(add([], marked('a'))[0].edit.componentReach).toEqual(every);
    expect(add([], marked('a'), of(undefined))[0].edit).not.toHaveProperty('componentReach');
  });

  it('stays as chosen when the element is changed again', () => {
    const one = add([], marked('a'), of({ ...every, reach: 'one' }));
    expect(reaches(add(one, marked('a'), of(every), 'width'))).toEqual(['one']);
  });

  it('is changed on every edit of the element, and on no other', () => {
    const c = of(every);
    const list = add(
      add(add([], marked('a'), c), marked('a~v'), c, 'width', 'v1'),
      marked('b', { source: 'src/ui/Button.tsx:9:5' }),
      c,
    );
    const set = setReach(list, list[0].elementId, 'one');
    expect(reaches(set)).toEqual(['one', 'one', 'every']);
    expect(set[2]).toBe(list[2]);
    expect(setReach(set, list[0].elementId, 'one')).toBe(set);
  });

  it('makes a sent edit changed since sent', () => {
    const [t] = add([], marked('a'));
    const sent = { ...t.edit, status: 'pending' as const };
    expect(sendState(t, sent)).toBe('pending');
    expect(sendState(setReach([t], t.elementId, 'one')[0], sent)).toBe('changed');
  });

  it('is taken in a merge from the side that changed it', () => {
    const base = add([], marked('a'));
    const narrowed = setReach(base, base[0].elementId, 'one');
    const further = add(base, marked('a'), of(every), 'width');
    for (const merged of [mergeEdits(base, narrowed, further), mergeEdits(base, further, narrowed)]) {
      expect(reaches(merged)).toEqual(['one']);
      expect(merged[0].edit.changes).toHaveLength(2);
    }
  });

  it('is stamped on an edit made before the component was known, and never on one that was sent', () => {
    const bare = add([], marked('a'), of(undefined));
    const stamped = stampReach(bare, bare[0].elementId, every, () => true);
    expect(reaches(stamped)).toEqual(['every']);
    expect(stampReach(stamped, bare[0].elementId, every, () => true)).toBe(stamped);
    expect(stampReach(bare, bare[0].elementId, every, () => false)).toBe(bare);
    // What more is learnt later is added, and the person's choice is left alone.
    const narrowed = setReach(stamped, bare[0].elementId, 'one');
    const [more] = stampReach(narrowed, bare[0].elementId, { ...every, usedIn: 'src/Home.tsx:4:7' }, () => true);
    expect(more.edit.componentReach).toEqual({ ...every, reach: 'one', usedIn: 'src/Home.tsx:4:7' });
  });
});

describe('an edit that goes to every instance', () => {
  // The same tag of the component, on another instance of it, on another page.
  const other = marked('z', { selector: 'main > button', page: '/orders' });

  it('is the edit of each instance, so a second one changed is the same change', () => {
    const list = add([], marked('a'));
    expect(findEdit(list, other)).toBe(list[0]);
    const both = add(list, other, of(every), 'width');
    expect(both).toHaveLength(1);
    expect(both[0].edit.changes.map((c) => c.prop)).toEqual(['gap', 'width']);
    expect(both[0].edit.element?.selector).toBe('.card > .header');
  });

  it('is not, for an instance kept to itself, of another kind, or written elsewhere', () => {
    const list = add([], marked('a'));
    expect(findEdit(list, { ...other, html: '<div class="header ghost">' })).toBeUndefined();
    expect(findEdit(list, { ...other, source: 'src/ui/Button.tsx:9:5' })).toBeUndefined();
    expect(findEdit(setReach(list, list[0].elementId, 'one'), other)).toBeUndefined();
  });

  it('is not the edit a change goes into for an instance kept to itself', () => {
    const list = add([], marked('a'));
    const both = add(list, other, of({ ...every, reach: 'one' }), 'width');
    expect(reaches(both)).toEqual(['every', 'one']);
  });

  it('is not, for one kept to itself on another page that has the same selector', () => {
    const list = add([], marked('a'));
    const there = marked('z', { page: '/orders', selector: list[0].edit.element?.selector });
    expect(there.page).not.toBe(list[0].edit.element?.page);
    expect(reaches(add(list, there, of({ ...every, reach: 'one' }), 'width'))).toEqual(['every', 'one']);
    expect(add(list, there, { ...of(every), verified: () => true }, 'width')).toHaveLength(2);
    // On its own page, in another screen, it is the edit's own element.
    const here = marked('z', { selector: there.selector });
    expect(add(list, here, of({ ...every, reach: 'one' }), 'width')).toHaveLength(1);
  });

  it('is not once it is verified: the next change is of the element it is made on', () => {
    const list = add([], marked('a'));
    const after = add(list, other, { ...of(every), verified: () => true }, 'width');
    expect(after).toHaveLength(2);
  });
});

describe('the switch on an edit', () => {
  it('puts a reach on one that has none, so a sent one reads changed', () => {
    const list = add([], marked('a'), of(undefined));
    const sent = { ...list[0].edit, status: 'pending' as const };
    const [t] = setReach(list, list[0].elementId, 'one', subject);
    expect(t.edit.componentReach).toEqual({ ...subject, reach: 'one' });
    expect(sendState(t, sent)).toBe('changed');
    // With nothing known of its component there is nothing to put on it.
    expect(setReach(list, list[0].elementId, 'one')).toBe(list);
  });

  it('is taken by the next change once the edit is verified, which starts over', () => {
    const list = add([], marked('a'));
    const chosen = { ...of(undefined), verified: () => true };
    const one = {
      ...chosen,
      reachOf: (_: unknown, had = 'every' as ComponentReach['reach']) => ({ ...subject, reach: had }),
    };
    // Nothing chosen: as it was.
    expect(reaches(add(list, marked('a'), one, 'width'))).toEqual(['every']);
    const narrowed = add(list, marked('a'), { ...chosen, reachOf: () => ({ ...subject, reach: 'one' }) }, 'width');
    expect(reaches(narrowed)).toEqual(['one']);
    expect(narrowed[0].edit.changes.map((c) => c.prop)).toEqual(['width']);
  });
});

describe('an instance kept to itself under a change to every one', () => {
  const other = marked('z', { selector: 'main > button', page: '/orders' });
  const one = of({ ...every, reach: 'one' });

  it('keeps the value it had, which is no change until the other goes everywhere', () => {
    const list = add([], marked('a'));
    const kept = add(list, other, one, 'gap', '', '10px');
    expect(kept).toHaveLength(2);
    expect(kept[1].edit.changes).toMatchObject([{ prop: 'gap', from: '10px', to: '10px' }]);
    // Another property, another place, or its own edit alone: back to what it was is no change.
    expect(add(list, other, one, 'width', '', '10px')).toBe(list);
    expect(add(list, { ...other, source: 'src/ui/Button.tsx:9:5' }, one, 'gap', '', '10px')).toBe(list);
    expect(add(add([], other, one), other, one, 'gap', '', '10px')).toEqual([]);
  });
});
