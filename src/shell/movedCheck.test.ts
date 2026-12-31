import { describe, expect, it } from 'vitest';
import type { MatchRead } from '../shared/makeComponent.ts';
import { looks, seen, styled } from './makeForm.testing.ts';
import { headline, isSettled, type Looked, moved, movedOnBoard, notesOf } from './movedCheck.ts';

const at = (y: number): Partial<MatchRead> => ({ rect: { x: 0, y, width: 200, height: 50 } });
const A = seen('.a', 'Lamp', at(0));
const B = seen('.b', 'Desk', at(60));
const C = seen('.c', 'Chair', at(120));
const sized = (m: MatchRead, size: Partial<MatchRead['rect']>): MatchRead => {
  const rect = { ...m.rect, ...size };
  return { ...m, rect, look: looks(m.parts[0].value, [rect.width, rect.height]) };
};
const looking = (m: MatchRead, look: Partial<MatchRead['look']>): MatchRead => ({
  ...m,
  look: { ...looks(m.parts[0].value, [200, 50]), ...look },
});

describe('moved', () => {
  it('allows a pixel of place, and says apart what looks the same in another', () => {
    expect(moved([A], [sized(A, { y: 0.8 })])).toMatchObject({ same: 1, differ: [], shifted: 0, unchecked: 0 });
    const down = [sized(A, { height: 70 }), sized(B, { y: 80 }), C];
    expect(moved([A, B, C], down)).toMatchObject({
      same: 1,
      shifted: 1,
      differ: [{ page: '/', selector: '.a', what: ['height 70px, was 50px'] }],
    });
  });

  it('goes by order among the matches, whatever they are found by now', () => {
    const again = [A, B, C].map((m, i) => ({ ...m, selector: `li:nth-child(${i + 1})`, source: 'src/x.tsx:1:1' }));
    expect(moved([A, B, C], again)).toMatchObject({ same: 3, differ: [] });
    // Two that changed places say each other's words.
    const swapped = [B, A].map((m, i) => ({ ...m, rect: [A, B][i].rect }));
    expect(moved([A, B], swapped)).toMatchObject({ differ: [{}, {}], onlyWords: 2 });
  });

  it('is different by what is inside, too', () => {
    const inside = { ...A, look: styled(A.look ?? looks(''), { 'font-weight': '400' }) };
    expect(moved([A], [inside]).differ[0].what).toContain('p in it: font-weight 400, was 0px');
  });

  it('never says that one is gone, only that it couldn’t be found again', () => {
    const got = moved([A, B], [A, null]);
    expect(got).toMatchObject({ same: 1, differ: [], unchecked: 1, why: { gone: 1 } });
    expect(headline(got)).toBe('1 looks the same, 1 not checked');
  });

  it('checks nothing where the page said nothing, or is another page', () => {
    expect(moved([A, B], 'silent')).toMatchObject({ same: 0, unchecked: 2, why: { silent: 2 } });
    expect(moved([A], [{ ...A, page: '/login' }])).toMatchObject({ differ: [], unchecked: 1, why: { page: 1 } });
  });

  it('checks nothing it couldn’t read whole, but says what it did see to differ', () => {
    for (const unread of ['private', 'long', 'closed', 'preview'] as const) {
      const got = moved([looking(A, { unread })], [A]);
      expect(got).toMatchObject({ same: 0, unchecked: 1, why: { [unread]: 1 } });
      expect(headline(got)).toBe('1 not checked');
      expect(isSettled(got)).toBe(true);
    }
    expect(moved([looking(A, { unread: 'long' })], [looking(A, { words: 'Lamps' })]).differ).toHaveLength(1);
    const { look: _, ...unlooked } = A;
    expect(moved([unlooked], [A]).unchecked).toBe(1);
  });
});

it('checks nothing that wore a preview in either look, however different the two are', () => {
  const tall = sized(A, { height: 90 });
  const worn = (m: MatchRead) => ({ ...m, look: { ...(m.look ?? looks('')), unread: 'preview' as const } });
  const cut = { ...A, look: { ...(A.look ?? looks('')), unread: 'long' as const } };
  for (const [before, after] of [
    [worn(A), tall],
    [A, worn(tall)],
    [cut, worn(tall)],
  ])
    expect(moved([before, B], [after, B])).toMatchObject({ same: 1, differ: [], unchecked: 1, why: { preview: 1 } });
});

