import { describe, expect, it } from 'vitest';
import { familyMembers, familyOf, stepToken } from './tokenStepping.ts';

const c = (name: string, value: string) => ({ name, value });
const all = [
  c('--space-3', '12px'),
  c('--space-2', '8px'),
  c('--space-4', '1rem'),
  c('--radius', '4px'),
  c('--gap-x', 'auto'),
];

describe('familyOf', () => {
  it('is the name up to its last part', () => {
    expect(familyOf('--space-2')).toBe('--space');
    expect(familyOf('--ui-space-2')).toBe('--ui-space');
    expect(familyOf('--radius')).toBeNull();
  });
});

describe('familyMembers', () => {
  it('lists the family by size', () => {
    expect(familyMembers(all, '--space-3').map((m) => m.name)).toEqual(['--space-2', '--space-3', '--space-4']);
  });
  it('is empty for a family of one, or one whose sizes cannot be read', () => {
    expect(familyMembers(all, '--gap-x')).toEqual([]);
    expect(familyMembers(all, '--radius')).toEqual([]);
  });
});

describe('stepToken', () => {
  it('goes to the next larger or smaller', () => {
    expect(stepToken(all, '--space-3', 1)).toMatchObject({ steps: true, to: { name: '--space-4' } });
    expect(stepToken(all, '--space-3', -1)).toMatchObject({ steps: true, to: { name: '--space-2' } });
  });
  it('stops at the end of the family', () => {
    expect(stepToken(all, '--space-4', 1)).toEqual({ steps: true, to: null });
    expect(stepToken(all, '--space-2', -1)).toEqual({ steps: true, to: null });
  });
  it('does not step a token with no family', () => {
    expect(stepToken(all, '--radius', 1)).toEqual({ steps: false });
    expect(stepToken(all, '--unknown-1', 1)).toEqual({ steps: false });
  });
});

describe('a member the element’s page doesn’t declare', () => {
  const far = { ...c('--space-3', '12px'), elsewhere: true as const };
  const list = [c('--space-2', '8px'), far, c('--space-4', '16px')];

  it('is passed over by the arrows', () => {
    expect(stepToken(list, '--space-2', 1)).toEqual({ steps: true, to: list[2] });
  });

  it('can still be stepped away from', () => {
    expect(stepToken(list, '--space-3', -1)).toEqual({ steps: true, to: list[0] });
  });
});
