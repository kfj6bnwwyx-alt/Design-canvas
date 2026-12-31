import { describe, expect, it } from 'vitest';
import { ctx, el } from '../model/editFixtures.ts';
import { editPagesFor } from '../model/editPages.ts';
import { recordChange } from '../model/edits.ts';
import type { Finding } from '../model/reloadForCheck.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { decided, graceOver, siblingAsk, siblingLines, siblingsSaid, worthReload } from './siblingChecks.ts';
import type { Check } from './verify.ts';

const prop = 'padding-top' as const;
const own: Check = { frameId: 'a', expected: { [prop]: '2px' } };
const at = (n: number, more: Partial<Check> = {}): Check => ({
  frameId: `f${n}`,
  expected: { [prop]: '2px' },
  sibling: `/orders/${n}`,
  ...more,
});
const differs = ({ frameId, sibling }: Check): Finding => ({ frameId, sibling, problem: 'x', prop, got: '1px' });
const missing = ({ frameId, sibling }: Check): Finding => ({ frameId, sibling, problem: 'x', missing: true });

describe('siblingAsk', () => {
  const pages = editPagesFor({ paths: [], patterns: ['/orders/:id'] });
  const title = {
    ...el('a'),
    page: '/orders/1',
    html: '<h1 class="title py-3">Order 1</h1>',
  } as ElementSnapshot;
  const css = { from: '12px', to: '16px' };
  const [t] = recordChange([], title, prop, css, { from: 'py-3', to: 'pt-4' }, ctx());

  it('says another address of the route is one, and which classes the edit replaced', () => {
    expect(siblingAsk(t, '/orders/2', pages)).toEqual({ sibling: true, changed: ['py-3'] });
    expect(siblingAsk(t, '/orders/1', pages)).toEqual({});
    expect(siblingAsk(t, undefined, pages)).toEqual({});
  });
});

describe('when to stop looking', () => {
  it('is a while after its own address shows it, for the others to catch up', () => {
    let now = 0;
    const over = graceOver([own, at(2)], () => now);
    expect(over([differs(own), differs(at(2))])).toBe(false);
    now = 5000;
    expect(over([differs(at(2))])).toBe(false);
    now = 6900;
    expect(over([differs(at(2))])).toBe(false);
    now = 7000;
    expect(over([differs(at(2))])).toBe(true);
  });

  it('starts again when its own address stops showing it', () => {
    let now = 0;
    const over = graceOver([own, at(2)], () => now);
    over([differs(at(2))]);
    now = 1900;
    over([differs(own)]);
    now = 2100;
    expect(over([differs(at(2))])).toBe(false);
  });

  it('is not yet when only the others can show it and none does', () => {
    const alone = at(2, { alone: [prop] });
    expect(decided([alone], [differs(alone)])).toBe(false);
    expect(decided([alone, at(3, { alone: [prop] })], [differs(alone)])).toBe(true);
  });
});

describe('worthReload', () => {
  it('takes an old value on any page, but an element that is not there only at its own address', () => {
    expect(worthReload(differs(at(2)))).toBe(true);
    expect(worthReload(missing(at(2)))).toBe(false);
    expect(worthReload(missing(own))).toBe(true);
    expect(worthReload({ ...differs(own), hidden: true })).toBe(false);
  });
});

describe('what a row says of the others', () => {
  it('names where it shows, where nothing is like it, and where an old value stays', () => {
    const checks = [own, at(2), at(3), at(4)];
    const said = siblingsSaid(checks, [missing(at(3)), differs(at(4))]);
    expect(said && siblingLines(said)).toEqual([
      'Also shows on /orders/2.',
      'Not on /orders/3: no element like it there.',
      '/orders/4 still shows padding-top 1px.',
    ]);
  });

  it('says nothing with no other address open, nor of one that did not answer', () => {
    expect(siblingsSaid([own], [])).toBeNull();
    const silent: Finding = { frameId: 'f2', sibling: '/orders/2', problem: 'x' };
    expect(siblingLines(siblingsSaid([own, at(2)], [silent]) ?? { also: [], without: [], still: [] })).toEqual([]);
  });

  it('says a page once, however many sizes it is open at', () => {
    const wide = at(2, { frameId: 'w' });
    expect(siblingsSaid([own, at(2), wide], [])?.also).toEqual(['/orders/2']);
    expect(siblingsSaid([own, at(2), wide], [differs(wide)])).toMatchObject({
      also: [],
      still: [{ page: '/orders/2' }],
    });
  });
});
