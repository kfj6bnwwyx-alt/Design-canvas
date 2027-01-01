import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { lostTokens } from './cornerTokens.ts';
import { ctx, el, same } from './editFixtures.ts';
import { changeKey, recordChange, type TrackedEdit } from './edits.ts';
import { EDITS_VERSION, parseSavedEdits } from './savedEditsParse.ts';

const was = 'var(--a) 0 var(--b) 0';
const from = { 'border-top-left-radius': '--a', 'border-bottom-right-radius': '--b' };
const lost = (to: string, corners = from) => lostTokens({}, { to, fromCorners: corners });

describe('the tokens a radius’s corners lose', () => {
  it('names only the corner changed, both for a whole value, and none for what still uses them', () => {
    expect(lost('12px 0 var(--b)')).toBe('--a');
    expect(lost('12px')).toBe('--a, --b');
    expect(lost(was)).toBeUndefined();
    expect(lost('var(--a) 4px var(--b)')).toBeUndefined();
  });

  it('counts a swap for another token as no loss, nor a token another corner still uses', () => {
    expect(lost('var(--c) 0 var(--b)')).toBeUndefined();
    const twice = { 'border-top-left-radius': '--a', 'border-bottom-right-radius': '--a' };
    expect(lost('2px 0 var(--a)', twice)).toBeUndefined();
    expect(lost('2px', twice)).toBe('--a');
  });

  it('is the whole value’s token where there is one, and nothing where a token is chosen', () => {
    expect(lostTokens({ fromToken: '--r' })).toBe('--r');
    expect(lostTokens({ token: '--s', fromToken: '--r' })).toBeUndefined();
  });

  it('is kept by the edit as the page had it, through a preview and a save', () => {
    const card = (corners?: ElementSnapshot['cornerTokens']): ElementSnapshot => ({
      ...el('a'),
      cornerTokens: corners,
    });
    const record = (edits: TrackedEdit[], value: string, at: ElementSnapshot) =>
      recordChange(edits, at, 'border-radius', same('4px 0px 6px', value), same('4px 0px 6px', value), ctx());
    let edits = record([], '12px 0 var(--b)', card(from));
    // Under the preview the page no longer names the first corner's token.
    edits = record(edits, '12px 0 8px', card({ 'border-bottom-right-radius': '--b' }));
    const key = changeKey('border-radius', null);
    const saved = parseSavedEdits({ version: EDITS_VERSION, edits: JSON.parse(JSON.stringify(edits)) });
    expect(saved[0]?.values[key]?.fromCorners).toEqual(from);
    expect(lostTokens(saved[0]?.edit.changes[0] ?? {}, saved[0]?.values[key])).toBe('--a, --b');
  });
});
