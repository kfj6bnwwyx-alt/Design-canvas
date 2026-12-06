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
    changes.frame('timer', 's1@0');
    expect(changed).not.toHaveBeenCalled();
    changes.watch(true);
    changes.frame('timer', 's1@0');
    expect(changed).toHaveBeenCalledOnce();
    changes.watch(false);
  });

  it('takes what changes every few seconds anyway as routine, without missing a change elsewhere', async () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, () => clock.now);
    changes.watch(true);
    const time = document.createElement('p');
    document.body.append(time);
    await settle();
    changed.mockClear();
    for (let tick = 1; tick <= 5; tick++) {
      clock.now = tick * 1000;
      time.textContent = `tick ${tick}`;
      await settle();
    }
    // The first two are news; from the third, steady, it's the page's routine.
    expect(changed).toHaveBeenCalledTimes(2);
    clock.now = 5500;
    document.body.append(document.createElement('div'));
    await settle();
    expect(changed).toHaveBeenCalledTimes(3);
    changes.watch(false);
  });

  it('follows each kind of change to an element apart, so two steady timers changing one element are routine', async () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, () => clock.now);
    changes.watch(true);
    const time = document.createElement('p');
    document.body.append(time);
    await settle();
    changed.mockClear();
    for (let tick = 1; tick <= 6; tick++) {
      // A clock's text, and 300 ms later a countdown in an attribute of the same element, every second.
      clock.now = tick * 1000;
      time.textContent = `tick ${tick}`;
      await settle();
      clock.now = tick * 1000 + 300;
      time.dataset.left = String(40 - tick);
      await settle();
    }
    expect(changed).toHaveBeenCalledTimes(4);
    // A new attribute on it is news.
    clock.now = 7000;
    time.setAttribute('aria-busy', 'true');
    await settle();
    expect(changed).toHaveBeenCalledTimes(5);
    changes.watch(false);
  });

  it('takes a timer that re-arms itself, or a chain started the same way every second, as routine', () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, () => clock.now);
    changes.watch(true);
    const draw = () => {};
    for (let i = 0; i < 5; i++) {
      clock.now = i * 1000;
      changes.frame('timer', 's7@1000');
      changes.frame('start', draw);
    }
    expect(changed).toHaveBeenCalledTimes(4);
    changes.frame('timer', 's7@4000');
    expect(changed).toHaveBeenCalledTimes(5);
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
