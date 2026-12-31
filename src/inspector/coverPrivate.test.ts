// @vitest-environment happy-dom
// What a picture shows is for a real browser to say (e2e/publish.spec.ts); here, what is found and that it is put back.
import { afterEach, expect, it, vi } from 'vitest';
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

it('empties the fields of a picture to publish, and only a password’s and a secret’s of any other', () => {
  document.body.innerHTML =
    '<input id="mail" type="email" value="jane@x.test"><input id="pw" type="password" value="hunter2">' +
    '<input id="key" name="api_key" value="k1"><input id="city" value="Lagos"><textarea id="note">Owes</textarea>' +
    '<div id="rich" contenteditable><b>Jane</b></div><input id="empty" placeholder="Search"><input id="go" type="submit" value="Go">' +
    '<input id="tick" type="checkbox" value="on">';
  const before = document.documentElement.outerHTML;
  const blank = () =>
    [...document.querySelectorAll<HTMLElement>('[id]')]
      .filter((el) => el.style.getPropertyValue('text-shadow') === 'none')
      .map((el) => el.id);
  // happy-dom doesn't know the fill, which is what a picture is held to: here, what is set with it stands for it.
  const computed = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
    const style = computed(el);
    const fill = (el as HTMLElement).style.getPropertyValue('text-shadow') === 'none' ? 'transparent' : '';
    vi.spyOn(style, 'getPropertyValue').mockReturnValue(fill);
    return style;
  });
  const published = coverPrivate('all');
  expect(blank()).toEqual(['mail', 'pw', 'key', 'city', 'note', 'rich']);
  expect(published).toMatchObject({ count: 0, fields: 6 });
  expect(published.holds()).toBe(true);
  (document.getElementById('empty') as HTMLInputElement).value = 'Jane';
  expect(published.holds()).toBe(false);
  (document.getElementById('empty') as HTMLInputElement).value = '';
  published.off();
  expect(document.documentElement.outerHTML).toBe(before);
  const own = coverPrivate('secret');
  expect(blank()).toEqual(['mail', 'pw', 'key']);
  own.off();
  vi.restoreAllMocks();
});

it('says whether a page has anything to cover at all, shown or not', () => {
  document.body.innerHTML = '<p>Hi</p>';
  expect(coverPrivate().any).toBe(false);
  document.body.innerHTML = '<p data-private hidden>Jane</p>';
  const c = coverPrivate();
  expect(c.any).toBe(true);
  c.off();
});
