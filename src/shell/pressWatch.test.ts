// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { watchPress } from './pressWatch.ts';

const send = (type: string, init: PointerEventInit = {}) =>
  document.body.dispatchEvent(new PointerEvent(type, { bubbles: true, ...init }));

it('knows whether a press on the shell is being held', () => {
  const press = watchPress(window);
  expect(press.held()).toBe(false);
  send('pointerdown');
  expect(press.held()).toBe(true);
  send('pointermove', { buttons: 1 });
  expect(press.held()).toBe(true);
  for (const end of ['pointerup', 'pointercancel']) {
    send('pointerdown');
    send(end);
    expect(press.held()).toBe(false);
  }
  press.stop();
  send('pointerdown');
  expect(press.held()).toBe(false);
});

it('lets go of a press whose end went elsewhere', () => {
  const press = watchPress(window);
  send('pointerdown');
  // Let go over a screen, which hears it instead: the next move has no button down.
  send('pointermove', { buttons: 0 });
  expect(press.held()).toBe(false);
  send('pointerdown');
  window.dispatchEvent(new Event('blur'));
  expect(press.held()).toBe(false);
  press.stop();
});
