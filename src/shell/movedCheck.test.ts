import { describe, expect, it } from 'vitest';
import type { MatchRead } from '../shared/makeComponent.ts';
import { match, part } from './makeForm.testing.ts';
import { headline, moved, movedOnBoard, notesOf } from './movedCheck.ts';

const at = (y: number, more: Partial<MatchRead> = {}): Partial<MatchRead> => ({
  rect: { x: 0, y, width: 200, height: 50 },
  ...more,
});
const A = match('.a', 'Lamp', at(0));
const B = match('.b', 'Desk', at(60));
const C = match('.c', 'Chair', at(120));
const styled = (m: MatchRead, styles: Partial<MatchRead['styles']>): MatchRead => ({
  ...m,
  styles: { ...m.styles, ...styles },
});
const sized = (m: MatchRead, size: Partial<MatchRead['rect']>): MatchRead => ({ ...m, rect: { ...m.rect, ...size } });

describe('moved', () => {
  it('allows a pixel of size and place, and no more', () => {
    const near = sized(A, { width: 200.9, height: 49.2, y: 0.8 });
    expect(moved([A], [near])).toMatchObject({ same: 1, differ: [], shifted: 0, unchecked: 0 });
    expect(moved([A], [sized(A, { height: 54 })]).differ).toMatchObject([
      { page: '/', selector: '.a', what: ['height 54px, was 50px'] },
    ]);
  });

  it('compares the listed styles, a pixel of one of them being a change', () => {
    const was = styled(A, { 'padding-top': '12px', color: 'rgb(0, 0, 0)' });
    const is = styled(A, { 'padding-top': '13px', color: 'rgb(0, 0, 0)' });
    expect(moved([was], [is]).differ[0].what).toEqual(['padding-top 13px, was 12px']);
    expect(moved([was], [styled(was, { 'padding-top': '12.01px' })]).same).toBe(1);
  });

  it('goes by order among the matches, whatever they are found by now', () => {
    const again = [A, B, C].map((m, i) => ({
      ...m,
      selector: `li:nth-child(${i + 1}) > div`,
      source: 'src/x.tsx:1:1',
    }));
    expect(moved([A, B, C], again)).toMatchObject({ same: 3, differ: [] });
    // Two that changed places say each other's words.
    expect(
      moved(
        [A, B],
        [B, A].map((m, i) => ({ ...m, rect: [A, B][i].rect })),
      ).differ,
    ).toHaveLength(2);
  });

  it('says what words, pictures and colours in it changed', () => {
    const withAll = (text: string, src: string, colour: string) =>
      match('.a', text, {
        parts: [
          part('0', text),
          part('1', src, { kind: 'image' }),
          part('0', colour, { kind: 'colour', hint: 'color' }),
        ],
      });
    const was = withAll('Lamp', '/a.png', 'red');
    expect(moved([was], [withAll('Lamps', '/a.png', 'red')]).differ[0].what).toEqual(['words “Lamps”, was “Lamp”']);
    expect(moved([was], [withAll('Lamp', '/b.png', 'blue')]).differ[0].what).toEqual([
      'a picture in it',
      'a colour in it',
    ]);
  });

  it('takes the same words in another element for the same', () => {
    const wrapped = { ...A, parts: A.parts.map((p) => ({ ...p, path: `0.${p.path}` })) };
    expect(moved([A], [wrapped]).same).toBe(1);
  });

  it('says one that is gone is not found, but not of one in a menu that a new page has closed', () => {
    expect(moved([A, B], [A, null])).toMatchObject({ same: 1, differ: [{ selector: '.b', what: ['not found'] }] });
    expect(moved([{ ...A, inLayer: true }], [null])).toMatchObject({ differ: [], unchecked: 1 });
  });

  it('checks nothing where the page said nothing, or is another page', () => {
    expect(moved([A, B], null)).toMatchObject({ same: 0, differ: [], unchecked: 2 });
    expect(moved([A], [{ ...A, page: '/login' }])).toMatchObject({ differ: [], unchecked: 1 });
  });

  it('says apart what looks the same in another place', () => {
    const down = [sized(A, { height: 70 }), sized(B, { y: 80 }), C];
    expect(moved([A, B, C], down)).toMatchObject({ same: 1, shifted: 1, differ: [{ selector: '.a' }] });
  });
});

describe('movedOnBoard', () => {
  const look = (frameId: string, before: MatchRead[], after: (MatchRead | null)[] | null) => ({
    frameId,
    before,
    after,
  });

  it('counts a match once however many sizes show it, the worst of them standing', () => {
    const got = movedOnBoard([look('wide', [A, B], [A, B]), look('phone', [A, B], [sized(A, { height: 90 }), B])], []);
    expect(got).toMatchObject({ same: 1, differ: [{ selector: '.a', frameId: 'phone' }], unchecked: 0 });
  });

  it('is not checked where any of its sizes was not', () => {
    expect(movedOnBoard([look('wide', [A], [A]), look('phone', [A], null)], [])).toMatchObject({
      same: 0,
      unchecked: 1,
    });
  });

  it('counts one asked for that no screen gave a look of before', () => {
    expect(movedOnBoard([look('f', [A], [A])], [A, B])).toMatchObject({ same: 1, unchecked: 1 });
  });

  it('gives what finds it now', () => {
    const now = { ...sized(A, { height: 90 }), selector: '.order' };
    expect(movedOnBoard([look('f', [A], [now])], []).differ[0].now).toBe('.order');
    expect(movedOnBoard([look('f', [A], [null])], []).differ[0].now).toBeNull();
    expect(movedOnBoard([look('f', [A], [{ ...now, ambiguous: true }])], []).differ[0].now).toBeNull();
  });
});

describe('what is said', () => {
  const none = { same: 0, differ: [], shifted: 0, unchecked: 0, partly: 0 };
  const row = { page: '/', selector: '.a', what: ['not found'], frameId: 'f', label: 'Lamp', now: null };

  it('says nothing moved only when every one was looked at and none did', () => {
    expect(headline({ ...none, same: 3 })).toBe('Nothing moved');
    expect(headline({ ...none, same: 2, unchecked: 1 })).toBe('2 look the same, 1 not checked');
    expect(headline({ ...none, same: 2, shifted: 1 })).toBe('2 look the same, 1 looks the same in another place');
    expect(headline({ ...none, unchecked: 3 })).toBe('3 not checked');
    expect(headline({ ...none, differ: [row, row, row] })).toBe('3 look different');
    expect(headline({ ...none, same: 2, differ: [row], unchecked: 1 })).toBe('1 looks different, 1 not checked');
  });

  it('says what was compared, and what could not all be read', () => {
    const more = { ...A, more: true as const };
    const got = moved([more], [more]);
    expect(got.partly).toBe(1);
    expect(notesOf(got).join(' ')).toContain('1 has more in it than was read');
    expect(notesOf({ ...none, same: 1 }).join(' ')).toMatch(/size.*words/);
    expect(notesOf({ ...none, unchecked: 1 }).join(' ')).toMatch(/closed|answer/);
  });
});
