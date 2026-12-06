// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { ClassChanges } from './volatileClasses.ts';

let time = 0;
let changes: ClassChanges;
let li: HTMLElement;

beforeEach(() => {
  time = 10_000;
  changes = new ClassChanges(() => time);
  document.body.innerHTML = '<ul><li class="msg"></li></ul>';
  li = document.querySelector('li') as HTMLElement;
});

describe('ClassChanges', () => {
  it('takes a class just added to be a moment of the element, not part of what it is', () => {
    changes.note(li, 'msg', 'msg in');
    expect(changes.isVolatile(li, 'in')).toBe(true);
    expect(changes.isVolatile(li, 'msg')).toBe(false);
  });

  it('takes it for the element’s own once it has stayed a while', () => {
    changes.note(li, 'msg', 'msg selected');
    time += 2500;
    expect(changes.isVolatile(li, 'selected')).toBe(false);
  });

  it('takes a class that has been taken off to come and go, however long ago', () => {
    changes.note(li, 'msg in', 'msg');
    time += 60_000;
    expect(changes.isVolatile(li, 'in')).toBe(true);
  });

  it('knows each element on its own', () => {
    changes.note(li, 'msg', 'msg in');
    const other = document.createElement('li');
    other.className = 'msg in';
    expect(changes.isVolatile(other, 'in')).toBe(false);
  });

  it('copes with a class attribute that was not there, or is gone', () => {
    changes.note(li, null, 'a b');
    changes.note(li, 'a b', null);
    expect(changes.isVolatile(li, 'a')).toBe(true);
  });
});
