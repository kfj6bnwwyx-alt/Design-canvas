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
  const choices = [
    { name: '--card-pad', value: '16px' },
    { name: '--gap', value: '0.5rem' },
  ];

  it('is marked where the value comes from a token, and says which in its tooltip and to a screen reader', () => {
    const { input, view } = field('16px', { token: '--card-pad', choices, title: 'padding-top' });
    const label = view.host.querySelector('label');
    expect(label?.classList.contains('has-token')).toBe(true);
    expect(label?.title).toBe('padding-top\nfrom --card-pad');
    expect(input.getAttribute('aria-description')).toBe('from --card-pad');
    expect(field('16px').view.host.querySelector('.has-token')).toBeNull();
  });

  it('lists the page’s size tokens in a menu, smallest first, opened from the field with Alt + ↓', () => {
    const { input, view, onChange } = field('16px', { choices, token: '--card-pad' });
    expect(view.host.querySelector('datalist')).toBeNull();
    expect(view.host.querySelector('[role="menu"]')).toBeNull();
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    });
    const rows = [...view.host.querySelectorAll('[role="menuitemradio"] .token-name')].map((n) => n.textContent);
    expect(rows).toEqual(['--gap', '--card-pad']);
    expect(view.host.querySelector('[aria-checked="true"]')?.textContent).toContain('--card-pad');
    const gap = view.host.querySelectorAll<HTMLElement>('[role="menuitemradio"]')[0];
    act(() => gap.click());
    expect(onChange).toHaveBeenCalledExactlyOnceWith('var(--gap)');
    expect(view.host.querySelector('[role="menu"]')).toBeNull();
    expect(document.activeElement).toBe(input);
  });

  it('goes back to the plain value with No token, offered only while the field has a token', () => {
    const open = (el: HTMLInputElement) =>
      act(() => {
        el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
      });
    const a = field('16px', { choices, token: '--card-pad' });
    open(a.input);
    const none = [...a.view.host.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (r) => r.textContent === 'No token',
    );
    act(() => none?.click());
    expect(a.onChange).toHaveBeenCalledExactlyOnceWith('16px');
    const b = field('16px', { choices });
    open(b.input);
    expect(b.view.host.textContent).not.toContain('No token');
  });

  it('has a search field once there are more than eight tokens', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ name: `--s-${i}`, value: `${i + 1}px` }));
    const { input, view } = field('1px', { choices: many });
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    });
    const search = view.host.querySelector<HTMLInputElement>('input[type="search"]');
    expect(search).not.toBeNull();
    type(search as HTMLInputElement, '--s-3');
    expect(view.host.querySelectorAll('[role="menuitemradio"]').length).toBe(1);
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

describe('NumberField arrows through a token family', () => {
  const choices = [
    { name: '--space-2', value: '8px' },
    { name: '--space-3', value: '12px' },
    { name: '--space-4', value: '16px' },
    { name: '--radius', value: '4px' },
  ];
  const withAlt = (input: HTMLInputElement, key: string) =>
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key, altKey: true, bubbles: true }));
    });

  it('goes to the next larger or smaller token, and stops at the family’s end', () => {
    const { input, onChange } = field('12px', { choices, token: '--space-3' });
    press(input, 'ArrowUp');
    press(input, 'ArrowDown');
    expect(onChange.mock.calls).toEqual([['var(--space-4)'], ['var(--space-2)']]);
    const end = field('16px', { choices, token: '--space-4' });
    press(end.input, 'ArrowUp');
    expect(end.onChange).not.toHaveBeenCalled();
  });

  it('keeps going from a token it was just given, before the page names it', () => {
    const { input, onChange } = field('8px', { choices });
    type(input, '--space-2');
    press(input, 'Enter');
    expect(onChange).toHaveBeenLastCalledWith('var(--space-2)');
  });

  it('steps the value as before with Alt, with no token, or with a token that has no family', () => {
    const alt = field('12px', { choices, token: '--space-3' });
    withAlt(alt.input, 'ArrowUp');
    expect(alt.onChange).toHaveBeenCalledExactlyOnceWith('13px');
    const none = field('12px', { choices });
    press(none.input, 'ArrowUp');
    expect(none.onChange).toHaveBeenCalledExactlyOnceWith('13px');
    const lone = field('4px', { choices, token: '--radius' });
    press(lone.input, 'ArrowUp');
    expect(lone.onChange).toHaveBeenCalledExactlyOnceWith('5px');
  });

  it('says so in the title', () => {
    const { view } = field('12px', { choices, token: '--space-3', title: 'padding-top' });
    expect(view.host.querySelector('label')?.title).toContain('go through the --space tokens');
  });
});

