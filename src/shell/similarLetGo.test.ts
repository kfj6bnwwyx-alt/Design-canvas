import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { ElementSelection } from './selection.ts';
import { isPicked, letGoOf, onItsPage, outcomeOf } from './similarLetGo.ts';

const el = (id: string, over: Partial<ElementSnapshot> = {}) =>
  ({
    id,
    page: '/cards',
    selector: `#${id}`,
    text: 'Orders 12 new',
    html: '<article class="card">',
    classes: 'card',
    ...over,
  }) as ElementSnapshot;

const selected: ElementSelection = { kind: 'element', frameId: 'f1', el: el('a') };
const subject = { elementId: 'a', frameId: 'f1', page: '/cards', selector: '#a' };

describe('letGoOf', () => {
  it('names the element Show similar looked from', () => {
    expect(letGoOf('f1', selected, subject)).toEqual({
      frameId: 'f1',
      el: { page: '/cards', selector: '#a', text: 'Orders 12 new', html: '<article class="card">' },
      name: 'Orders 12 new',
    });
  });

  it('says nothing when Show similar was off, or looked from another element or screen', () => {
    expect(letGoOf('f1', selected, null)).toBeNull();
    expect(letGoOf('f1', selected, { ...subject, elementId: 'b' })).toBeNull();
    expect(letGoOf('f2', selected, subject)).toBeNull();
    expect(letGoOf('f1', null, subject)).toBeNull();
  });
});

describe('outcomeOf', () => {
  it('picks the only match, lists several, and says none or no answer', () => {
    expect(outcomeOf([el('b')])).toEqual({ pick: el('b') });
    expect(outcomeOf([el('b'), el('c')])).toEqual({ looked: { state: 'choose', matches: [el('b'), el('c')] } });
    expect(outcomeOf([])).toEqual({ looked: { state: 'none' } });
    expect(outcomeOf(null)).toEqual({ looked: { state: 'silent' } });
  });
});

describe('picking', () => {
  const letGo = letGoOf('f1', selected, subject);
  if (!letGo) throw new Error('nothing let go');

  it('knows the element asked for when it is selected', () => {
    const picking = { ...letGo, picking: '#a' };
    expect(isPicked(picking, selected)).toBe(true);
    expect(isPicked(picking, { ...selected, frameId: 'f2' })).toBe(false);
    expect(isPicked(picking, { ...selected, el: el('b') })).toBe(false);
    expect(isPicked(letGo, selected)).toBe(false);
    expect(isPicked(picking, null)).toBe(false);
  });

  it('is only looked for on the page it was on', () => {
    expect(onItsPage(letGo, '/cards')).toBe(true);
    expect(onItsPage(letGo, '/other')).toBe(false);
  });
});
