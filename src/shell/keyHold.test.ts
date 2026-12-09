// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { holdKeys } from './keyHold.ts';

const heard: string[] = [];
const listen = (e: KeyboardEvent) => heard.push(e.key);
const press = (key: string, init: KeyboardEventInit = {}) =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));

afterEach(() => {
  window.removeEventListener('keydown', listen);
  heard.length = 0;
  vi.useRealTimers();
});

describe('holdKeys', () => {
  it('keeps keys from the board until released, but not ⌘ and Ctrl combinations', () => {
    window.addEventListener('keydown', listen);
    const release = holdKeys();
    press('n');
    press('z', { metaKey: true });
    release();
    press('v');
    expect(heard).toEqual(['z', 'v']);
  });

  it('lets go when a field takes focus, or after a while', () => {
    window.addEventListener('keydown', listen);
    holdKeys();
    const field = document.createElement('input');
    document.body.append(field);
    field.focus();
    press('a');
    vi.useFakeTimers();
    holdKeys(1000);
    press('b');
    vi.advanceTimersByTime(1000);
    press('c');
    field.remove();
    expect(heard).toEqual(['a', 'c']);
  });

  it('lets Escape and Tab through, and puts the letters held into the field when it takes focus', () => {
    vi.useFakeTimers();
    window.addEventListener('keydown', listen);
    holdKeys();
    press('n');
    press('f');
    press('x');
    press('Backspace');
    press('c');
    press('Escape');
    press('Tab');
    expect(heard).toEqual(['Escape', 'Tab']);
    const field = document.createElement('input');
    field.value = 'Untitled';
    field.dataset.heldKeys = '';
    document.body.append(field);
    const typed: string[] = [];
    field.addEventListener('input', () => typed.push(field.value));
    field.focus();
    field.select();
    vi.advanceTimersByTime(0);
    expect(field.value).toBe('nfc');
    expect(typed).toEqual(['nfc']);
    field.remove();
  });

  it('drops the letters held when some other field takes focus first, rather than typing them there', () => {
    vi.useFakeTimers();
    holdKeys();
    press('n');
    press('f');
    const ask = document.createElement('input');
    document.body.append(ask);
    ask.focus();
    vi.advanceTimersByTime(0);
    expect(ask.value).toBe('');
    ask.remove();
  });

  it('lets go sooner than it did', () => {
    vi.useFakeTimers();
    window.addEventListener('keydown', listen);
    holdKeys();
    vi.advanceTimersByTime(1500);
    press('q');
    expect(heard).toEqual(['q']);
  });
});
