import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Action } from '../shared/input.ts';
import { frameGate, userJustActed, watchOwnInput } from './frameShortcuts.ts';

const SAVING: Action[] = [
  'add-frame',
  'add-draft',
  'add-note',
  'add-heading',
  'add-doc',
  'undo',
  'redo',
  'delete',
  'tidy-up',
  'copy-name',
  'duplicate',
  // It only opens a menu, but one that takes focus and puts actions under the pointer: a page can't open it at will.
  'context-menu',
];
const VIEW: Action[] = [
  'tool-inspect',
  'tool-hand',
  'tool-interact',
  'tool-comment',
  'tool-connect',
  'tool-draw',
  'zoom-in',
  'zoom-out',
  'zoom-100',
  'zoom-fit',
  'zoom-selection',
  'deselect',
  'select-parent',
  'select-child',
  'toggle-ui',
  'toggle-outline',
  'step-through',
  'help',
];

/** A gate on a clock this test moves, with someone at the keys or not. */
function gate(acted = true) {
  const time = { now: 100_000, acted };
  return {
    time,
    gate: frameGate(
      () => time.acted,
      () => time.now,
    ),
  };
}

describe('frameGate', () => {
  it.each(SAVING)('%s needs someone at the keys', (action) => {
    expect(gate(false).gate.mayRun(action)).toBe(false);
    expect(gate(true).gate.mayRun(action)).toBe(true);
  });

  it.each(VIEW)('%s only changes the view, so it runs either way', (action) => {
    expect(gate(false).gate.mayRun(action)).toBe(true);
    expect(gate(true).gate.mayRun(action)).toBe(true);
  });

  it("refuses a shortcut it doesn't know yet", () => {
    expect(gate(false).gate.mayRun('format-disk' as Action)).toBe(false);
  });

  it("doesn't take the shell's own click for a key in a screen, until that activity has passed", () => {
    const { time, gate: g } = gate();
    g.ownInput();
    expect(g.mayRun('delete')).toBe(false);
    time.now += 4999;
    expect(g.mayRun('delete')).toBe(false);
    time.now += 1;
    expect(g.mayRun('delete')).toBe(true);
  });

  it('spaces out what saves, so a page sending all the time gets little through', () => {
    const { time, gate: g } = gate();
    expect(g.mayRun('add-draft')).toBe(true);
    expect(g.mayRun('add-draft')).toBe(false);
    time.now += 499;
    expect(g.mayRun('delete')).toBe(false);
    time.now += 1;
    expect(g.mayRun('add-draft')).toBe(true);
  });

  it("doesn't slow what only changes the view", () => {
    const { gate: g } = gate();
    g.mayRun('add-draft');
    expect(g.mayRun('zoom-in')).toBe(true);
  });
});

describe('watchOwnInput', () => {
  /** A window to listen on. A real event's `isTrusted` can't be set, which is rather the point of it. */
  function fakeWindow() {
    const listening = new Map<string, EventListener>();
    const target = {
      addEventListener: (type: string, f: EventListener) => listening.set(type, f),
      removeEventListener: (type: string) => listening.delete(type),
    } as unknown as Window;
    const press = (type: string, isTrusted: boolean) => listening.get(type)?.({ isTrusted } as Event);
    return { target, press };
  }

  it.each(['pointerdown', 'keydown'])('hears a real %s, until told to stop', (type) => {
    const { target, press } = fakeWindow();
    const ownInput = vi.fn();
    const stop = watchOwnInput({ ownInput, mayRun: () => true }, target);
    press(type, true);
    expect(ownInput).toHaveBeenCalledTimes(1);
    stop();
    press(type, true);
    expect(ownInput).toHaveBeenCalledTimes(1);
  });

  it("isn't fooled by an event from a script", () => {
    const { target, press } = fakeWindow();
    const ownInput = vi.fn();
    watchOwnInput({ ownInput, mayRun: () => true }, target);
    press('keydown', false);
    expect(ownInput).not.toHaveBeenCalled();
  });
});

describe('userJustActed', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('follows the browser', () => {
    vi.stubGlobal('navigator', { userActivation: { isActive: true } });
    expect(userJustActed()).toBe(true);
    vi.stubGlobal('navigator', { userActivation: { isActive: false } });
    expect(userJustActed()).toBe(false);
  });

  it("counts as no one in a browser that can't say", () => {
    vi.stubGlobal('navigator', {});
    expect(userJustActed()).toBe(false);
  });
});
