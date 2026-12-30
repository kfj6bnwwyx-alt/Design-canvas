// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { TokenHint } from './TokenHint.tsx';
import { render } from './testRender.ts';
import { createTokenHints } from './tokenHint.ts';

const sizes = [
  { name: '--radius-8', value: '8px', usedBy: ['--radius-control'] },
  { name: '--radius-control', value: '8px', pointsAt: '--radius-8' },
];

function hint(over: Record<string, unknown> = {}, hints = createTokenHints()) {
  const onChange = vi.fn();
  const group = {
    el: { tokens: { 'border-radius': '--radius-8' } },
    changed: new Set(['border-radius']),
    colors: [],
    sizes,
    opacities: [],
    onChange,
    ...over,
  } as never;
  const view = render(createElement(TokenHint, { group, props: ['border-radius'], hints }));
  const button = (name: string) =>
    [...view.host.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === name);
  return { ...view, onChange, button, hints };
}

describe('TokenHint', () => {
  it('offers the token that names the use, and gives it to the field', () => {
    const t = hint();
    act(() => t.button('Use --radius-control')?.click());
    expect(t.onChange).toHaveBeenCalledExactlyOnceWith('border-radius', 'var(--radius-control)');
    t.unmount();
  });

  it('is closed for that property, also for the next element', () => {
    const t = hint();
    act(() => t.button('Close')?.click());
    expect(t.host.textContent).toBe('');
    const next = hint({}, t.hints);
    expect(next.host.textContent).toBe('');
    t.unmount();
    next.unmount();
  });

  it('shows nothing on a last-seen snapshot, or for what the page already had', () => {
    for (const over of [{ readOnly: true }, { changed: new Set() }]) {
      const t = hint(over);
      expect(t.host.textContent).toBe('');
      t.unmount();
    }
  });
});
