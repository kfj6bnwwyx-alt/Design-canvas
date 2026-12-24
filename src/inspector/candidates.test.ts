// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { candidatesFor } from './candidates.ts';

const anchor = {
  selector: 'main > button.primary',
  text: 'Save changes',
  html: '<button class="primary large">Save changes</button>',
};
const texts = () => candidatesFor(anchor).map((el) => el.textContent);

describe('candidatesFor', () => {
  beforeEach(() => {
    document.body.innerHTML = `<main>
      <button class="primary large">Save all changes</button>
      <button class="ghost">Cancel</button>
      <button class="ghost">Save draft</button>
      <button class="primary large">Delete</button>
      <a class="primary large">Save changes</a>
      <button class="primary large">Publish</button>
    </main>`;
  });

  it('offers the likeliest three of the same tag, by words, classes and place', () => {
    expect(texts()).toEqual(['Save all changes', 'Delete', 'Publish']);
  });

  it('offers none where nothing shares a word, a class or the place', () => {
    document.body.innerHTML = '<div><button>Other</button></div>';
    expect(texts()).toEqual([]);
  });
});
