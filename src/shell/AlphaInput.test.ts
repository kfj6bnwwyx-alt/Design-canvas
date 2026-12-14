// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { AlphaInput } from './AlphaInput.tsx';
import { render } from './testRender.ts';

function field(percent: number) {
  const onChange = vi.fn();
  const element = (p: number) => createElement(AlphaInput, { prop: 'color', percent: p, onChange });
  const view = render(element(percent));
  const input = view.host.querySelector('input') as HTMLInputElement;
  return { input, onChange, again: (p: number) => view.rerender(element(p)) };
}

const press = (input: HTMLInputElement, key: string, shiftKey = false) =>
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true }));
  });

describe('AlphaInput stepping before the panel has read the change back', () => {
  it('builds a second step on the value just sent, not on the stale prop', () => {
    const { input, onChange } = field(50);
    press(input, 'ArrowUp');
    press(input, 'ArrowUp', true);
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([51, 61]);
  });

  it('steps from the prop again once the panel has read a value back', () => {
    const { input, onChange, again } = field(50);
    press(input, 'ArrowUp');
    again(51);
    press(input, 'ArrowUp');
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([51, 52]);
  });

  it('steps from a changed prop that is not the echo of what it sent', () => {
    const { input, onChange, again } = field(50);
    press(input, 'ArrowUp');
    again(80);
    press(input, 'ArrowDown');
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([51, 79]);
  });

  it('steps from the prop when it has come back to what it was, as after an undo', () => {
    const { input, onChange, again } = field(50);
    press(input, 'ArrowUp');
    again(51);
    again(50);
    press(input, 'ArrowUp');
    expect(onChange.mock.calls.map((c) => c[0])).toEqual([51, 51]);
  });
});
