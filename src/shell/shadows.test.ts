import { describe, expect, it } from 'vitest';
import {
  BOOTSTRAP_SHADOWS,
  sameShadow,
  shadowList,
  shadowNamed,
  TAILWIND_3_SHADOWS,
  withLayerField,
} from './shadows.ts';

const RING = 'rgba(0, 0, 0, 0) 0px 0px 0px 0px';
const MD = 'rgba(0, 0, 0, 0.1) 0px 4px 6px -1px, rgba(0, 0, 0, 0.1) 0px 2px 4px -2px';

describe('sameShadow', () => {
  it('reads past the ring layers and the order of a browser’s form', () => {
    expect(sameShadow(`${RING}, ${RING}, ${MD}`, TAILWIND_3_SHADOWS.md)).toBe(true);
    expect(sameShadow(MD, TAILWIND_3_SHADOWS.lg)).toBe(false);
    expect(sameShadow(`${RING}`, 'none')).toBe(true);
    expect(sameShadow('0 2px 4px rgba(0, 0, 0, .075)', BOOTSTRAP_SHADOWS[0].css)).toBe(true);
    expect(sameShadow('0 0.125rem 0.25rem rgba(0, 0, 0, .075)', BOOTSTRAP_SHADOWS[0].css)).toBe(true);
  });

  it('names the shadow a value is', () => {
    const v3 = shadowList(undefined, TAILWIND_3_SHADOWS, false);
    expect(shadowNamed(MD, v3)?.name).toBe('md');
    expect(shadowNamed('0 0 9px red', v3)).toBeUndefined();
  });
});

describe('withLayerField', () => {
  it('changes the first layer and keeps the rest', () => {
    expect(withLayerField(`${RING}, ${MD}`, 'y', '8px')).toBe(
      '0px 8px 6px -1px rgba(0, 0, 0, 0.1), 0px 2px 4px -2px rgba(0, 0, 0, 0.1)',
    );
    expect(withLayerField('none', 'blur', '12px')).toBe('0px 0px 12px 0px rgba(0, 0, 0, 0.25)');
  });
});

describe('shadowList', () => {
  it('lays a theme over the defaults, or stands alone when it replaces them', () => {
    expect(shadowList({ card: 'none' }, { sm: 'a' }, false).map((s) => s.name)).toEqual(['sm', 'card']);
    expect(shadowList({ card: 'none' }, { sm: 'a' }, true).map((s) => s.name)).toEqual(['card']);
  });
});
