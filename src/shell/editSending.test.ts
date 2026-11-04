import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { toPayload } from './editSending.ts';
import { recordChange } from './edits.ts';

describe('toPayload', () => {
  it('names the variant an edit came from in the payload', () => {
    const c = ctx();
    const edits = recordChange([], el('a'), 'gap', same('0px', '4px'), same('0px', '4px'), c, null, 'v1', 'v1');
    expect(toPayload(edits, (g) => (g === 'v1' ? 'Roomy' : undefined))[0].variant).toBe('Roomy');
    expect(toPayload(edits)[0].variant).toBeUndefined();
  });
});
