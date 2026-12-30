// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { MAX_MEASURED, readAt } from './measureAt.ts';

const PLACE = 'src/Button.tsx:5:5';
const marked = (place: string, id: string, tag = 'button', more = '') =>
  `<${tag} id="${id}" ${more} data-canvas-source="${place}"></${tag}>`;
const el = (id: string) => document.getElementById(id);
const ids = (read: ReturnType<typeof readAt>) => read.found.map((f) => f.el.id);
const range = { file: 'src/Button.tsx', from: 1, to: 20 };
const ask = { place: PLACE, tag: 'button', html: '<button class="btn">' };

afterEach(() => {
  document.body.innerHTML = '';
});

describe('readAt', () => {
  it('takes the elements at the place with that tag, less the one picked', () => {
    document.body.innerHTML = `${marked(PLACE, 'a')}${marked(PLACE, 'b')}${marked(PLACE, 'c', 'a')}`;
    expect(ids(readAt(ask, el('a')))).toEqual(['b']);
  });

  it('where the line moved, takes the one place of that tag in the component’s lines, and says when it can’t tell', () => {
    document.body.innerHTML = `${marked('src/Button.tsx:7:5', 'a')}${marked('src/Button.tsx:7:5', 'b')}`;
    expect(ids(readAt({ ...ask, range }, null))).toEqual(['a', 'b']);
    document.body.insertAdjacentHTML('beforeend', marked('src/Button.tsx:9:5', 'c'));
    expect(readAt({ ...ask, range }, null)).toEqual({ found: [], lost: true });
    expect(readAt(ask, null)).toEqual({ found: [] });
  });

  it('says where the picked one is written now, and used', () => {
    document.body.innerHTML = `<main data-canvas-source="src/Home.tsx:3:3"><i data-canvas-source="src/Button.tsx:4:3">${marked('src/Button.tsx:6:5', 'a')}</i></main>${marked(PLACE, 'b')}`;
    expect(readAt(ask, el('a'))).toMatchObject({ at: 'src/Button.tsx:6:5', usedIn: 'src/Home.tsx:3:3' });
    // Written in another file now: it is no longer the component's.
    el('a')?.setAttribute('data-canvas-source', 'src/Home.tsx:6:5');
    expect(readAt(ask, el('a'))).not.toHaveProperty('at');
  });

  it('says of each where it is used, whether it is of the edited kind, and whether another edit has it', () => {
    document.body.innerHTML = `<p data-canvas-source="src/Home.tsx:3:3">${marked(PLACE, 'a', 'button', 'class="btn"')}</p>${marked(PLACE, 'b', 'button', 'class="btn ghost"')}`;
    expect(readAt(ask, null, [el('b')]).found).toEqual([
      { el: el('a'), like: true, usedIn: 'src/Home.tsx:3:3' },
      { el: el('b'), own: true },
    ]);
  });

  it('says when there are more than it takes', () => {
    document.body.innerHTML = marked(PLACE, 'x').repeat(MAX_MEASURED + 1);
    const read = readAt(ask, null);
    expect([read.found.length, read.more]).toEqual([MAX_MEASURED, true]);
  });
});
