// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { arrowStep, closesStep } from './stepKeys.ts';

const press = (key: string, inside = '', over: object = {}) => {
  document.body.innerHTML = `${inside}`;
  const target = document.querySelector('#on') ?? document.body;
  return {
    key,
    target,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    ...over,
  };
};

const FIELDS = ['<input id="on">', '<textarea id="on"></textarea>', '<select id="on"></select>'];
const ONLY_ARROWS = [
  '<div role="radiogroup"><button id="on">Look</button></div>',
  '<div role="slider" id="on" tabindex="0"></div>',
  '<div role="separator" id="on" tabindex="0"></div>',
];
const WITH_OWN_ESC = [
  '<ul role="listbox" id="on" tabindex="0"></ul>',
  '<div role="menu"><button id="on">100%</button></div>',
  '<div role="dialog"><button id="on">Close</button></div>',
  '<dialog open><button id="on">Close</button></dialog>',
];
const WITH_OWN_KEYS = [...ONLY_ARROWS, ...WITH_OWN_ESC];

describe('arrowStep', () => {
  it('steps with the left and right arrows, wherever a control left the focus', () => {
    expect(arrowStep(press('ArrowRight'))).toBe(1);
    expect(arrowStep(press('ArrowLeft'))).toBe(-1);
    expect(arrowStep(press('ArrowRight', '<button id="on">Comments</button>'))).toBe(1);
    expect(arrowStep(press('ArrowDown'))).toBeNull();
    expect(arrowStep(press('a'))).toBeNull();
  });

  it('leaves the arrows to a field, and to a control that uses them', () => {
    for (const inside of [...FIELDS, ...WITH_OWN_KEYS])
      expect(arrowStep(press('ArrowRight', inside)), inside).toBeNull();
  });

  it('leaves a modified arrow alone: Alt and ← is Back', () => {
    for (const mod of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'])
      expect(arrowStep(press('ArrowLeft', '', { [mod]: true }))).toBeNull();
  });
});

describe('closesStep', () => {
  it('ends the step with Esc or P, from the bar or panel beside it', () => {
    for (const key of ['Escape', 'p', 'P']) {
      expect(closesStep(press(key)), key).toBe(true);
      expect(closesStep(press(key, '<button id="on">Don’t allow</button>')), key).toBe(true);
    }
    expect(closesStep(press('q'))).toBe(false);
  });

  it('leaves them to a field, and to a menu, a list or a dialog, which close by them or search by them', () => {
    for (const inside of [...FIELDS, ...WITH_OWN_ESC])
      for (const key of ['Escape', 'p']) expect(closesStep(press(key, inside)), `${key} ${inside}`).toBe(false);
  });

  // Choosing a tool on a published board leaves the focus on it, and Esc there has nothing else to do.
  it('ends it from a control that only uses the arrows', () => {
    for (const inside of ONLY_ARROWS)
      for (const key of ['Escape', 'p']) expect(closesStep(press(key, inside)), `${key} ${inside}`).toBe(true);
  });

  it('leaves a modified one alone, an IME’s own Esc, and a held P', () => {
    for (const mod of ['metaKey', 'ctrlKey', 'altKey']) expect(closesStep(press('p', '', { [mod]: true }))).toBe(false);
    expect(closesStep(press('P', '', { shiftKey: true }))).toBe(true);
    expect(closesStep(press('Escape', '', { isComposing: true }))).toBe(false);
    expect(closesStep(press('p', '', { repeat: true }))).toBe(false);
  });
});
