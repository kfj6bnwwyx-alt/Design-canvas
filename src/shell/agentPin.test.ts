import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { AGENT_PIN, agentBox, agentRefsFor, withMissingAsWhole } from './agentPin.ts';

const frame = { id: 'a', path: '/a', device: 'Laptop', x: 1000, y: 200 } as FrameModel;
const found = (x: number, y: number, width = 100, height = 40) => ({ rect: { x, y, width, height }, moved: false });

describe('agentRefsFor', () => {
  it('follows the element of a screen that has one, and nothing for the whole screen or another screen', () => {
    expect(agentRefsFor({ a: '.card' }, frame)).toEqual([{ id: AGENT_PIN, selector: '.card', text: '', html: '' }]);
    expect(agentRefsFor({ a: null }, frame)).toEqual([]);
    expect(agentRefsFor({ b: '.card' }, frame)).toEqual([]);
  });
});

describe('withMissingAsWhole', () => {
  it('turns an element its screen could not find into the whole screen', () => {
    const rects = { a: { [AGENT_PIN]: null }, b: { [AGENT_PIN]: found(0, 0) } };
    expect(withMissingAsWhole({ a: '.x', b: '.y', c: null }, rects)).toEqual({ a: null, b: '.y', c: null });
  });

  it('keeps the element until its screen has looked, or when it only lost other pins', () => {
    expect(withMissingAsWhole({ a: '.x' }, {})).toEqual({ a: '.x' });
    expect(withMissingAsWhole({ a: '.x' }, { a: { t_1: null } })).toEqual({ a: '.x' });
  });
});

describe('agentBox', () => {
  const size = { width: 800, height: 600 };

  it('puts the element where its screen is on the board, cut to what the screen shows', () => {
    expect(agentBox(frame, size, { a: { [AGENT_PIN]: found(10, 20) } })).toMatchObject({ x: 1010, y: 220, width: 100 });
    expect(agentBox(frame, size, { a: { [AGENT_PIN]: found(-50, 20) } })).toMatchObject({ x: 1000, width: 50 });
  });

  it('is nothing when the element is lost, out of view, or not reported', () => {
    expect(agentBox(frame, size, { a: { [AGENT_PIN]: null } })).toBeNull();
    expect(agentBox(frame, size, { a: { [AGENT_PIN]: found(10, 900) } })).toBeNull();
    expect(agentBox(frame, size, {})).toBeNull();
  });
});
