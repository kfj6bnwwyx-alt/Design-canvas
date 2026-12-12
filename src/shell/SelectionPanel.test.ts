// @vitest-environment happy-dom
import { createElement } from 'react';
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

function panel(readOnly: boolean) {
  const props = {
    el,
    name: 'Hello',
    copySignal: 0,
    scale: rawCss,
    changed: new Set<string>(),
    offScale: new Set<string>(),
    scope: null,
    device: 'Desktop',
    onScopeChange: vi.fn(),
    onChange: vi.fn(),
    onSelectParent: vi.fn(),
    onReset: vi.fn(),
    readOnly,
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
});
