// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BeneathPreviews } from './beneath.ts';
import { Overrides } from './overrides.ts';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('what is under the previews of another instance', () => {
  it('is the page’s own value, read with the previews put back as they were', () => {
    document.body.innerHTML = '<p style="color: red; opacity: 0.5">x</p>';
    const p = document.querySelector('p') as HTMLElement;
    const overrides = new Overrides();
    const beneath = new BeneathPreviews(overrides);
    expect(beneath.read(p)).toBeUndefined();
    overrides.set(p, 'color', 'blue', null, { shared: 'a' });
    overrides.set(p, 'color', 'green');
    overrides.set(p, 'opacity', '1');
    const before = p.style.cssText;
    // Only what another edit changes: its own previews are its own edit's to know.
    expect(beneath.read(p)).toEqual({ color: 'red' });
    expect(p.style.cssText).toBe(before);
  });

  it('is read once, until the page or its size changes', () => {
    document.body.innerHTML = '<p class="a">x</p>';
    const p = document.querySelector('p') as HTMLElement;
    const overrides = new Overrides();
    overrides.set(p, 'color', 'blue', null, { shared: 'a' });
    const beneath = new BeneathPreviews(overrides);
    const read = vi.spyOn(window, 'getComputedStyle');
    beneath.read(p);
    const times = read.mock.calls.length;
    beneath.read(p);
    expect(read.mock.calls).toHaveLength(times);
    p.className = 'b';
    beneath.read(p);
    expect(read.mock.calls.length).toBeGreaterThan(times);
    read.mockRestore();
  });
});
