import { describe, expect, it, vi } from 'vitest';
import { ELEMENT_MAP_VERSION } from '../shared/elementMap.ts';
import { MapLoader, pickStands, recordedOf, walkTo } from './pictureMap.ts';
import { snapshot } from './testSnapshot.ts';

const main = snapshot({ id: 'main', tag: 'main', selector: 'main', classes: 'page', ancestors: ['body'] });
const card = snapshot({
  id: 'card',
  tag: 'div',
  selector: 'main > div',
  classes: 'card',
  ancestors: ['body', 'main.page'],
});
const button = snapshot({ id: 'btn', ancestors: ['body', 'main.page', 'div.card'] });
const file = { version: ELEMENT_MAP_VERSION, elements: [main, card, button] };

describe('MapLoader', () => {
  it('reads a screen’s file once, however many times it is asked for', async () => {
    const read = vi.fn(async () => file);
    const loader = new MapLoader(read);
    expect(loader.state('a')).toBe('idle');
    const [one, two] = await Promise.all([loader.load('a', 'shots/a.json'), loader.load('a', 'shots/a.json')]);
    expect(await loader.load('a', 'shots/a.json')).toBe(one);
    expect(two).toBe(one);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith('shots/a.json');
    expect(loader.state('a')).toBe('ready');
    expect(loader.elements('a')?.map((e) => e.id)).toEqual(['main', 'card', 'btn']);
  });

  it('is loading while the file is on its way, and says when anything changes', async () => {
    let done: (v: unknown) => void = () => {};
    const loader = new MapLoader(() => new Promise((r) => (done = r)));
    const heard = vi.fn();
    loader.subscribe(heard);
    const before = loader.version();
    const pending = loader.load('a', 'shots/a.json');
    expect(loader.state('a')).toBe('loading');
    done(file);
    await pending;
    expect(loader.version()).toBeGreaterThan(before);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('keeps each screen’s own', async () => {
    const loader = new MapLoader(async () => file);
    await loader.load('a', 'shots/a.json');
    expect(loader.state('b')).toBe('idle');
    expect(loader.elements('b')).toBeNull();
  });

  it('takes a file that can’t be fetched, parsed or is not a map as nothing recorded', async () => {
    const reads: [string, () => Promise<unknown>][] = [
      ['fetch', async () => Promise.reject(new Error('404'))],
      ['not a map', async () => ({ version: 2, elements: [] })],
      ['junk', async () => 'nope'],
      ['no elements', async () => ({ version: ELEMENT_MAP_VERSION, elements: [] })],
      ['bad elements', async () => ({ version: ELEMENT_MAP_VERSION, elements: [{ id: 1 }] })],
    ];
    for (const [, read] of reads) {
      const loader = new MapLoader(read);
      expect(await loader.load('a', 'shots/a.json')).toBeNull();
      expect(loader.state('a')).toBe('missing');
      expect(recordedOf(loader.state('a'))).toBe(false);
    }
  });

  it('has nothing to read for a screen without a file, and doesn’t read', async () => {
    const read = vi.fn();
    const loader = new MapLoader(read);
    expect(await loader.load('a', undefined)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });

  it('keeps only what parses of a file with some bad elements', async () => {
    const loader = new MapLoader(async () => ({ version: ELEMENT_MAP_VERSION, elements: [main, { id: 'x' }] }));
    expect((await loader.load('a', 'f'))?.map((e) => e.id)).toEqual(['main']);
  });
});

describe('recordedOf', () => {
  it('is only false once a file turned out unusable', () => {
    expect(recordedOf('idle')).toBeUndefined();
    expect(recordedOf('loading')).toBeUndefined();
    expect(recordedOf('ready')).toBeUndefined();
    expect(recordedOf('missing')).toBe(false);
  });
});

describe('walkTo', () => {
  const elements = [main, card, button];

  it('goes to the parent and the first child by the page’s tree', () => {
    expect(walkTo(elements, button, 'select-parent')?.id).toBe('card');
    expect(walkTo(elements, card, 'select-parent')?.id).toBe('main');
    expect(walkTo(elements, main, 'select-child')?.id).toBe('card');
  });

  it('stops at the top and the bottom', () => {
    expect(walkTo(elements, main, 'select-parent')).toBeNull();
    expect(walkTo(elements, button, 'select-child')).toBeNull();
  });
});

describe('pickStands', () => {
  const then = { turn: 1, tool: 'inspect', element: null, draft: null };

  it('keeps a click whose file came with nothing else happening', () => {
    expect(pickStands(then, { ...then }, 'inspect')).toBe(true);
  });

  it('drops a click overtaken by a later one, a new tool, or something picked or started meanwhile', () => {
    expect(pickStands(then, { ...then, turn: 2 }, 'inspect')).toBe(false);
    expect(pickStands(then, { ...then, tool: 'look' }, 'inspect')).toBe(false);
    expect(pickStands(then, { ...then, element: {} }, 'inspect')).toBe(false);
    expect(pickStands(then, { ...then, draft: {} }, 'inspect')).toBe(false);
  });
});

describe('a picture whose file says elements were left out', () => {
  it('is known once read, and one with all of them is not', async () => {
    const file = (omitted?: number) => ({ version: ELEMENT_MAP_VERSION, elements: [], ...(omitted && { omitted }) });
    const loader = new MapLoader(async (url) => file(url === 'cut' ? 3 : undefined));
    expect(loader.cut('a')).toBe(false);
    await Promise.all([loader.load('a', 'cut'), loader.load('b', 'whole')]);
    expect([loader.cut('a'), loader.cut('b')]).toEqual([true, false]);
  });
});
