// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageChanges } from './pageChanges.ts';

const settle = () => new Promise((r) => setTimeout(r, 0));

function setUp() {
  const changed = vi.fn();
  const changes = new PageChanges(changed);
  return { changed, changes };
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('PageChanges', () => {
  it('hears nothing until watching', async () => {
    const { changed, changes } = setUp();
    document.body.append(document.createElement('p'));
    changes.frame('start');
    await settle();
    expect(changed).not.toHaveBeenCalled();
  });

  it('hears the page change from a timer or an event', async () => {
    const { changed, changes } = setUp();
    changes.watch(true);
    document.body.append(document.createElement('p'));
    await settle();
    expect(changed).toHaveBeenCalledOnce();
    changes.watch(false);
  });

  it('counts a chain of frames started from outside any frame', () => {
    const { changed, changes } = setUp();
    changes.watch(true);
    changes.frame('start');
    expect(changed).toHaveBeenCalledOnce();
    changes.watch(false);
  });

  it('counts a page timer having run, which may have started what shows only on a held loop’s frame', () => {
    const { changed, changes } = setUp();
    changes.frame('timer');
    expect(changed).not.toHaveBeenCalled();
    changes.watch(true);
    changes.frame('timer');
    expect(changed).toHaveBeenCalledOnce();
    changes.watch(false);
  });

  it('takes what a loop’s own frame changed as no change', async () => {
    const { changed, changes } = setUp();
    changes.watch(true);
    const p = document.createElement('p');
    document.body.append(p);
    await settle();
    changed.mockClear();
    p.textContent = 'frame 1';
    changes.frame('loop');
    await settle();
    expect(changed).not.toHaveBeenCalled();
    p.textContent = 'frame 2';
    changes.frame('other');
    expect(changed).toHaveBeenCalledOnce();
    changes.watch(false);
  });

  it('passes over the inspector’s own elements', async () => {
    const { changed, changes } = setUp();
    const ours = document.createElement('canvas-inspector-overlay');
    document.body.append(ours);
    changes.watch(true);
    ours.setAttribute('style', 'top: 4px');
    document.body.append(document.createElement('canvas-inspector-pins'));
    await settle();
    expect(changed).not.toHaveBeenCalled();
    changes.watch(false);
  });

  it('stops hearing when it stops watching', async () => {
    const { changed, changes } = setUp();
    changes.watch(true);
    changes.watch(false);
    document.body.append(document.createElement('p'));
    changes.frame('other');
    await settle();
    expect(changed).not.toHaveBeenCalled();
  });
});
