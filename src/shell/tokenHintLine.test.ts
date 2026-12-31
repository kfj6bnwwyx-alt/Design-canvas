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

  it('gives it to all four sides at once', () => {
    const sides = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'];
    const list = [
      { name: '--size-8', value: '8px', usedBy: ['--space-card'] },
      { name: '--space-card', value: '8px', pointsAt: '--size-8' },
    ];
    const onChange = vi.fn();
    const group = {
      el: { tokens: Object.fromEntries(sides.map((p) => [p, '--size-8'])) },
      changed: new Set(sides),
      colors: [],
      sizes: list,
      opacities: [],
      onChange,
    } as never;
    const view = render(createElement(TokenHint, { group, props: sides as never, hints: createTokenHints() }));
    act(() => view.host.querySelector<HTMLButtonElement>('.token-hint-use')?.click());
    expect(onChange.mock.calls).toEqual(sides.map((p) => [p, 'var(--space-card)']));
    view.unmount();
  });

  it('has the whole name in a title, for one too long for its line', () => {
    const t = hint();
    expect(t.button('Use --radius-control')?.title).toBe('Use --radius-control');
    t.unmount();
  });

  it.each(['Close this suggestion', 'Use --radius-control'])(
    'hands the focus to the panel when %s takes the line away',
    (name) => {
      const panel = document.createElement('div');
      panel.className = 'app';
      panel.innerHTML = '<div class="panel"></div>';
      document.body.append(panel);
      const t = hint();
      panel.firstElementChild?.append(t.host);
      const button = t.button(name);
      button?.focus();
      act(() => button?.click());
      expect(document.activeElement).toBe(panel.firstElementChild);
      t.unmount();
      panel.remove();
    },
  );

  it('is closed for that property, also for the next element', () => {
    const t = hint();
    act(() => t.button('Close this suggestion')?.click());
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
