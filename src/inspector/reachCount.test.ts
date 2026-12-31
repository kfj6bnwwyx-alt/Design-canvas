// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest';
import type { ReachAsk } from '../shared/reachCount.ts';
import { findInstances } from './instances.ts';
import { countReach } from './reachCount.ts';

const ask: ReachAsk = {
  requestId: 'r1',
  file: 'src/Row.tsx',
  from: 1,
  to: 20,
  users: ['src/Home.tsx'],
  outline: false,
  written: 1,
};
const row = '<li data-canvas-source="src/Row.tsx:3:5"><b data-canvas-source="src/Row.tsx:4:7">x</b></li>';
const seen = (a: Parameters<typeof findInstances>[0]) => findInstances(a, () => true);
const count = (selector: string) => countReach(ask, document.querySelector(selector), seen, () => true);

afterEach(() => {
  document.body.innerHTML = '';
});

describe('countReach', () => {
  it('counts the instances, and says where the picked one is used and how many are beside it', () => {
    document.body.innerHTML = `<div data-canvas-source="src/Home.tsx:8:3"><ul data-canvas-source="src/Home.tsx:9:5">${row}${row}${row}</ul></div>`;
    expect(count('b')).toMatchObject({
      count: 3,
      capped: false,
      marked: true,
      place: { usedIn: 'src/Home.tsx:9:5', together: 3 },
    });
  });

  it('says no place where nothing around it is written in a file that uses it', () => {
    document.body.innerHTML = `<ul>${row}</ul>`;
    expect(count('li').place).toEqual({ together: 1 });
  });

  it('climbs by the component’s own lines, where another component of its file is around it', () => {
    const F = 'src/ui/card.tsx';
    const title = (n: number) => `<h3 data-canvas-source="${F}:20:5">${n}</h3>`;
    const card = `<div data-canvas-source="${F}:5:5">${title(1)}${title(2)}</div>`;
    document.body.innerHTML = `<ul data-canvas-source="src/Home.tsx:3:3">${card.repeat(3)}</ul>`;
    const titles = { ...ask, file: F, from: 18, to: 24, written: 1 };
    const { place, count: n } = countReach(titles, document.querySelector('h3'), seen, () => true);
    expect(n).toBe(6);
    // Two titles in one card: the cards are no part of the title.
    expect(place).toEqual({ usedIn: 'src/Home.tsx:3:3', together: 2 });
  });

  it('says nothing of an element written elsewhere', () => {
    document.body.innerHTML = `<p data-canvas-source="src/Home.tsx:2:3">y</p>${row}`;
    expect(count('p').place).toBeUndefined();
  });
});
