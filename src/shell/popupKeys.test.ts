// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { closesPopup, focusAfterClose } from './popupKeys.ts';

function popup() {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = '<button id="opener"></button><div><button id="item"></button><input id="box"></div>';
  document.body.append(wrapper);
  return wrapper;
}

describe('closesPopup', () => {
  it('is Esc, and no other key', () => {
    expect(closesPopup({ key: 'Escape', isComposing: false })).toBe(true);
    expect(closesPopup({ key: 'Enter', isComposing: false })).toBe(false);
  });

  it('leaves the Esc that ends a composition to the field', () => {
    expect(closesPopup({ key: 'Escape', isComposing: true })).toBe(false);
  });
});

describe('focusAfterClose', () => {
  it('goes back to the button that opened it when the focus was inside', () => {
    const wrapper = popup();
    const opener = wrapper.querySelector('#opener');
    expect(focusAfterClose(wrapper, wrapper.querySelector('#item'))).toBe(opener);
    expect(focusAfterClose(wrapper, wrapper.querySelector('#box'))).toBe(opener);
    expect(focusAfterClose(wrapper, opener)).toBe(opener);
  });

  it('moves nothing when the focus was elsewhere, or nowhere', () => {
    const wrapper = popup();
    expect(focusAfterClose(wrapper, document.body)).toBeNull();
    expect(focusAfterClose(wrapper, null)).toBeNull();
    expect(focusAfterClose(null, document.body)).toBeNull();
  });
});
