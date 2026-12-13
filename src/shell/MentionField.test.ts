// @vitest-environment happy-dom
import { act, createElement, useState } from 'react';
import { describe, expect, it } from 'vitest';
import { MentionField } from './MentionField.tsx';
import { render } from './testRender.ts';

function Field() {
  const [value, setValue] = useState('');
  return createElement(MentionField, {
    value,
    onChange: setValue,
    names: ['Ada', 'Alan'],
    onSubmit: () => {},
    onEscape: () => {},
    label: 'Comment',
    placeholder: '',
  });
}

function type(box: HTMLTextAreaElement, text: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
  act(() => {
    set?.call(box, text);
    box.setSelectionRange(text.length, text.length);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('MentionField', () => {
  it('points the textarea at the list its active option is in, and only while the list is open', () => {
    const { host, unmount } = render(createElement(Field));
    const box = host.querySelector('textarea') as HTMLTextAreaElement;
    expect(box.getAttribute('aria-controls')).toBeNull();
    expect(box.getAttribute('aria-activedescendant')).toBeNull();
    type(box, '@A');
    const list = host.querySelector('ul[aria-label="Mention"]') as HTMLElement;
    expect(list).not.toBeNull();
    expect(list.id).not.toBe('');
    expect(box.getAttribute('aria-controls')).toBe(list.id);
    const active = box.getAttribute('aria-activedescendant') as string;
    expect(list.querySelector(`[id="${active}"]`)?.tagName).toBe('BUTTON');
    unmount();
  });
});
