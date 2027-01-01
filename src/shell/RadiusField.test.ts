// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { AppearanceGroup, type GroupProps } from './StyleGroups.tsx';
import { render, type } from './testRender.ts';

const CORNERS = ['Top left radius', 'Top right radius', 'Bottom left radius', 'Bottom right radius'];
const views: { unmount: () => void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
});

function show(radius: string, id = 'e1') {
  const onChange = vi.fn();
  const node = (value: string, elId: string) =>
    createElement(AppearanceGroup, {
      el: {
        id: elId,
        classes: '',
        styles: {
          'border-radius': value,
          opacity: '1',
          visibility: 'visible',
          color: '#000',
          'background-color': '#fff',
        },
      } as unknown as ElementSnapshot,
      changed: new Set<string>(),
      onChange,
      warn: () => undefined,
      step: () => (v: number, s: number) => v + s,
      colors: [],
      sizes: [],
      opacities: [],
    } satisfies GroupProps);
  const view = render(node(radius, id));
  views.push(view);
  const input = (name: string) => view.host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);
  return {
    onChange,
    input,
    one: () => input('Border radius') as HTMLInputElement,
    button: () =>
      view.host.querySelector<HTMLButtonElement>('button[aria-label="Set each corner"]') as HTMLButtonElement,
    corners: () => CORNERS.map((n) => input(n)?.value),
    change: (value: string, elId = id) => view.rerender(node(value, elId)),
  };
}

const press = (on: Element, key: string) =>
  act(() => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

describe('the radius fields', () => {
  it('has one field for one value, and four on asking', () => {
    const view = show('8px');
    expect(view.one().value).toBe('8');
    expect(view.button().getAttribute('aria-pressed')).toBe('false');
    expect(view.input(CORNERS[0])).toBeNull();
    act(() => view.button().click());
    expect(view.button().getAttribute('aria-pressed')).toBe('true');
    expect(view.corners()).toEqual(['8', '8', '8', '8']);
  });

  it('reads Mixed with the four open, which stay and keep the focus once the corners match', () => {
    const view = show('0px 8px 8px');
    expect([view.one().value, view.one().placeholder]).toEqual(['', 'Mixed']);
    expect(view.corners()).toEqual(['0', '8', '8', '8']);
    const corner = view.input(CORNERS[3]) as HTMLInputElement;
    corner.focus();
    view.change('8px');
    expect(view.corners()).toEqual(['8', '8', '8', '8']);
    expect(document.activeElement).toBe(corner);
    view.change('8px', 'e2');
    expect(view.input(CORNERS[0])).toBeNull();
  });

  it('steps nothing on Mixed, and takes a typed value for all four', () => {
    const view = show('0px 8px 8px');
    press(view.one(), 'ArrowUp');
    expect(view.onChange).not.toHaveBeenCalled();
    type(view.one(), '12');
    press(view.one(), 'Enter');
    expect(view.onChange).toHaveBeenCalledWith('border-radius', '12px');
  });

  it('writes one corner into the whole value', () => {
    const view = show('8px');
    act(() => view.button().click());
    press(view.input(CORNERS[2]) as HTMLInputElement, 'ArrowUp');
    expect(view.onChange).toHaveBeenCalledWith('border-radius', '8px 8px 8px 9px', 'border-bottom-left-radius');
  });

  it('shows an oval radius as it is, to be changed in code', () => {
    const view = show('20px / 10px');
    expect(view.one().placeholder).toBe('20px / 10px');
    expect(view.button().disabled).toBe(true);
    expect(view.button().title).toBe('Oval corners are changed in code');
    press(view.one(), 'ArrowUp');
    expect(view.onChange).not.toHaveBeenCalled();
    expect(view.input(CORNERS[0])).toBeNull();
  });
});
