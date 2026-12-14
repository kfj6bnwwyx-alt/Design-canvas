// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { NumberField } from './NumberField.tsx';
import { render } from './testRender.ts';

function field(value: string, over: Record<string, unknown> = {}) {
  const onChange = vi.fn();
  const view = render(
    createElement(NumberField, {
      label: '',
      name: 'f',
      value,
      onChange,
      step: (n: number, s: number) => n + s,
      ...over,
    }),
  );
  const input = view.host.querySelector('input') as HTMLInputElement;
  return { input, onChange, view };
}

const press = (input: HTMLInputElement, key: string) =>
  act(() => {
    input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });

describe('NumberField with its unit always shown', () => {
  it('shows the field’s own unit too, where it is bare by default', () => {
    expect(field('16px').input.value).toBe('16');
    expect(field('16px', { withUnit: true }).input.value).toBe('16px');
    expect(field('1.5rem', { withUnit: true, unit: 'rem' }).input.value).toBe('1.5rem');
  });

  it('shows a bare number bare', () => {
    expect(field('700', { withUnit: true, unit: '' }).input.value).toBe('700');
  });

  it('steps in the unit the value is written in, by its own step', () => {
    const { input, onChange } = field('1rem', {
      withUnit: true,
      unit: 'rem',
      step: (n: number, s: number) => n + s * 0.25,
    });
    press(input, 'ArrowUp');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('1.25rem');
  });

  it('keeps a bare number bare when stepped, and does not turn it into pixels', () => {
    const { input, onChange } = field('1.5', { withUnit: true, unit: '', step: (n: number, s: number) => n + s * 0.1 });
    press(input, 'ArrowUp');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('1.6');
  });
});