describe('NumberField’s list, with the tokens that fit the field first', () => {
  const openList = (input: HTMLInputElement) =>
    act(() => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', altKey: true, bubbles: true }));
    });
  const names = (host: HTMLElement) =>
    [...host.querySelectorAll('[role="menuitemradio"] .token-name')].map((n) => n.textContent);
  const mixed = [
    { name: '--card-pad', value: '16px' },
    { name: '--radius-lg', value: '12px' },
    { name: '--radius-sm', value: '4px' },
    { name: '--gap', value: '8px' },
  ];

  it('opens on the tokens that fit the field, with the others closed and counted', () => {
    const { input, view } = field('4px', { choices: mixed, prop: 'border-radius' });
    openList(input);
    expect(names(view.host)).toEqual(['--radius-sm', '--radius-lg']);
    const others = view.host.querySelector<HTMLElement>('.token-others');
    expect(others?.textContent).toContain('Other sizes');
    expect(others?.textContent).toContain('2');
    expect(others?.getAttribute('aria-expanded')).toBe('false');
    act(() => others?.click());
    expect(others?.getAttribute('aria-expanded')).toBe('true');
    expect(names(view.host)).toEqual(['--radius-sm', '--radius-lg', '--gap', '--card-pad']);
  });

  it('opens the other sizes from the start when the field’s token is one of them', () => {
    const { input, view } = field('8px', { choices: mixed, prop: 'border-radius', token: '--gap' });
    openList(input);
    expect(names(view.host)).toHaveLength(4);
    expect(document.activeElement?.getAttribute('aria-checked')).toBe('true');
  });

  const layered = [
    { name: '--radius-control', value: '8px', pointsAt: '--radius-8' },
    { name: '--radius-8', value: '8px', usedBy: ['--radius-control'] },
    { name: '--gap', value: '8px' },
  ];
  const folds = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>('.token-others')];

  it('keeps the raw values closed and counted, above the other sizes', () => {
    const { input, view } = field('4px', { choices: layered, prop: 'border-radius' });
    openList(input);
    expect(names(view.host)).toEqual(['--radius-control']);
    expect(folds(view.host).map((f) => f.textContent)).toEqual(['Used by other tokens1', 'Other sizes1']);
    act(() => folds(view.host)[0].click());
    expect(names(view.host)).toEqual(['--radius-control', '--radius-8']);
  });

  it('opens the raw values from the start when the field’s token is one', () => {
    const { input, view } = field('8px', { choices: layered, prop: 'border-radius', token: '--radius-8' });
    openList(input);
    expect(folds(view.host).map((f) => f.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
    expect(document.activeElement?.getAttribute('aria-checked')).toBe('true');
  });

  it('has no headings where the field has no use or nothing fits', () => {
    for (const over of [{ prop: 'width' }, {}, { prop: 'font-size' }]) {
      const { input, view } = field('4px', { choices: mixed, ...over });
      openList(input);
      expect(names(view.host)).toHaveLength(4);
      expect(view.host.querySelector('.token-group, .token-others')).toBeNull();
    }
  });

  it('goes through a family with the arrows whichever group it is in', () => {
    const choices = [...mixed, { name: '--step-1', value: '4px' }, { name: '--step-2', value: '8px' }];
    const { input, onChange } = field('4px', { choices, prop: 'border-radius', token: '--step-1' });
    press(input, 'ArrowUp');
    expect(onChange).toHaveBeenCalledExactlyOnceWith('var(--step-2)');
  });

  it('keeps Other sizes under the focus as it is pressed, and searches every token with no headings', () => {
    const many = [...mixed, ...Array.from({ length: 6 }, (_, i) => ({ name: `--step-${i}`, value: `${i + 1}px` }))];
    const { input, view } = field('4px', { choices: many, prop: 'border-radius' });
    openList(input);
    const others = view.host.querySelector<HTMLElement>('.token-others');
    act(() => {
      others?.focus();
      others?.click();
    });
    expect(document.activeElement).toBe(others);
    act(() => others?.click());
    type(view.host.querySelector('input[type="search"]') as HTMLInputElement, 'gap');
    expect(names(view.host)).toEqual(['--gap']);
    expect(view.host.querySelector('.token-group, .token-others')).toBeNull();
  });
});

describe('scrubbing', () => {
  /** A drag of the label 40px to the right. */
  const scrub = (host: HTMLElement) => {
    const label = host.querySelector('.field-label') as HTMLElement;
    label.setPointerCapture = () => {};
    act(() => {
      label.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 0 }));
      label.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: 40 }));
      label.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 40 }));
    });
  };

  it('steps the value', () => {
    const { view, onChange } = field('8px');
    scrub(view.host);
    expect(onChange).toHaveBeenCalledWith('18px');
  });

  it('does nothing on Mixed', () => {
    const { view, onChange } = field('0px 8px 8px', { mixed: true });
    scrub(view.host);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('NumberField when its value changes underneath', () => {
  const over = { label: '', name: 'f', step: (n: number, s: number) => n + s };

  it('keeps what is being typed, and drops a draft nobody is in', () => {
    const { input, view, onChange } = field('8px');
    const next = (value: string) => view.rerender(createElement(NumberField, { ...over, value, onChange }));
    document.body.append(view.host);
    act(() => input.focus());
    type(input, '3');
    next('12px');
    expect(input.value).toBe('3');
    press(input, 'ArrowUp');
    expect(onChange).toHaveBeenLastCalledWith('13px');
    expect(input.value).toBe('12');
    view.unmount();
  });
});