describe('movedOnBoard', () => {
  const look = (frameId: string, before: MatchRead[], after: Looked['after']) => ({
    frameId,
    before,
    after,
  });

  it('counts a match once however many sizes show it, the worst of them standing', () => {
    const got = movedOnBoard([look('wide', [A, B], [A, B]), look('phone', [A, B], [sized(A, { height: 90 }), B])], []);
    expect(got).toMatchObject({ same: 1, differ: [{ selector: '.a', frameId: 'phone' }], unchecked: 0 });
  });

  it('is not checked where any of its sizes was not', () => {
    expect(movedOnBoard([look('wide', [A], [A]), look('phone', [A], 'silent')], [])).toMatchObject({
      same: 0,
      unchecked: 1,
    });
  });

  it('counts one asked for that no screen gave a look of before', () => {
    expect(movedOnBoard([look('f', [A], [A])], [A, B])).toMatchObject({
      same: 1,
      unchecked: 1,
      why: { unseen: 1 },
    });
  });

  it('tells a match whose grey is another of the palette', () => {
    const on = (color: string): MatchRead => ({
      ...A,
      look: styled(A.look ?? looks(''), { 'background-color': color }),
    });
    const turned = (color: string) => movedOnBoard([look('f', [on('#f8fafc')], [on(color)])], []);
    expect(turned('#fafafa')).toMatchObject({ same: 0, differ: [{ selector: '.a' }] });
    expect(turned('oklch(0.984 0.003 247.858)')).toMatchObject({ same: 1, differ: [] });
  });

  it('says that some colours are stronger on a wide screen, in whichever size it was seen', () => {
    const on = (color: string): MatchRead => ({
      ...A,
      look: styled(A.look ?? looks(''), { 'background-color': color }),
    });
    const turned = look('f', [on('#e7000b')], [on('oklch(0.577 0.245 27.325)')]);
    const got = movedOnBoard([turned, look('g', [A], [A])], []);
    expect(got).toMatchObject({ same: 1, differ: [], stronger: true });
    expect(headline(got)).toBe('Nothing moved');
    expect(notesOf(got)[0]).toBe(
      'Some colours are stronger on a wide-gamut screen before the change or after it: the other has them as hex or rgb().',
    );
    expect(notesOf(movedOnBoard([look('g', [A], [A])], [])).join()).not.toContain('gamut');
  });

  it('gives what finds it now', () => {
    const now = { ...sized(A, { height: 90 }), selector: '.order' };
    expect(movedOnBoard([look('f', [A], [now])], []).differ[0].now).toBe('.order');
    expect(movedOnBoard([look('f', [A], [{ ...now, ambiguous: true }])], []).differ[0].now).toBeNull();
  });
});

describe('what is said', () => {
  const none = { same: 0, differ: [], shifted: 0, unchecked: 0, why: {}, onlyWords: 0 };
  const row = { page: '/', selector: '.a', what: ['height 1px, was 2px'], frameId: 'f', label: 'Lamp', now: null };

  it('says nothing moved only when every one was looked at and none did', () => {
    expect(headline({ ...none, same: 3 })).toBe('Nothing moved');
    expect(headline({ ...none, same: 2, unchecked: 1 })).toBe('2 look the same, 1 not checked');
    expect(headline({ ...none, same: 2, shifted: 1 })).toBe('2 look the same, 1 looks the same in another place');
    expect(headline({ ...none, unchecked: 3 })).toBe('3 not checked');
    expect(headline({ ...none, differ: [row, row, row] })).toBe('3 look different');
    expect(headline({ ...none, same: 2, differ: [row], unchecked: 1 })).toBe('1 looks different, 1 not checked');
  });

  it('says why each was not checked, what was compared, and what never is', () => {
    expect(notesOf({ ...none, unchecked: 3, why: { gone: 2, preview: 1 } })).toEqual([
      'Not checked, 2: couldn’t be found again.',
      'Not checked, 1: have the preview of an edit on them, which would hide a change.',
    ]);
    expect(notesOf({ ...none, same: 1 }).join(' ')).toMatch(/size.*words.*sizes on the board.*[Oo]utside them/);
  });

  it('says that words alone may be the page’s own data', () => {
    expect(notesOf({ ...none, differ: [row], onlyWords: 1 })[0]).toBe(
      'Only words and the room they take differ in these: that may be the page’s own data.',
    );
    expect(notesOf({ ...none, differ: [row] }).join()).not.toContain('own data');
  });
});
