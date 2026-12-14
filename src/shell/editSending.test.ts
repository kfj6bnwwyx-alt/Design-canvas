import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { isVerified, toPayload } from './editSending.ts';
import { recordChange } from './edits.ts';

describe('isVerified', () => {
  const made = () => recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), ctx());

  it('is true only for an edit Claude applied exactly as it stands and the canvas checked', () => {
    const [t] = made();
    expect(isVerified(t, {})).toBe(false);
    for (const status of ['pending', 'applied', 'failed'] as const) {
      expect(isVerified(t, { [t.edit.id]: { ...t.edit, status } })).toBe(false);
    }
    expect(isVerified(t, { [t.edit.id]: { ...t.edit, status: 'verified' } })).toBe(true);
  });

  it('is false once the edit changed since, and true again when undo brings the verified one back', () => {
    const [verified] = made();
    const sent = { [verified.edit.id]: { ...verified.edit, status: 'verified' as const } };
    const [again] = recordChange(
      [verified],
      el('a'),
      'gap',
      same('4px', '8px'),
      same('4px', '8px'),
      ctx(() => true),
    );
    expect(isVerified(again, sent)).toBe(false);
    expect(isVerified(verified, sent)).toBe(true);
  });
});

describe('toPayload', () => {
  it('names the variant an edit came from in the payload', () => {
    const c = ctx();
    const edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'v1', 'v1');
    expect(toPayload(edits, (g) => (g === 'v1' ? 'Roomy' : undefined))[0].variant).toBe('Roomy');
    expect(toPayload(edits)[0].variant).toBeUndefined();
  });
});
