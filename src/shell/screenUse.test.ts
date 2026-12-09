import { describe, expect, it } from 'vitest';
import { screenUseStore } from './screenUse.ts';

const iframe = {} as Element;

describe('which screen someone is working in', () => {
  it('is the one focused in Interact mode, and none in the other modes', () => {
    const use = screenUseStore(
      () => false,
      () => iframe,
    );
    use.set('a', 'interact');
    expect(use.isIn('a')).toBe(true);
    expect(use.isIn('b')).toBe(false);
    use.set('a', 'inspect');
    expect(use.isIn('a')).toBe(false);
  });

  it('includes the screen the pointer is on in Interact mode', () => {
    const on = new Set(['b']);
    const use = screenUseStore(
      (id) => on.has(id),
      () => iframe,
    );
    use.set(null, 'interact');
    expect(use.isIn('b')).toBe(true);
    expect(use.isIn('a')).toBe(false);
    on.clear();
    expect(use.isIn('b')).toBe(false);
  });

  it('is nobody when none is focused', () => {
    const use = screenUseStore(
      () => false,
      () => null,
    );
    use.set(null, 'interact');
    expect(use.isIn('a')).toBe(false);
  });
});
