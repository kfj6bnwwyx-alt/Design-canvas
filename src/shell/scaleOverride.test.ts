import { describe, expect, it } from 'vitest';
import { rawCss } from './scaleCore.ts';
import { tailwindScale } from './scaleTailwind.ts';

const tw = tailwindScale({ version: 4 });

describe('the class under a variant that is in force', () => {
  it('is named when a width variant sets the property at this width', () => {
    expect(tw.inForce?.('padding-top', 'p-2 md:p-6', 1000)).toBe('md:p-6');
    expect(tw.inForce?.('padding-top', 'p-2 md:p-6', 390)).toBeNull();
  });

  it('is the highest breakpoint that applies', () => {
    expect(tw.inForce?.('padding-top', 'p-2 md:p-4 lg:p-6', 1440)).toBe('lg:p-6');
    expect(tw.inForce?.('padding-top', 'p-2 lg:p-6 md:p-4', 800)).toBe('md:p-4');
  });

  it('respects a range and what else the class sets', () => {
    expect(tw.inForce?.('padding-top', 'p-2 md:max-xl:p-6', 1440)).toBeNull();
    expect(tw.inForce?.('padding-top', 'p-2 md:max-xl:p-6', 800)).toBe('md:max-xl:p-6');
    expect(tw.inForce?.('padding-top', 'p-2 md:px-6', 1000)).toBeNull();
    expect(tw.inForce?.('padding-left', 'p-2 md:px-6', 1000)).toBe('md:px-6');
  });

  it('is null for a variant that is not only a width', () => {
    expect(tw.inForce?.('padding-top', 'p-2 dark:p-6 hover:p-4', 1000)).toBeNull();
  });

  it('knows whether a variant class applies at a width', () => {
    expect(tw.appliesAt?.('md:p-6', 1000)).toBe(true);
    expect(tw.appliesAt?.('md:p-6', 400)).toBe(false);
    expect(tw.appliesAt?.('p-6', 400)).toBe(false);
  });

  it('names a class that sets the property only under the pointer, the focus or a press', () => {
    expect(tw.passing?.('padding-top', 'p-2 hover:p-6')).toBe('hover:p-6');
    expect(tw.passing?.('padding-top', 'p-2 hover:mt-6 dark:focus-visible:pt-3')).toBe('dark:focus-visible:pt-3');
    expect(tw.passing?.('padding-top', 'p-2 group-hover/item:p-6')).toBe('group-hover/item:p-6');
    expect(tw.passing?.('padding-top', 'p-2 active:py-1')).toBe('active:py-1');
    expect(tw.passing?.('padding-top', 'p-2 md:p-6 dark:p-4 not-hover:p-1 hover:mt-2')).toBeNull();
    // A name in the palette that starts like one is no state.
    expect(tw.passing?.('background-color', 'bg-hover-500')).toBeNull();
  });

  it('is not offered with no framework', () => {
    expect(rawCss.inForce).toBeUndefined();
    expect(rawCss.passing).toBeUndefined();
  });
});
