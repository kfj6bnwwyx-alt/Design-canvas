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

/** What typing into a controlled input is: the native setter, so React sees a change. */
const type = (input: HTMLInputElement, text: string) =>
  act(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    set?.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

describe('NumberField with the page’s tokens', () => {
  const choices = ['--card-pad', '--gap'];

  it('is marked where the value comes from a token, and says which in its tooltip and to a screen reader', () => {
    const { input, view } = field('16px', { token: '--card-pad', choices, title: 'padding-top' });
    const label = view.host.querySelector('label');
    expect(label?.classList.contains('has-token')).toBe(true);
    expect(label?.title).toBe('padding-top\nfrom --card-pad');
    expect(input.getAttribute('aria-description')).toBe('from --card-pad');
    expect(field('16px').view.host.querySelector('.has-token')).toBeNull();
  });

  it('offers the page’s size tokens as suggestions for typing', () => {
    const { input, view } = field('16px', { choices });
    const list = view.host.querySelector('datalist');
    // At rest it is a plain text box: a list would put an arrow over a value a few characters wide.
    expect(input.getAttribute('list')).toBeNull();
    type(input, '12');
    expect(input.getAttribute('list')).toBeNull();
    type(input, '--');
    expect(input.getAttribute('list')).toBe(list?.id);
    expect([...(list?.querySelectorAll('option') ?? [])].map((o) => o.value)).toEqual(choices);
    const none = field('16px');
    type(none.input, '--');
    expect(none.input.getAttribute('list')).toBeNull();
  });

  it('gives the field the token that was typed, by name or as a var(), on Enter', () => {
    const { input, onChange } = field('16px', { choices });
    type(input, '--card-pad');
    press(input, 'Enter');
    type(input, ' var(--gap) ');
    press(input, 'Enter');
    expect(onChange.mock.calls).toEqual([['var(--card-pad)'], ['var(--gap)']]);
  });

  it('ignores a name that is not one of the page’s, like any other entry it can’t read', () => {
    const { input, onChange } = field('16px', { choices });
    type(input, '--missing');
    press(input, 'Enter');
    type(input, 'var(--nope)');
    press(input, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('16');
  });

  it('does nothing for the token it already has, and still reads a number', () => {
    const { input, onChange } = field('16px', { choices, token: '--gap' });
    type(input, '--gap');
    press(input, 'Enter');
    expect(onChange).not.toHaveBeenCalled();
    type(input, '20');
    press(input, 'Enter');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('20px');
  });
});
