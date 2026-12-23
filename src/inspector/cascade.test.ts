import { describe, expect, it } from 'vitest';
import { compareLayers, compareStanding, type Standing, winnerOf } from './cascade.ts';

const at = (order: number, more: Partial<Standing> = {}): Standing => ({
  important: false,
  layer: [],
  weight: [0, 1, 0],
  order,
  ...more,
});
const wins = (a: Standing, b: Standing) => {
  expect(compareStanding(a, b)).toBeGreaterThan(0);
  expect(compareStanding(b, a)).toBeLessThan(0);
};

describe('the cascade between two declarations', () => {
  it('takes the heavier selector, and of two alike the later one', () => {
    wins(at(0, { weight: [0, 2, 0] }), at(1));
    wins(at(0, { weight: [1, 0, 0] }), at(1, { weight: [0, 9, 9] }));
    wins(at(1), at(0));
    expect(compareStanding(at(3), at(3))).toBe(0);
  });

  it('takes an important declaration over any normal one, whatever its weight, layer or order', () => {
    wins(at(0, { important: true }), at(1, { weight: [5, 0, 0] }));
    wins(at(0, { important: true, layer: [0] }), at(1));
    wins(at(0, { important: true, host: true }), at(1));
  });

  it('for normal declarations, takes an unlayered one over a layered one, before the selector’s weight', () => {
    wins(at(0), at(1, { layer: [0], weight: [1, 0, 0] }));
  });

  it('for normal declarations, takes the later-named layer over the earlier, before weight and order', () => {
    wins(at(0, { layer: [1] }), at(1, { layer: [0], weight: [0, 5, 0] }));
  });

  it('for important declarations, reverses it: layered over unlayered, the earlier-named layer over the later', () => {
    wins(at(0, { important: true, layer: [0] }), at(1, { important: true, weight: [1, 0, 0] }));
    wins(at(1, { important: true, layer: [0] }), at(0, { important: true, layer: [1], weight: [0, 5, 0] }));
  });

  it('weighs selectors and order within one layer', () => {
    wins(at(0, { layer: [2], weight: [0, 2, 0] }), at(1, { layer: [2] }));
    wins(at(1, { layer: [2] }), at(0, { layer: [2] }));
    wins(at(1, { important: true, layer: [2] }), at(0, { important: true, layer: [2] }));
  });

  it('puts the host’s own `:host` rules under the page around it for normal declarations, over it for important ones', () => {
    wins(at(0, { weight: [0, 0, 0] }), at(1, { host: true, weight: [1, 0, 0] }));
    wins(at(0, { important: true, host: true }), at(1, { important: true, weight: [1, 0, 0] }));
  });

  it('weighs a host rule over the page’s by context before layers', () => {
    wins(at(0, { layer: [0] }), at(1, { host: true }));
  });
});

describe('nested layers', () => {
  it('takes a layer’s own declarations over its sublayers’ for normal ones, and the sublayers’ for important ones', () => {
    // `@layer a { .x {} @layer b { .y {} } }`: a is [0], a.b is [0, 1].
    expect(compareLayers([0], [0, 1])).toBeGreaterThan(0);
    wins(at(0, { layer: [0] }), at(1, { layer: [0, 1], weight: [0, 3, 0] }));
    wins(at(0, { important: true, layer: [0, 1] }), at(1, { important: true, layer: [0] }));
  });

  it('orders by the outer layers first, so any of a later layer beats any of an earlier one’s sublayers', () => {
    // a [0], a.inner [2], b [1]: b beats a.inner though a.inner was named later.
    expect(compareLayers([1], [0, 2])).toBeGreaterThan(0);
    expect(compareLayers([0, 2], [0, 3])).toBeLessThan(0);
    expect(compareLayers([], [])).toBe(0);
    expect(compareLayers([4, 1], [4, 1])).toBe(0);
  });
});

describe('winnerOf', () => {
  it('is the one the cascade takes, or null of none', () => {
    const plain = at(2, { weight: [0, 3, 0] });
    const important = at(0, { important: true });
    const layered = at(5, { layer: [0], weight: [1, 0, 0] });
    expect(winnerOf([plain, important, layered])).toBe(important);
    expect(winnerOf([layered, plain])).toBe(plain);
    expect(winnerOf([])).toBeNull();
  });
});
