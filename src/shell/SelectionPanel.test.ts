// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { type ElementSnapshot, STYLE_PROPS, type StyleProp } from '../shared/protocol.ts';
import { READ_ONLY, SelectionPanel } from './SelectionPanel.tsx';
import { rawCss } from './scaleCore.ts';
import { render } from './testRender.ts';

const styles = Object.fromEntries(STYLE_PROPS.map((p) => [p, p === 'display' ? 'block' : '16px'])) as Record<
  StyleProp,
  string
>;
const el: ElementSnapshot = {
  id: 'e1',
  tag: 'h1',
  selector: 'h1',
  classes: 'title',
  text: 'Hello',
  html: '<h1>Hello</h1>',
  page: '/',
  styles,
  display: 'block',
  rect: { x: 0, y: 0, width: 100, height: 40 },
  ancestors: ['body'],
  overridden: [],
  similar: 1,
};

function panel(readOnly: boolean, over: Record<string, unknown> = {}) {
  const props = {
    el,
    name: 'Hello',
    copySignal: null,
    scale: rawCss,
    changed: new Set<string>(),
    offScale: new Set<string>(),
    replaced: new Map<string, string>(),
    tokens: { colors: [], sizes: [], opacities: [] },
    scope: null,
    device: 'Desktop',
    onScopeChange: vi.fn(),
    onChange: vi.fn(),
    onSelectParent: vi.fn(),
    onReset: vi.fn(),
    readOnly,
    ...over,
  };
  return { ...render(createElement(SelectionPanel, props)), props };
}

describe('SelectionPanel', () => {
  it('lets values be changed, and edits apply at all widths or one, on a live page', () => {
    const { host, unmount } = panel(false);
    expect(host.querySelector('.sel-readonly')).toBeNull();
    expect(host.querySelector('.scope')).not.toBeNull();
    expect(host.querySelector<HTMLFieldSetElement>('fieldset.sel-fields')?.disabled).toBe(false);
    unmount();
  });

  it('shows a snapshot’s values with every control off, and says why', () => {
    const { host, unmount } = panel(true);
    expect(host.querySelector('.sel-readonly')?.textContent).toBe(READ_ONLY);
    expect(host.querySelector('.scope')).toBeNull();
    const fieldset = host.querySelector<HTMLFieldSetElement>('fieldset.sel-fields');
    expect(fieldset?.disabled).toBe(true);
    // The values are still there to read.
    expect(fieldset?.querySelectorAll('input, select').length).toBeGreaterThan(5);
    expect(host.querySelector<HTMLButtonElement>('button[aria-label="Reset this element"]')?.disabled).toBe(true);
    // Going to the parent only reads.
    expect(host.querySelector<HTMLButtonElement>('button[aria-label="Select parent"]')?.disabled).toBe(false);
    unmount();
  });

  it('says what a last-seen snapshot’s element is too', () => {
    const { host, unmount } = panel(true, { label: createElement('p', { className: 'component-label' }, 'One-off') });
    expect(host.querySelector('.component-label')?.textContent).toBe('One-off');
    unmount();
  });
});

describe('SelectionPanel with design tokens', () => {
  const colors = [
    { name: '--surface', value: '#feffee' },
    { name: '--card', value: '#ffffff' },
  ];
  const withTokens = { ...el, tokens: { 'background-color': '--surface', 'padding-top': '--card-pad' } as const };
  const fill = (host: HTMLElement) => host.querySelector('label.color') as HTMLElement;

  it('names the token a colour comes from in place of its value, and keeps both in the tooltip', () => {
    const { host, unmount } = panel(false, { el: withTokens, tokens: { colors, sizes: [], opacities: [] } });
    expect(fill(host).querySelector('.color-value')?.textContent).toBe('--surface');
    expect(fill(host).classList.contains('has-token')).toBe(true);
    expect(fill(host).title).toBe('background-color: 16px, from --surface');
    // The other colour comes from no token: its value as before.
    expect(host.querySelectorAll('label.color')[1]?.querySelector('.color-value')?.textContent).toBe('16px');
    unmount();
  });

  it('marks a number field whose value comes from a token', () => {
    const { host, unmount } = panel(false, { el: withTokens, tokens: { colors: [], sizes: [], opacities: [] } });
    const marked = [...host.querySelectorAll('.field.has-token')].filter((f) => !f.classList.contains('color'));
    expect(marked).toHaveLength(1);
    expect(marked[0].querySelector('input')?.getAttribute('aria-label')).toMatch(/padding/i);
    expect(marked[0].getAttribute('title')).toContain('from --card-pad');
    unmount();
  });

  it('has no token button where the page has no colour tokens', () => {
    const { host, unmount } = panel(false, { el: withTokens });
    expect(host.querySelector('.token-pick')).toBeNull();
    unmount();
  });

  it('lists the colour tokens from a button, ticks the current one, and gives the field the one picked', () => {
    const { host, props, unmount } = panel(false, { el: withTokens, tokens: { colors, sizes: [], opacities: [] } });
    const button = fill(host).querySelector('.token-pick') as HTMLButtonElement;
    act(() => button.click());
    const rows = [...host.querySelectorAll<HTMLElement>('.token-choices [role="menuitemradio"]')];
    expect(rows.map((r) => r.querySelector('.token-name')?.textContent)).toEqual(['--surface', '--card']);
    expect(rows.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false']);
    act(() => rows[1].click());
    expect(props.onChange).toHaveBeenCalledExactlyOnceWith('background-color', 'var(--card)');
    expect(host.querySelector('.token-choices')).toBeNull();
    unmount();
  });

  it('does not send the token a field already has', () => {
    const { host, props, unmount } = panel(false, { el: withTokens, tokens: { colors, sizes: [], opacities: [] } });
    act(() => (fill(host).querySelector('.token-pick') as HTMLButtonElement).click());
    act(() => host.querySelector<HTMLElement>('.token-choices [role="menuitemradio"]')?.click());
    expect(props.onChange).not.toHaveBeenCalled();
    unmount();
  });

  it('warns on a field whose token a plain value has replaced, in its own words', () => {
    const { host, unmount } = panel(false, {
      el: { ...el, tokens: undefined },
      replaced: new Map([['background-color', '--surface']]),
      offScale: new Set(['background-color']),
    });
    expect(fill(host).classList.contains('is-off-scale')).toBe(true);
    expect(fill(host).title).toContain('Replaces the token --surface');
    expect(fill(host).title).not.toContain('Off the scale');
    unmount();
  });

  it('warns on a field whose value a class under a width variant sets at this width', () => {
    const { host, unmount } = panel(false, {
      el: { ...el, tokens: undefined },
      overridden: new Map([['background-color', 'md:bg-red-500']]),
    });
    expect(fill(host).classList.contains('is-off-scale')).toBe(true);
    expect(fill(host).title).toContain('md:bg-red-500 sets this at this width');
    expect(fill(host).title).toContain('base class');
    unmount();
  });

  it('gives a number field a token button when the page has size tokens', () => {
    const { host, unmount } = panel(false, {
      tokens: { colors: [], sizes: [{ name: '--card-pad', value: '16px' }], opacities: [] },
    });
    expect(host.querySelector('.size-token-btn')).not.toBeNull();
    unmount();
  });
});
