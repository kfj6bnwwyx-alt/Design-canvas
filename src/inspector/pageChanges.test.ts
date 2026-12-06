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
    const changes = new PageChanges(changed, undefined, () => clock.now);
    changes.watch(true);
    const time = document.createElement('p');
    document.body.append(time);
    await settle();
    changed.mockClear();
    for (let tick = 1; tick <= 8; tick++) {
      clock.now = tick * 1000;
      time.textContent = `tick ${tick}`;
      await settle();
    }
    // News until it has kept going four seconds; from then on it's the page's routine.
    expect(changed).toHaveBeenCalledTimes(4);
    clock.now = 8500;
    document.body.append(document.createElement('div'));
    await settle();
    expect(changed).toHaveBeenCalledTimes(5);
    changes.watch(false);
  });

  it('takes a list that grows as news every time, however steady its beat', async () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, undefined, () => clock.now);
    changes.watch(true);
    const list = document.createElement('ul');
    document.body.append(list);
    await settle();
    changed.mockClear();
    // Messages fetched at gaps alike enough to be a beat: 2.2 s, 2.3 s, then every 2.25 s.
    const at = [2200, 4500, 6750, 9000, 11_250, 13_500];
    for (const t of at) {
      clock.now = t;
      list.append(document.createElement('li'));
      await settle();
    }
    expect(changed).toHaveBeenCalledTimes(at.length);
    changes.watch(false);
  });

  it('takes a node put in and taken out again at a steady beat as routine, not as a list growing', async () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, undefined, () => clock.now);
    changes.watch(true);
    const holder = document.createElement('div');
    document.body.append(holder);
    await settle();
    changed.mockClear();
    // A spinner shown and hidden every second, each in a batch of its own.
    const spinner = document.createElement('span');
    for (let step = 1; step <= 12; step++) {
      clock.now = step * 1000;
      if (step % 2) holder.append(spinner);
      else spinner.remove();
      await settle();
    }
    // News until it has kept its beat four seconds, then routine.
    expect(changed).toHaveBeenCalledTimes(4);
    changes.watch(false);
  });

  it('says when what changed is a list growing', async () => {
    const changed = vi.fn();
    const changes = new PageChanges(changed);
    changes.watch(true);
    const list = document.createElement('ul');
    document.body.append(list);
    await settle();
    list.append(document.createElement('li'));
    await settle();
    expect(changed).toHaveBeenLastCalledWith(true);
    list.setAttribute('data-x', '1');
    await settle();
    expect(changed).toHaveBeenLastCalledWith(false);
    changes.watch(false);
  });

  it('still takes a list re-rendered with the same rows at a steady beat as routine', async () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, undefined, () => clock.now);
    changes.watch(true);
    const list = document.createElement('ul');
    list.innerHTML = '<li>a</li><li>b</li><li>c</li>';
    document.body.append(list);
    await settle();
    changed.mockClear();
    // A poll that writes its rows afresh every 2.5 s, as `innerHTML` or a framework without keys does.
    for (let round = 1; round <= 8; round++) {
      clock.now = round * 2500;
      list.innerHTML = `<li>a ${round}</li><li>b</li><li>c</li>`;
      await settle();
    }
    // News for its first rounds, routine from the third.
    expect(changed).toHaveBeenCalledTimes(2);
    changes.watch(false);
  });

  it('takes a list kept to a length, a row added and the oldest dropped at a steady beat, as a rewrite', async () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, undefined, () => clock.now);
    changes.watch(true);
    const list = document.createElement('ul');
    list.innerHTML = '<li>a</li><li>b</li><li>c</li>';
    document.body.append(list);
    await settle();
    changed.mockClear();
    for (let round = 1; round <= 6; round++) {
      clock.now = round * 2500;
      list.append(document.createElement('li'));
      list.firstElementChild?.remove();
      await settle();
    }
    expect(changed).toHaveBeenCalledTimes(2);
    changes.watch(false);
  });

  it('follows each kind of change to an element apart, so two steady timers changing one element are routine', async () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, undefined, () => clock.now);
    changes.watch(true);
    const time = document.createElement('p');
    document.body.append(time);
    await settle();
    changed.mockClear();
    for (let tick = 1; tick <= 8; tick++) {
      // A clock's text, and 300 ms later a countdown in an attribute of the same element, every second.
      clock.now = tick * 1000;
      time.textContent = `tick ${tick}`;
      await settle();
      clock.now = tick * 1000 + 300;
      time.dataset.left = String(40 - tick);
      await settle();
    }
    expect(changed).toHaveBeenCalledTimes(8);
    // A new attribute on it is news.
    clock.now = 9000;
    time.setAttribute('aria-busy', 'true');
    await settle();
    expect(changed).toHaveBeenCalledTimes(9);
    changes.watch(false);
  });

  it('takes a timer that re-arms itself, or a chain started the same way every second, as routine', () => {
    const changed = vi.fn();
    const clock = { now: 0 };
    const changes = new PageChanges(changed, undefined, () => clock.now);
    changes.watch(true);
    const draw = () => {};
    for (let i = 0; i < 7; i++) {
      clock.now = i * 1000;
      changes.frame('timer', 's7@1000');
      changes.frame('start', draw);
    }
    // Each is news for its first four seconds.
    expect(changed).toHaveBeenCalledTimes(8);
    changes.frame('timer', 's7@4000');
    expect(changed).toHaveBeenCalledTimes(9);
    changes.watch(false);
  });

  it('says when the page’s own frames change it, so a window knows its animation is still moving', async () => {
    const changed = vi.fn();
    const moved = vi.fn();
    const changes = new PageChanges(changed, moved);
    changes.watch(true);
    const p = document.createElement('p');
    document.body.append(p);
    await settle();
    changes.frame('loop');
    expect(moved).not.toHaveBeenCalled();
    p.style.opacity = '0.5';
    changes.frame('loop');
    expect(moved).toHaveBeenCalledOnce();
    p.style.opacity = '0.6';
    changes.frame('other');
    expect(moved).toHaveBeenCalledTimes(2);
    changes.watch(false);
  });

  it('hears a change inside an open shadow root, one there when it began watching or one added since', async () => {
    const { changed, changes } = setUp();
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    document.body.append(host);
    changes.watch(true);
    root.append(document.createElement('p'));
    await settle();
    expect(changed).toHaveBeenCalledOnce();
    const later = document.createElement('div');
    const laterRoot = later.attachShadow({ mode: 'open' });
    document.body.append(later);
    await settle();
    expect(changed).toHaveBeenCalledTimes(2);
    laterRoot.append(document.createElement('p'));
    await settle();
    expect(changed).toHaveBeenCalledTimes(3);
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
