// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { ARMS_AFTER, outsideAll, screenMenuGate, TRAVEL, travel } from './screenMenus.ts';

describe('menus a screen opens', () => {
  const clock = () => {
    const time = { now: 10_000 };
    return { time, gate: screenMenuGate(() => time.now) };
  };

  it('never opens over a field the person is typing in, in the shell', () => {
    const { gate } = clock();
    const field = document.createElement('textarea');
    const note = document.createElement('div');
    note.contentEditable = 'true';
    expect(gate.mayOpen(field)).toBe(false);
    expect(gate.mayOpen(note)).toBe(false);
    expect(gate.mayOpen(document.body)).toBe(true);
  });

  it('opens at most once a second', () => {
    const { time, gate } = clock();
    expect(gate.mayOpen(null)).toBe(true);
    time.now += 999;
    expect(gate.mayOpen(null)).toBe(false);
    time.now += 1;
    expect(gate.mayOpen(null)).toBe(true);
  });

  it('is only taken up, to take keys, by a real click once it has been there a moment; never by the pointer', () => {
    const { time, gate } = clock();
    const opened = time.now;
    expect(gate.takesUp(opened, true)).toBe(false);
    time.now += ARMS_AFTER;
    expect(gate.takesUp(opened, false)).toBe(false);
    expect(gate.takesUp(opened, true)).toBe(true);
    expect((gate as unknown as Record<string, unknown>).engages).toBeUndefined();
  });

  it('lets the pointer pick a row only once it has come in from outside the menu, after a moment', () => {
    const { time, gate } = clock();
    const opened = time.now;
    time.now += ARMS_AFTER;
    // Already inside when it opened, and a tremor since: not pointed at.
    expect(gate.pointsAt(opened, true, false)).toBe(false);
    expect(gate.pointsAt(opened, false, true)).toBe(false);
    expect(gate.pointsAt(opened, true, true)).toBe(true);
    const fresh = time.now;
    expect(gate.pointsAt(fresh, true, true)).toBe(false);
  });

  describe('a click on a dangerous row', () => {
    const none = { beenOutside: false, clickedSafe: false, travelled: false };

    it('counts after the moment once the pointer came in, or after a safe click, or once it has travelled', () => {
      const { time, gate } = clock();
      const opened = time.now;
      expect(gate.takesDanger(opened, true, { ...none, beenOutside: true })).toBe(false);
      time.now += ARMS_AFTER;
      for (const why of ['beenOutside', 'clickedSafe', 'travelled'] as const)
        expect(gate.takesDanger(opened, true, { ...none, [why]: true })).toBe(true);
      expect(gate.takesDanger(opened, false, { ...none, travelled: true })).toBe(false);
    });

    it('never counts from a resting pointer, however many clicks and however spaced', () => {
      const { time, gate } = clock();
      const opened = time.now;
      for (let i = 0; i < 50; i++) {
        time.now += 80 + (i % 5) * 400;
        expect(gate.takesDanger(opened, true, none)).toBe(false);
      }
    });
  });

  describe('how far the pointer has travelled over the menu', () => {
    it('counts the distance from where it was first seen, so a tremor never adds up', () => {
      const t = travel();
      t.move(100, 100);
      for (let i = 0; i < 500; i++) t.move(100 + (i % 2) * 3, 100 + ((i + 1) % 2) * 3);
      expect(t.far()).toBe(false);
    });

    it('is far once it has gone the distance, and stays so', () => {
      const t = travel();
      t.move(100, 100);
      t.move(100, 100 + TRAVEL - 1);
      expect(t.far()).toBe(false);
      t.move(100, 100 + TRAVEL);
      expect(t.far()).toBe(true);
      t.move(100, 100);
      expect(t.far()).toBe(true);
    });
  });

  it('knows a point outside every box of the menu', () => {
    const boxes = [
      { left: 100, top: 100, right: 200, bottom: 300 },
      { left: 200, top: 150, right: 320, bottom: 250 },
    ];
    expect(outsideAll({ x: 150, y: 200 }, boxes)).toBe(false);
    expect(outsideAll({ x: 250, y: 200 }, boxes)).toBe(false);
    expect(outsideAll({ x: 99, y: 200 }, boxes)).toBe(true);
    expect(outsideAll({ x: 250, y: 100 }, boxes)).toBe(true);
  });

  it("isn't let open again sooner by anything about the last one", () => {
    const gate = screenMenuGate(() => 10_000) as unknown as Record<string, unknown>;
    expect(gate.closedByKey).toBeUndefined();
  });

  it('takes no click on its rows until it has been on screen a moment', () => {
    const { time, gate } = clock();
    const opened = time.now;
    expect(gate.armed(opened)).toBe(false);
    time.now += ARMS_AFTER - 1;
    expect(gate.armed(opened)).toBe(false);
    time.now += 1;
    expect(gate.armed(opened)).toBe(true);
  });
});
