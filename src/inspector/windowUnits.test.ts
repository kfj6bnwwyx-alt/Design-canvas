import { describe, expect, it } from 'vitest';
import { pinWindowUnits } from './windowUnits.ts';

const pin = (value: string) => pinWindowUnits(value, 800, 1280);

describe('pinWindowUnits', () => {
  it('leaves a whole value alone if it has a URL, as text in one can read just like a unit', () => {
    for (const value of ['url(a.png?h=100vh)', 'url("hero 100vh.png")', '10vh url(a.png)', 'url(a.png) 50vh']) {
      expect(pin(value)).toBe(value);
    }
  });

  it('turns window heights into px, in every flavour', () => {
    expect(pin('100vh')).toBe('800px');
    expect(pin('50svh')).toBe('400px');
    expect(pin('12.5dvh')).toBe('100px');
    expect(pin('100LVH')).toBe('800px');
    expect(pin('-10vh')).toBe('-80px');
    expect(pin('.5vh')).toBe('4px');
  });

  it('uses the smaller or larger side for vmin and vmax', () => {
    expect(pin('10vmin')).toBe('80px');
    expect(pin('10vmax')).toBe('128px');
  });

  it('works inside larger values', () => {
    expect(pin('calc(100vh - 64px)')).toBe('calc(800px - 64px)');
    expect(pin('10vh 0 20vh')).toBe('80px 0 160px');
    expect(pin('min(100vh, 900px)')).toBe('min(800px, 900px)');
  });

  it('leaves everything else alone', () => {
    for (const value of ['100vw', '16px', 'auto', '#100vh', 'url(hero-100vh.png)', 'a100vh', '100vhx', '--100vh']) {
      expect(pin(value)).toBe(value);
    }
  });
});
