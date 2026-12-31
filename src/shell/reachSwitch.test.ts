import { describe, expect, it } from 'vitest';
import { ctx, el, same } from '../model/editFixtures.ts';
import { NO_ROUTES } from '../model/editPages.ts';
import { recordChange } from '../model/edits.ts';
import type { ComponentReach } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { standsAt, switchNote, switchOn } from './reachSwitch.ts';

const every: ComponentReach = { name: 'Button', file: 'src/ui/Button.tsx', line: 3, reach: 'every' };
const marked = (id: string, more: Partial<ElementSnapshot> = {}): ElementSnapshot => ({
  ...el(id),
  source: 'src/ui/Button.tsx:5:5',
  ...more,
});
const made = (reach?: ComponentReach) =>
  recordChange([], marked('a'), 'gap', same('1px', '2px'), same('1px', '2px'), { ...ctx(), reachOf: () => reach });
const on = (list: ReturnType<typeof made>, e: ElementSnapshot, verified = false, chosen?: 'every' | 'one') =>
  switchOn(list, e, '', NO_ROUTES, () => verified, chosen);
const other = marked('z', { selector: 'main > button', page: '/orders' });

describe('the edit a switch acts on', () => {
  it('is the element’s own, in whichever screen it is selected', () => {
    const list = made(every);
    for (const e of [marked('a'), marked('b2', { selector: '.card > .header' })]) {
      const s = on(list, e);
      expect(s).toEqual({ edit: list[0], elsewhere: false, done: false });
      expect(standsAt(s, undefined)).toBe('every');
      expect(switchNote(s, 'every', 'Button')).toBeNull();
    }
    expect(on([], other)).toEqual({ elsewhere: false, done: false });
    expect(standsAt(on([], other), 'one')).toBe('one');
  });

  it('is the other instance’s where the change is one with it, and says so', () => {
    const list = made(every);
    const s = on(list, other);
    expect(s).toMatchObject({ edit: list[0], elsewhere: true });
    expect(switchNote(s, 'every', 'Button')).toBe('This change is on every Button. It was made on Recent orders');
    // One kept to itself, or whose change is in the code already, has none of its own yet.
    expect(on(list, other, false, 'one').edit).toBeUndefined();
    expect(on(list, other, true).edit).toBeUndefined();
  });

  it('says a choice made once the change is in the code is for the next', () => {
    const s = on(made(every), marked('a'), true, 'one');
    expect(standsAt(s, 'one')).toBe('one');
    expect(switchNote(s, 'one', 'Button')).toBe('This is for your next change: the last one is in the code');
    expect(switchNote(s, 'every', 'Button')).toBeNull();
    // Before that the edit's own choice is what stands.
    expect(standsAt(on(made(every), marked('a')), 'one')).toBe('every');
  });
});
