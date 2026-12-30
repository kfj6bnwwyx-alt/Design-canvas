// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ColorWell } from './ColorWell.tsx';
import { render, type } from './testRender.ts';

const views: { unmount: () => void }[] = [];
afterEach(() => {
  for (const view of views.splice(0)) view.unmount();
});

function show(over: { label?: string; value?: string; paint?: string } = {}) {
  const onValue = vi.fn();
  const { label = 'Fill', value = 'rgb(31, 111, 235)', paint = value } = over;
  const view = render(createElement(ColorWell, { label, value, paint, format: 'hex', alpha: true, onValue }));
  views.push(view);
  const well = view.host.querySelector('button') as HTMLButtonElement;
  const dialog = () => view.host.querySelector('[role="dialog"]');
  const field = (name: string) => view.host.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`);
  return { onValue, well, dialog, field, open: () => act(() => well.click()) };
}

const pressEsc = () =>
  act(() => {
    (document.activeElement ?? window).dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
  });

describe('a colour well', () => {
  it('is a button named for the field and its colour', () => {
    expect(show().well.getAttribute('aria-label')).toBe('Fill colour, #1f6feb');
    expect(show({ value: 'rgba(0, 0, 0, 0)' }).well.getAttribute('aria-label')).toBe('Fill colour, none');
    expect(show({ label: 'Colour' }).well.getAttribute('aria-label')).toBe('Colour, #1f6feb');
  });

  it('opens the picker as a dialog of the same name, with the focus on Lightness', () => {
    const view = show();
    expect(view.dialog()).toBeNull();
    view.open();
    expect(view.dialog()?.getAttribute('aria-label')).toBe('Fill');
    expect(view.well.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(view.field('Lightness'));
    expect(view.onValue).not.toHaveBeenCalled();
  });

  it('closes on Esc, the focus back on its button', () => {
    const view = show();
    view.open();
    pressEsc();
    expect(view.dialog()).toBeNull();
    expect(document.activeElement).toBe(view.well);
  });

  it('gives the first Esc to what is typed, and closes on the next', () => {
    const view = show();
    view.open();
    const box = view.field('Colour value') as HTMLInputElement;
    act(() => box.focus());
    type(box, '#f00');
    pressEsc();
    expect(view.dialog()).not.toBeNull();
    expect(box.value).toBe('#1f6feb');
    pressEsc();
    expect(view.dialog()).toBeNull();
    expect(view.onValue).not.toHaveBeenCalled();
  });

  it.each([
    ['the panel scrolls', () => document.dispatchEvent(new Event('scroll'))],
    ['the window changes size', () => window.dispatchEvent(new Event('resize'))],
  ])('rests the focus on its button when it closes because %s', (_why, move) => {
    for (const name of ['Hue', 'Colour value']) {
      const view = show();
      document.body.append(view.well.closest('.color-well')?.parentElement as HTMLElement);
      view.open();
      act(() => view.field(name)?.focus());
      act(() => {
        move();
      });
      expect(view.dialog()).toBeNull();
      expect(document.activeElement).toBe(view.well);
    }
  });

  it('closes on a press outside, applying what was typed', () => {
    const view = show();
    view.open();
    const box = view.field('Colour value') as HTMLInputElement;
    act(() => box.focus());
    type(box, '#f00');
    act(() => {
      document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    });
    expect(view.dialog()).toBeNull();
    expect(view.onValue).toHaveBeenCalledExactlyOnceWith('#ff0000');
  });
});
