import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { type Needs, needsPageBecause } from './restingNeeds.ts';
import { needsLivePage } from './restingScreens.ts';

const frame = (id: string, over: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Laptop',
  x: 0,
  y: 0,
  ...over,
});

describe('a token edit and the screens at rest', () => {
  const token = { group: '', edit: { token: { name: '--brand' } } } as unknown as Needs['edits'][number];

  it('keeps every screen live, whatever its page or version, since a snapshot is taken without it', () => {
    const frames = [frame('a'), frame('b', { path: '/other' }), frame('v', { variant: { name: 'V', of: 'a' } })];
    const needs: Needs = { frames, edits: [token], working: {}, layered: {}, commentOn: null };
    for (const f of frames) expect(needsPageBecause(f, needs), f.id).not.toBeNull();
  });

  it('wakes a resting screen to read its tokens, but not to be shown one: it is shown on its next load', () => {
    expect(needsLivePage({ type: 'read-tokens', requestId: 't1' })).toBe(true);
    expect(needsLivePage({ type: 'set-token', name: '--brand', value: null })).toBe(false);
  });
});
