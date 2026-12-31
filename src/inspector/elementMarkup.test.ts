// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { saidText, saysLess, trimmedHtml } from './elementMarkup.ts';

it('leaves out what is typed of an element inside an editable part, as of the part itself', () => {
  document.body.innerHTML = '<div contenteditable="true"><p class="a">Hi <b>Jane</b></p></div><p id="open">Hi</p>';
  for (const selector of ['div', 'p.a', 'b']) {
    const el = document.querySelector(selector) as Element;
    expect(saidText(el)).toBe('');
    expect(trimmedHtml(el)).not.toMatch(/Jane|Hi/);
    expect(saysLess(el)).toBe(true);
  }
  expect(saidText(document.getElementById('open') as Element)).toBe('Hi');
});
