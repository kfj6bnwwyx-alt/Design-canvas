// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import { instancesAt } from './measureAt.ts';

const PLACE = 'src/Button.tsx:5:5';
const marked = (place: string, id: string, tag = 'button') =>
  `<${tag} id="${id}" data-canvas-source="${place}"></${tag}>`;
const ids = (els: Element[]) => els.map((e) => e.id);
const range = { file: 'src/Button.tsx', from: 1, to: 20 };

afterEach(() => {
  document.body.innerHTML = '';
});

describe('instancesAt', () => {
  it('takes the elements at the place with that tag, less the one picked', () => {
    document.body.innerHTML = `${marked(PLACE, 'a')}${marked(PLACE, 'b')}${marked(PLACE, 'c', 'a')}`;
    const picked = document.getElementById('a');
    expect(ids(instancesAt({ place: PLACE, tag: 'button' }, picked))).toEqual(['b']);
  });

  it('where the line moved, takes the one place of that tag in the component’s lines, never a guess among several', () => {
    document.body.innerHTML = `${marked('src/Button.tsx:7:5', 'a')}${marked('src/Button.tsx:7:5', 'b')}`;
    expect(ids(instancesAt({ place: PLACE, tag: 'button', range }, null))).toEqual(['a', 'b']);
    document.body.insertAdjacentHTML('beforeend', marked('src/Button.tsx:9:5', 'c'));
    expect(instancesAt({ place: PLACE, tag: 'button', range }, null)).toEqual([]);
    expect(instancesAt({ place: PLACE, tag: 'button' }, null)).toEqual([]);
  });
});
