// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { arrowStep, boardKeyGoesTo } from './stepKeys.ts';

const press = (key: string, inside = '', over: object = {}) => {
  document.body.innerHTML = `${inside}`;
  const target = document.querySelector('#on') ?? document.body;
  return { key, target, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...over };
};

describe('arrowStep', () => {
  it('steps with the left and right arrows, wherever a control left the focus', () => {
    expect(arrowStep(press('ArrowRight'))).toBe(1);
    expect(arrowStep(press('ArrowLeft'))).toBe(-1);
    expect(arrowStep(press('ArrowRight', '<button id="on">Comments</button>'))).toBe(1);
    expect(arrowStep(press('ArrowDown'))).toBeNull();
    expect(arrowStep(press('a'))).toBeNull();
  });

  it('leaves the arrows to a field, and to a control that uses them', () => {
    for (const inside of [
      '<input id="on">',
      '<textarea id="on"></textarea>',
      '<select id="on"></select>',
      '<div role="radiogroup"><button id="on">Look</button></div>',
      '<ul role="listbox" id="on" tabindex="0"></ul>',
      '<dialog open><button id="on">Close</button></dialog>',
    ])
      expect(arrowStep(press('ArrowRight', inside)), inside).toBeNull();
  });

  it('leaves a modified arrow alone: Alt and ← is Back', () => {
    for (const mod of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey'])
      expect(arrowStep(press('ArrowLeft', '', { [mod]: true }))).toBeNull();
  });
});

describe('boardKeyGoesTo', () => {
  it('is the board’s as usual when nothing is being stepped through', () => {
    expect(boardKeyGoesTo('zoom-in', false, false)).toBe('board');
    expect(boardKeyGoesTo('leave', false, true)).toBe('board');
  });

  it('ends the step with Esc or P, and does nothing else while stepping', () => {
    expect(boardKeyGoesTo('leave', true, false)).toBe('close-step');
    expect(boardKeyGoesTo('step-through', true, false)).toBe('close-step');
    expect(boardKeyGoesTo('zoom-in', true, false)).toBeNull();
  });

  it('leaves an open document’s keys to the document, so Esc closes it and not the step', () => {
    expect(boardKeyGoesTo('leave', true, true)).toBe('board');
  });
});
