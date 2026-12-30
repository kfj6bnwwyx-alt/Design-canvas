// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpaceMenu } from './SpaceMenu.tsx';
import type { GroupProps } from './StyleGroups.tsx';
import { render, type } from './testRender.ts';

let shown: ReturnType<typeof render>;
afterEach(() => shown.unmount());

/** The list, open, over an element whose sides are all 4px. */
function open() {
  const onChange = vi.fn();
  const group: GroupProps = {
    el: { classes: '', styles: new Proxy({}, { get: () => '4px' }) } as GroupProps['el'],
    changed: new Set(),
    onChange,
    warn: () => undefined,
    step: () => (v, s) => v + s,
    colors: [],
    sizes: [{ name: '--gap', value: '8px' }],
    opacities: [],
  };
  const marks = { changed: false, warn: undefined };
  shown = render(createElement(SpaceMenu, { group, shown: { of: 'padding', text: '4' }, marks }));
  const find = <T extends Element = HTMLElement>(selector: string) =>
    shown.host.querySelector<T & HTMLElement>(selector);
  act(() => find('button')?.click());
  const input = find<HTMLInputElement>('input[aria-label="Margin bottom"]') as HTMLInputElement;
  return { onChange, find, input, dialog: () => find('[role="dialog"]') };
}

const esc = () =>
  act(() => {
    (document.activeElement ?? document.body).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });

describe('the space list', () => {
  it('is the dialog its button says it opens, with the focus in its first field', () => {
    const { find, dialog } = open();
    expect(find('button')?.getAttribute('aria-haspopup')).toBe('dialog');
    expect(document.activeElement).toBe(dialog()?.querySelector('input'));
  });

  it('gives Esc to a field being typed in, which discards it, and closes at the next', () => {
    const { input, dialog, onChange, find } = open();
    act(() => input.focus());
    type(input, '40');
    esc();
    expect(dialog()).not.toBeNull();
    expect(input.value).toBe('4');
    expect(document.activeElement).toBe(input);
    esc();
    expect(dialog()).toBeNull();
    expect(document.activeElement).toBe(find('button'));
    expect(onChange).not.toHaveBeenCalled();
  });

  it('closes at once on Esc from a field nobody typed in', () => {
    const { input, dialog } = open();
    act(() => input.focus());
    esc();
    expect(dialog()).toBeNull();
  });

  it('closes a token list open in it, and stays', () => {
    const { dialog, find } = open();
    act(() => find('button[aria-label="Margin bottom token"]')?.click());
    expect(find('.token-choices')).not.toBeNull();
    esc();
    expect(find('.token-choices')).toBeNull();
    expect(dialog()).not.toBeNull();
  });

  it('applies what was typed when it is pressed outside, as a field does on blur', () => {
    const { input, dialog, onChange } = open();
    act(() => input.focus());
    type(input, '40');
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(dialog()).toBeNull();
    expect(onChange).toHaveBeenCalledWith('margin-bottom', '40px');
  });
});
