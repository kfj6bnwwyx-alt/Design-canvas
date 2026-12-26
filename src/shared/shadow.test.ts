import { describe, expect, it } from 'vitest';
import { formatShadow, parseShadow, showsLayer, visibleShadow } from './shadow.ts';

const RING = 'rgba(0, 0, 0, 0) 0px 0px 0px 0px';

describe('parseShadow', () => {
  it('reads a browser’s form and a written one alike', () => {
    expect(parseShadow('rgba(0, 0, 0, 0.1) 0px 4px 6px -1px')).toEqual(
      parseShadow('0px 4px 6px -1px rgba(0, 0, 0, 0.1)'),
    );
    expect(parseShadow('0 1px rgb(0 0 0 / 0.05)')).toEqual([
      { inset: false, x: '0', y: '1px', blur: '0px', spread: '0px', color: 'rgb(0 0 0 / 0.05)' },
    ]);
    expect(parseShadow('inset 0 2px 4px 0 red')?.[0].inset).toBe(true);
    expect(parseShadow('none')).toEqual([]);
  });

  it('is null for what it can’t read', () => {
    expect(parseShadow('var(--a)')).toBeNull();
    expect(parseShadow('0 1px var(--c)')).toBeNull();
    expect(parseShadow('red blue 1px 1px')).toBeNull();
  });

  it('writes layers back, and none as none', () => {
    expect(formatShadow(parseShadow('red 1px 2px 3px 4px, blue 0px 1px 0px 0px inset') ?? [])).toBe(
      '1px 2px 3px 4px red, inset 0px 1px 0px 0px blue',
    );
    expect(formatShadow([])).toBe('none');
  });
});

describe('visibleShadow', () => {
  it('drops the layers Tailwind’s rings add, which draw nothing', () => {
    const md = 'rgba(0, 0, 0, 0.1) 0px 4px 6px -1px';
    expect(visibleShadow(`${RING}, ${RING}, ${md}`)).toBe(md);
    expect(visibleShadow(`${RING}, ${RING}`)).toBe('none');
    expect(visibleShadow(md)).toBe(md);
  });

  it('keeps a black layer: its last channel is not an alpha', () => {
    const [layer] = parseShadow('rgb(0, 0, 0) 0px 1px 2px 0px') ?? [];
    expect(showsLayer(layer)).toBe(true);
    const [clear] = parseShadow('0 1px 2px rgb(0 0 0 / 0)') ?? [];
    expect(showsLayer(clear)).toBe(false);
  });
});
