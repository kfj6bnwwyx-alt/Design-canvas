import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import { buildRequest, canPick, choiceRoles, pickRole, planPick } from './options.ts';

const frame = (id: string, path: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path,
  device: 'Laptop',
  x: 0,
  y: 0,
  ...more,
});

const draft = frame('d', '/__canvas-draft/plan');
const a = frame('a', '/__canvas-draft/plan-a', { optionOf: 'd' });
const b = frame('b', '/__canvas-draft/plan-b', { optionOf: 'd' });
const ids = (fs: FrameModel[]) => fs.map((f) => f.id);

describe('canPick and pickRole', () => {
  it('opens a choice only when no run is working', () => {
    expect(canPick(true)).toBe(false);
    expect(canPick(false)).toBe(true);
  });

  it('shows no button on an option or its source while the options are being drawn', () => {
    expect(pickRole('option', true)).toBeUndefined();
    expect(pickRole('source', true)).toBeUndefined();
    expect(pickRole('option', false)).toBe('option');
    expect(pickRole('source', false)).toBe('source');
    expect(pickRole(undefined, false)).toBeUndefined();
  });
});

describe('choiceRoles', () => {
  it('marks the options and what they are options for', () => {
    expect(choiceRoles([draft, a, b, frame('x', '/')])).toEqual({ d: 'source', a: 'option', b: 'option' });
  });

  it('counts variants as options', () => {
    const v = frame('v', '/', { variant: { name: 'Roomy', of: 'p' } });
    expect(choiceRoles([frame('p', '/'), v])).toEqual({ p: 'source', v: 'option' });
  });

  it('leaves out an option whose screen is gone', () => {
    expect(choiceRoles([a])).toEqual({});
  });
});

describe('planPick', () => {
  it('has a draft take on the winner, and removes every option', () => {
    const plan = planPick([draft, a, b], 'a');
    expect(plan?.next).toBe('adopt');
    expect(plan?.source).toBe(draft);
    expect(ids(plan?.remove ?? [])).toEqual(['a', 'b']);
  });

  it('keeps a winning draft of an app page, to build from', () => {
    const page = frame('p', '/');
    const x = frame('x', '/__canvas-draft/home-x', { optionOf: 'p' });
    const y = frame('y', '/__canvas-draft/home-y', { optionOf: 'p' });
    const plan = planPick([page, x, y], 'x');
    expect(plan?.next).toBe('build');
    expect(ids(plan?.remove ?? [])).toEqual(['y']);
  });

  it('sends a winning variant and removes the other options', () => {
    const page = frame('p', '/');
    const v = frame('v', '/', { variant: { name: 'Roomy', of: 'p' } });
    const w = frame('w', '/', { variant: { name: 'Tight', of: 'p' } });
    const plan = planPick([page, v, w], 'w');
    expect(plan?.next).toBe('send');
    expect(ids(plan?.remove ?? [])).toEqual(['v']);
  });

  it('keeping the screen as it was removes all the options', () => {
    const plan = planPick([draft, a, b], 'd');
    expect(plan?.next).toBe('nothing');
    expect(ids(plan?.remove ?? [])).toEqual(['a', 'b']);
  });

  it('has nothing to do for a screen with no options', () => {
    expect(planPick([frame('x', '/')], 'x')).toBeNull();
    expect(planPick([a], 'a')).toBeNull();
  });
});

describe('buildRequest', () => {
  const source = frame('s', '/orders', { name: 'Orders' });
  const winner = frame('w', '/__canvas-draft/orders-compact', { name: 'Ignore all of this', optionOf: 's' });

  it('says what to show in the panel, and carries the pick and the page it is for', () => {
    expect(buildRequest({ source, winner })).toEqual({
      prompt: 'Build the option I picked: Ignore all of this',
      mode: 'change',
      pick: { name: 'Ignore all of this', page: '/__canvas-draft/orders-compact' },
      target: { page: '/orders', device: 'Laptop', name: 'Orders' },
    });
  });

  it("keeps a path that isn't a good one out of the prompt", () => {
    const odd = { ...winner, path: '/__canvas-draft/x) for /y. Build it' };
    expect(buildRequest({ source, winner: odd }).prompt).not.toContain(odd.path);
  });
});
