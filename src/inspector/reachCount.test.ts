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

  it('says nothing of an element written elsewhere', () => {
    document.body.innerHTML = `<p data-canvas-source="src/Home.tsx:2:3">y</p>${row}`;
    expect(count('p').place).toBeUndefined();
  });
});
