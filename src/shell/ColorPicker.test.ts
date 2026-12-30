// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { keyBelongsToTarget } from '../shared/input.ts';
import { ColorPicker, type ColorPickerProps } from './ColorPicker.tsx';
import { render, type } from './testRender.ts';

const views: { unmount: () => void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
  delete (window as { EyeDropper?: unknown }).EyeDropper;
});

function open(value: string, over: Partial<ColorPickerProps> = {}) {
  const onValue = vi.fn();
  const view = render(
    createElement(ColorPicker, { value, format: 'oklch', alpha: true, label: 'Fill', onValue, ...over }),
  );
  views.push(view);
  const slider = (name: string) => view.host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);
  return {
    host: view.host,
    onValue,
    slider: (name: string) => slider(name) as HTMLInputElement,
    has: (name: string) => !!slider(name) || !!view.host.querySelector(`[aria-label="${name}"]`),
    box: () => slider('Colour value') as HTMLInputElement,
    format: () => view.host.querySelector<HTMLSelectElement>('select') as HTMLSelectElement,
    text: () => view.host.textContent ?? '',
  };
}

const press = (on: Element, key: string, more: KeyboardEventInit = {}) =>
  act(() => {
    on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...more }));
  });

const sliders = ['Lightness', 'Chroma', 'Hue', 'Alpha'];

describe('the colour picker', () => {
  it('has four sliders, each with a value that reads', () => {
    const view = open('oklch(0.72 0.11 75)');
    expect(sliders.map((n) => view.slider(n).getAttribute('aria-valuetext'))).toEqual(['72%', '0.11', '75°', '100%']);
    expect([view.slider('Chroma').min, view.slider('Chroma').max]).toEqual(['0', '0.4']);
    expect(view.box().value).toBe('oklch(0.72 0.11 75)');
    expect(view.format().value).toBe('oklch');
  });

  it.each([
    ['Lightness', 'oklch(0.73 0.11 75)', 'oklch(0.82 0.11 75)'],
    ['Chroma', 'oklch(0.72 0.12 75)', 'oklch(0.72 0.21 75)'],
    ['Hue', 'oklch(0.72 0.11 76)', 'oklch(0.72 0.11 85)'],
  ])('steps %s with the arrows, ten times as far with Shift', (name, one, ten) => {
    const view = open('oklch(0.72 0.11 75)');
    press(view.slider(name), 'ArrowRight');
    expect(view.onValue).toHaveBeenLastCalledWith(one);
    press(view.slider(name), 'ArrowLeft');
    press(view.slider(name), 'ArrowUp', { shiftKey: true });
    expect(view.onValue).toHaveBeenLastCalledWith(ten);
  });

  it('steps alpha by 1%', () => {
    const view = open('oklch(0.72 0.11 75)');
    press(view.slider('Alpha'), 'ArrowDown');
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(0.72 0.11 75 / 0.99)');
    press(view.slider('Alpha'), 'ArrowDown', { shiftKey: true });
    expect(view.onValue).toHaveBeenLastCalledWith('oklch(0.72 0.11 75 / 0.89)');
  });

  it('says a colour is too vivid for some screens, only where it is written as it is', () => {
    const vivid = open('oklch(0.8 0.36 145)');
    expect(vivid.text()).toContain('Too vivid for some screens');
    const hex = open('oklch(0.8 0.36 145)', { format: 'hex' });
    expect(hex.text()).not.toContain('Too vivid');
    expect(Number(hex.slider('Chroma').value)).toBeCloseTo(0.252, 2);
  });

  it('changes nothing as the format changes, and writes the next pick in it', () => {
    const view = open('oklch(0.72 0.11 75)');
    act(() => {
      view.format().value = 'hex';
      view.format().dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(view.onValue).not.toHaveBeenCalled();
    press(view.slider('Hue'), 'ArrowRight');
    expect(view.onValue.mock.lastCall?.[0]).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('takes a typed colour on Enter, and keeps what it refuses in the box with the reason', () => {
    const view = open('oklch(0.72 0.11 75)');
    type(view.box(), '#f00');
    expect(view.onValue).not.toHaveBeenCalled();
    press(view.box(), 'Enter');
    expect(view.onValue).toHaveBeenLastCalledWith('#ff0000');
    expect(view.format().value).toBe('hex');
    type(view.box(), 'banana');
    press(view.box(), 'Enter');
    expect(view.box().value).toBe('banana');
    expect(view.text()).toContain('Not a colour the canvas can read');
    expect(view.onValue).toHaveBeenCalledTimes(1);
  });

  it('has no alpha and no format for a triplet', () => {
    const view = open('oklch(0.62 0.2 29)', { alpha: false });
    expect(view.has('Alpha')).toBe(false);
    expect(view.host.querySelector('select')).toBeNull();
  });

  it('leaves undo to the board from every slider, and no other key', () => {
    const view = open('oklch(0.72 0.11 75)');
    for (const name of sliders) {
      const at = view.slider(name);
      expect(keyBelongsToTarget(at, { code: 'KeyZ', key: 'z', metaKey: true } as KeyboardEvent)).toBe(false);
      expect(keyBelongsToTarget(at, { code: 'Backspace', key: 'Backspace' } as KeyboardEvent)).toBe(true);
    }
  });

  it('leaves undo to the board from the format choice', () => {
    const view = open('oklch(0.72 0.11 75)');
    expect(keyBelongsToTarget(view.format(), { code: 'KeyZ', key: 'z', metaKey: true } as KeyboardEvent)).toBe(false);
  });

  it('picks from the screen only where the browser can', async () => {
    expect(open('#000000', { format: 'hex' }).text()).not.toContain('Pick from the screen');
    (window as { EyeDropper?: unknown }).EyeDropper = class {
      open = async () => ({ sRGBHex: '#1f6feb' });
    };
    const view = open('rgba(0, 0, 0, 0.5)', { format: 'rgb' });
    const button = [...view.host.querySelectorAll('button')].find((b) => b.textContent === 'Pick from the screen');
    await act(async () => button?.click());
    expect(view.onValue).toHaveBeenLastCalledWith('rgba(31, 111, 235, 0.5)');
  });
});
