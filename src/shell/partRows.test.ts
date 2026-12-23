import { describe, expect, it } from 'vitest';
import { isPartReport, MAX_PARTS } from '../shared/partTokens.ts';
import { mergeParts, paintOf, searchParts, startsOpen } from './partRows.ts';

const card = { selector: '.card', name: '--pad', declared: 'var(--base)' };
const report = (...list: object[]) => ({ list, more: false }) as never;

describe('mergeParts', () => {
  it('lists one declaration once, with its value only where every page agrees', () => {
    const four = { ...card, value: '4px' };
    expect(mergeParts([report(four), report(four)]).list).toEqual([four]);
    expect(mergeParts([report(four), report({ ...card, value: '8px' })]).list).toEqual([card]);
  });

  it('keeps two selectors that set one name, and says there is more when any page had more', () => {
    const app = { ...card, selector: '#app' };
    expect(mergeParts([report(card), { list: [app], more: true }])).toEqual({ list: [card, app], more: true });
  });
});

describe('the list', () => {
  it('is searched by selector, name and value', () => {
    const app = { selector: '#app', name: '--tone', declared: '#123456' };
    expect(searchParts([card, app], 'card pad')).toEqual([card]);
    expect(searchParts([card, app], '#1234')).toEqual([app]);
    expect(searchParts([card, app], ' ')).toEqual([card, app]);
  });

  it('starts closed when long, unless searched', () => {
    expect([startsOpen(12, ''), startsOpen(13, ''), startsOpen(13, 'pad')]).toEqual([true, false, true]);
  });

  it('paints what comes to a colour', () => {
    expect(paintOf({ ...card, value: '#123456' })).toBe('#123456');
    expect(paintOf({ ...card, declared: 'teal', color: 'rgb(0, 128, 128)' })).toBe('rgb(0, 128, 128)');
    expect(paintOf(card)).toBeUndefined();
  });
});

describe('isPartReport', () => {
  it('takes a report and refuses one that isn’t fit to show', () => {
    expect(isPartReport({ list: [{ ...card, selector: 'main > .card' }], more: false })).toBe(true);
    expect(isPartReport({ list: [card] })).toBe(false);
    for (const bad of [{ selector: '.a{}' }, { selector: 3 }, { name: 'pad' }, { declared: 'url(x)' }, { value: 1 }])
      expect(isPartReport({ list: [{ ...card, ...bad }], more: false })).toBe(false);
    expect(isPartReport({ list: Array(MAX_PARTS + 1).fill(card), more: false })).toBe(false);
  });
});
