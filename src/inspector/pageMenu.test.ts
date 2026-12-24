// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { closePageMenus } from './pageMenu.ts';

const heard: string[] = [];
const listen = (e: Event) => heard.push(`${e.type}:${(e as KeyboardEvent).key}:${(e.target as Element).id}`);

beforeEach(() => {
  heard.length = 0;
  document.addEventListener('keydown', listen);
  document.addEventListener('keyup', listen);
});

const page = (html: string) => {
  document.body.innerHTML = html;
};

describe('closePageMenus', () => {
  it('tells a page with a menu open Esc, at what has focus or the button', () => {
    page('<button id="b" aria-haspopup="menu" aria-expanded="true">Menu</button><button id="f">x</button>');
    closePageMenus(document, 'interact');
    expect(heard).toEqual(['keydown:Escape:b', 'keyup:Escape:b']);
    heard.length = 0;
    document.getElementById('f')?.focus();
    closePageMenus(document, 'interact');
    expect(heard[0]).toBe('keydown:Escape:f');
  });

  it('says nothing outside Interact', () => {
    page('<button aria-haspopup="menu" aria-expanded="true">Menu</button>');
    closePageMenus(document, 'inspect');
    expect(heard).toEqual([]);
  });

  it('says nothing with the menu shut, a dialog button expanded, or no button at all', () => {
    page('<button aria-haspopup="menu" aria-expanded="false">a</button>');
    closePageMenus(document, 'interact');
    page('<button aria-haspopup="dialog" aria-expanded="true">b</button><div role="dialog">d</div>');
    closePageMenus(document, 'interact');
    page('<button aria-haspopup="menu" aria-expanded="true" aria-controls="m">c</button><div id="m" hidden></div>');
    closePageMenus(document, 'interact');
    expect(heard).toEqual([]);
  });
});
