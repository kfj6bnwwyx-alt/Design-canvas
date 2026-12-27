import { describe, expect, test } from 'vitest';
import { EFFORT_ROWS, MODEL_ROWS, menuKey, nameOf, pickerLabel, pickerName } from './runMenu.ts';

const claude = { id: 'claude', name: 'Claude' };
const at = (model = 'default', effort = 'default') => ({ model, effort });

describe('what the button says', () => {
  test('the model and the effort, the effort left out at Default', () => {
    expect(pickerLabel(claude, at('opus', 'high'))).toBe('Opus · High');
    expect(pickerLabel(claude, at('opus'))).toBe('Opus');
    expect(pickerLabel(claude, at())).toBe('Default model');
    expect(pickerLabel(claude, at('default', 'high'))).toBe('Default model · High');
    expect(pickerLabel(claude, at('haiku', 'xhigh'))).toBe('Haiku · Extra high');
  });

  test("another agent's name, whatever is chosen for Claude", () => {
    expect(pickerLabel({ id: 'codex', name: 'Codex' }, at('opus', 'high'))).toBe('Codex');
  });

  test('its accessible name says which of the two it is', () => {
    expect(pickerName(claude, at('opus', 'high'))).toBe('Model and effort: Opus · High');
    expect(pickerName({ id: 'codex', name: 'Codex' }, at())).toBe('Agent: Codex');
  });
});

describe('the rows', () => {
  test('Default comes first, then everything the canvas offers', () => {
    expect(MODEL_ROWS.map((r) => r.name)).toEqual(['Default', 'Fable', 'Opus', 'Sonnet', 'Haiku']);
    expect(EFFORT_ROWS.map((r) => r.name)).toEqual(['Default', 'Low', 'Medium', 'High', 'Extra high', 'Max']);
    expect(nameOf(EFFORT_ROWS, 'xhigh')).toBe('Extra high');
    expect(nameOf(MODEL_ROWS, 'default')).toBe('Default');
  });
});

describe('the keys', () => {
  const where = (zone: 'rail' | 'rows' | 'efforts', index = 0, across = true) => ({ zone, index, count: 5, across });

  test('up and down go round, Home and End to the ends', () => {
    expect(menuKey('ArrowDown', where('rows', 4))).toEqual({ to: 0 });
    expect(menuKey('ArrowUp', where('rows', 0))).toEqual({ to: 4 });
    expect(menuKey('End', where('efforts', 1))).toEqual({ to: 4 });
    expect(menuKey('Home', where('rail', 2))).toEqual({ to: 0 });
  });

  test("right opens a row's efforts and left goes back, only from those places", () => {
    expect(menuKey('ArrowRight', where('rows'))).toBe('efforts');
    expect(menuKey('ArrowRight', where('rail'))).toBeNull();
    expect(menuKey('ArrowRight', where('efforts'))).toBeNull();
    expect(menuKey('ArrowLeft', where('efforts'))).toBe('back');
    expect(menuKey('ArrowLeft', where('rows'))).toBeNull();
  });

  test('Tab moves between the rail and the rows, and leaves a menu with no rail', () => {
    expect(menuKey('Tab', where('rail'))).toBe('across');
    expect(menuKey('Tab', where('rows'))).toBe('across');
  });

  test('with nowhere across to go, Tab leaves', () => {
    // No rail or one that a run has disabled, from the rows; another agent with no rows, from the rail.
    for (const zone of ['rail', 'rows', 'efforts'] as const) {
      expect(menuKey('Tab', where(zone, 0, false))).toBe('leave');
    }
  });

  test('anything else is left to the button that has the focus', () => {
    expect(menuKey('Enter', where('rows'))).toBeNull();
    expect(menuKey('d', where('rows'))).toBeNull();
  });
});
