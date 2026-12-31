// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { BorderGroup } from './BorderShadow.tsx';
import type { GroupProps } from './StyleGroups.tsx';
import { render } from './testRender.ts';

describe('a border whose sides differ in width', () => {
  it('reads Mixed, and arrows leave the sides as they are', () => {
    const onChange = vi.fn();
    const styles = { 'border-width': '1px 2px', 'border-color': '#000', 'border-style': 'solid' };
    const view = render(
      createElement(BorderGroup, {
        el: { id: 'e1', classes: '', styles } as unknown as ElementSnapshot,
        changed: new Set<string>(),
        onChange,
        warn: () => undefined,
        step: () => (v: number, s: number) => v + s,
        colors: [],
        sizes: [],
        opacities: [],
      } satisfies GroupProps),
    );
    const input = view.host.querySelector<HTMLInputElement>('input[inputmode="decimal"]') as HTMLInputElement;
    expect(input.placeholder).toBe('Mixed');
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    });
    expect(onChange).not.toHaveBeenCalled();
    view.unmount();
  });
});
