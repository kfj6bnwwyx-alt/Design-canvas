// @vitest-environment happy-dom
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { HeightField } from './HeightField.tsx';
import { render } from './testRender.ts';

const field = (full: number | undefined) =>
  render(createElement(HeightField, { height: 800, source: 'page', full, onHeight: () => {}, onFit: () => {} }));

describe('HeightField', () => {
  it('prints nothing for a page of no known length', () => {
    for (const full of [undefined, 0]) {
      const { host, unmount } = field(full);
      expect(host.querySelector('.hint')).toBeNull();
      expect(host.textContent).toBe('HFit');
      unmount();
    }
  });

  it('says how long a long page is', () => {
    const { host, unmount } = field(5000);
    expect(host.querySelector('.hint')?.textContent).toContain('5,000px');
    unmount();
  });
});
