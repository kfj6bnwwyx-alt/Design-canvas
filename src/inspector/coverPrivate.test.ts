// @vitest-environment happy-dom
// What a picture shows is for a real browser to say (e2e/publish.spec.ts); here, what is found and that it is put back.
import { afterEach, expect, it } from 'vitest';
import { cover } from './capture.ts';
import { arePrivate, coverPrivate } from './coverPrivate.ts';
import { leaveOut } from './pagePrivate.ts';

const { querySelectorAll } = Element.prototype;
// happy-dom has no top layer to ask about.
Element.prototype.querySelectorAll = function (this: Element, s: string) {
  return querySelectorAll.call(this, s.startsWith(':modal') ? 'dialog[open]' : s) as never;
} as never;
afterEach(() => leaveOut([]));

it('hides what is marked, what the project names and what a component marks, and puts the page back as it was', () => {
  document.body.innerHTML =
    '<p id="a" data-private style="color: red">Jane <b class="ph-no-capture">Doe</b></p><p id="b" class="who">Jane</p>' +
    '<select id="s"><option data-private>Jane</option></select><x-card></x-card><p id="open">Hi</p>';
  const root = document.querySelector('x-card')?.attachShadow({ mode: 'open' }) as ShadowRoot;
  root.innerHTML = '<i data-canvas-private>Jane</i>';
  const before = document.documentElement.outerHTML;
  leaveOut(['.who']);
  const c = coverPrivate();
  const hidden = [document.getElementById('a'), document.getElementById('b'), document.getElementById('s')];
  for (const el of [...hidden, root.querySelector('i')]) expect(el?.style.getPropertyValue('opacity')).toBe('0');
  expect(document.getElementById('open')?.getAttribute('style')).toBeNull();
  expect(c.holds()).toBe(true);
  document.body.insertAdjacentHTML(
    'beforeend',
    '<dialog open class="ph-no-capture" style="opacity:1!important">Jane</dialog>',
  );
  expect(c.holds()).toBe(false);
  document.querySelector('dialog')?.remove();
  c.off();
  expect(document.documentElement.outerHTML).toBe(before);
  expect(root.adoptedStyleSheets).toHaveLength(0);
});

it('says which of the elements looked for are private, and takes no picture by a selector it can’t read', () => {
  document.body.innerHTML = '<div data-private><p id="in">Jane</p></div><p id="out">Hi</p>';
  expect(arePrivate(['#in', '#out', '.none', '[['])).toEqual([true, false, false, false]);
  expect(() => cover(['[[']).count).toThrow(/isn’t a selector/);
});
