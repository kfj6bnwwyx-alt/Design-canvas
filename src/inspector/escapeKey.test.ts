// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { InspectMode, InspectorMessage } from '../shared/protocol.ts';
import { hearEscape } from './escapeKey.ts';

let sent: InspectorMessage[] = [];
let mode: InspectMode = 'interact';
let stop: () => void = () => {};
const forged = new WeakSet<Event>();

const settled = () => new Promise((r) => setTimeout(r, 0));
const escaped = () => sent.filter((m) => m.type === 'escaped').length;

function press(on: Element = document.body, init: KeyboardEventInit = {}, made = false) {
  const e = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init });
  if (made) forged.add(e);
  on.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  sent = [];
  mode = 'interact';
  document.body.innerHTML = '<main id="m"><input id="f"><div id="e" contenteditable="true"></div></main>';
  stop = hearEscape(
    (m) => sent.push(m),
    () => mode,
    window,
    (e) => !forged.has(e),
  );
});

afterEach(() => stop());

describe('Escape in a page', () => {
  it('is told to the board in Interact, once the page’s own handlers have had it', async () => {
    press();
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is not when the page used it', async () => {
    document.getElementById('m')?.addEventListener('keydown', (e) => e.preventDefault());
    press(document.getElementById('m') as Element);
    await settled();
    expect(escaped()).toBe(0);
  });

  it('is told though a part of the page stopped it going further', async () => {
    const m = document.getElementById('m') as Element;
    m.addEventListener('keydown', (e) => e.stopPropagation());
    press(m);
    await settled();
    expect(escaped()).toBe(1);
  });

  it('is not when typed into a field, or with a dialog, a modal or a popover open', async () => {
    press(document.getElementById('f') as Element);
    press(document.getElementById('e') as Element);
    await settled();
    expect(escaped()).toBe(0);
    for (const open of ['<dialog open></dialog>', '<div aria-modal="true"></div>']) {
      document.body.insertAdjacentHTML('beforeend', open);
      press();
      await settled();
      expect(escaped(), open).toBe(0);
      document.body.lastElementChild?.remove();
    }
  });

  it('is not when the page closed its dialog with it', async () => {
    document.body.insertAdjacentHTML('beforeend', '<dialog id="d" open></dialog>');
    window.addEventListener('keydown', () => document.getElementById('d')?.removeAttribute('open'), { once: true });
    press();
    await settled();
    expect(escaped()).toBe(0);
  });

  it('is not outside Interact (the board has its keys then), held down, made up by the page, or another key', async () => {
    mode = 'inspect';
    press();
    mode = 'interact';
    press(document.body, { repeat: true });
    press(document.body, {}, true);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settled();
    expect(escaped()).toBe(0);
  });
});
