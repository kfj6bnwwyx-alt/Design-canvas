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

  it('takes one value written in two ways for the same, as a build from an option often has it', () => {
    const option = { 'background-color': 'rgb(21, 93, 252)', 'border-radius': '9999px', transform: 'none' };
    const built = {
      'background-color': 'oklch(0.546 0.245 262.881)',
      'border-radius': '3.35544e+07px',
      transform: 'matrix(1, 0, 0, 1, 0, 0)',
    };
    expect(compareLooks(styled(at, option), styled(at, built))).toMatchObject({ what: [], unsure: null });
    // Of each element by its own box: 10px is as round as the 20px high one gets, and not the 40px high one.
    expect(compareLooks(styled(at, option), styled(at, { ...built, 'border-radius': '10px' })).what).toEqual([
      'border-radius 10px, was 9999px',
    ]);
  });

  it('tells the greys of a palette apart, which the eye can’t', () => {
    const on = (color: string) => styled(at, { 'background-color': color });
    expect(compareLooks(on('#f8fafc'), on('#fafafa')).what).toContain('background-color #fafafa, was #f8fafc');
    expect(compareLooks(on('rgb(255, 255, 255)'), on('#fdfdfd')).what).toContain(
      'background-color #fdfdfd, was rgb(255, 255, 255)',
    );
    expect(compareLooks(on('#155dfc'), on('oklch(0.546 0.245 262.881)')).what).toEqual([]);
  });

  it('says that a colour is stronger on a wide screen where a hex stands for it', () => {
    const on = (color: string) => styled(at, { 'background-color': color });
    expect(compareLooks(on('#e7000b'), on('oklch(0.577 0.245 27.325)'))).toMatchObject({ what: [], stronger: true });
    expect(compareLooks(on('#155dfc'), on('oklch(0.546 0.245 262.881)'))).not.toHaveProperty('stronger');
    expect(compareLooks(on('#dc2626'), on('oklch(0.577 0.245 27.325)'))).not.toHaveProperty('stronger');
  });

  it('can’t tell of a long style that is written another way as far as it was read', () => {
    const shadow = (color: string) =>
      styled(at, { 'box-shadow': whole(`${color} 0px 1px 2px 0px${', rgb(1, 1, 1) 0px 1px'.repeat(50)}`) });
    const got = compareLooks(shadow('rgb(21, 93, 252)'), shadow('oklch(0.546 0.245 262.881)'));
    expect(got).toMatchObject({ what: [], unsure: 'long' });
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
