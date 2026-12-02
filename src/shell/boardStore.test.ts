import { describe, expect, it } from 'vitest';
import { parseDocSlugs, parseKept } from './boardStore.ts';

describe('the names the server kept for document cards', () => {
  it('reads them from a save’s answer as untrusted', () => {
    expect(parseDocSlugs({ savedAt: 1, docSlugs: { d1: 'brief-v2', d2: '../x', d3: 4 } })).toEqual({ d1: 'brief-v2' });
    expect(parseDocSlugs({ savedAt: 1 })).toBeNull();
    expect(parseDocSlugs(null)).toBeNull();
  });
});

describe('what the server kept hidden from a tab that missed a save', () => {
  it('reads it from a save’s answer as untrusted', () => {
    const kept = { hidden: ['d1', 4], docs: [{ id: 'd2' }], notes: 'no' };
    expect(parseKept({ savedAt: 1, kept })).toEqual({ hidden: ['d1'], docs: [{ id: 'd2' }], notes: [] });
    expect(parseKept({ savedAt: 1 })).toBeNull();
  });
});
