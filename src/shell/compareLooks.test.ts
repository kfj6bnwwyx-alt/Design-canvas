import { describe, expect, it } from 'vitest';
import { type PlaceLook, whole } from '../shared/placeLook.ts';
import { compareLooks } from './compareLooks.ts';
import { looks, styled } from './makeForm.testing.ts';

const box = (look: PlaceLook, i: number, to: [number, number, number, number]): PlaceLook => ({
  ...look,
  elements: look.elements.map((el, n) => (n === i ? { ...el, box: to } : el)),
});
const at = looks('Lamp');

describe('compareLooks', () => {
  it('allows a pixel of size and place, inside and out, and no more', () => {
    expect(compareLooks(at, box(at, 1, [0.9, 0, 100.8, 20])).what).toEqual([]);
    expect(compareLooks(at, box(at, 0, [0, 0, 100, 54])).what).toEqual(['height 54px, was 40px']);
    expect(compareLooks(at, box(at, 1, [0, 0, 100, 30])).what).toEqual(['p in it: height 30px, was 20px']);
    expect(compareLooks(at, box(at, 1, [0, 9, 100, 20])).what).toEqual(['p in it: in another place']);
  });

  it('allows a hair of a style', () => {
    expect(compareLooks(styled(at, { 'padding-top': '12px' }), styled(at, { 'padding-top': '12.01px' })).what).toEqual(
      [],
    );
    expect(compareLooks(styled(at, { 'padding-top': '12px' }), styled(at, { 'padding-top': '13px' })).what).toContain(
      'padding-top 13px, was 12px',
    );
  });

  it('is of no use for what isn’t built alike, though what it says is still compared', () => {
    const more = { ...at, elements: [...at.elements, { ...at.elements[1] }] };
    expect(compareLooks(at, more)).toEqual({ what: [], unsure: 'built', onlyWords: false });
    expect(compareLooks(at, { ...more, words: 'Desk' })).toEqual({
      what: ['words “Desk”, was “Lamp”'],
      unsure: 'built',
      onlyWords: false,
    });
    // Another tag that looks the same is the same.
    expect(compareLooks(at, { ...at, elements: at.elements.map((el) => ({ ...el, tag: 'b' })) }).unsure).toBeNull();
  });

  it('says it can’t tell where either was not read whole', () => {
    expect(compareLooks({ ...at, unread: 'preview' }, at).unsure).toBe('preview');
    expect(compareLooks(at, { ...at, unread: 'long' }).unsure).toBe('long');
  });

  it('says where long words part, and that they are all that differs', () => {
    const long = (end: string) => ({ ...at, words: `${'word '.repeat(20)}${end}` });
    const got = compareLooks(long('one'), long('two'));
    expect(got.what[0]).toMatch(/^words “….*two”, was “….*one”$/);
    expect(got.onlyWords).toBe(true);
    expect(compareLooks(at, styled({ ...at, words: 'x' }, { color: 'red' })).onlyWords).toBe(false);
  });

  it('never shows how a long text or value was shortened', () => {
    const cut = (end: string) => whole(`${'word '.repeat(60)}${end}`);
    const words = (s: string) => ({ ...at, words: s });
    expect(compareLooks(words(cut('one')), words(cut('two'))).what).toEqual(['words further on']);
    const near = (one: string) => whole(`${'word '.repeat(34)}${one}${' word'.repeat(60)}`);
    const got = compareLooks(words(near('one')), words(near('two'))).what[0];
    expect(got).toMatch(/two.*was.*one/);
    expect(got).not.toMatch(/\(\d+, /);
    const image = (end: string) => styled(at, { 'background-image': whole(`url(${'x'.repeat(300)}${end})`) });
    expect(compareLooks(image('a'), image('b')).what).toEqual([
      'background-image is another further on',
      'p in it: background-image is another further on',
    ]);
  });

  it('tells no more than a few', () => {
    const all = Object.fromEntries(['color', 'opacity', 'gap', 'display', 'overflow'].map((prop) => [prop, 'x']));
    expect(compareLooks(at, styled(at, all)).what.at(-1)).toBe('and 2 more differences');
  });
});
