// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { focusBack } from './focusBack.ts';

const button = (name: string) => {
  const b = document.createElement('button');
  b.textContent = name;
  document.body.append(b);
  return b;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('focusBack', () => {
  it('goes back to what opened the dialog', () => {
    const row = button('row');
    const card = button('card');
    focusBack(row, () => card);
    expect(document.activeElement).toBe(row);
  });

  it('goes to the fallback when the opener is gone or was the page', () => {
    const card = button('card');
    const gone = button('gone');
    gone.remove();
    focusBack(gone, () => card);
    expect(document.activeElement).toBe(card);
    card.blur();
    focusBack(document.body, () => card);
    expect(document.activeElement).toBe(card);
  });

  it('leaves focus that has moved on since the dialog closed', () => {
    const row = button('row');
    const elsewhere = button('elsewhere');
    elsewhere.focus();
    focusBack(row, () => row);
    expect(document.activeElement).toBe(elsewhere);
  });
});
