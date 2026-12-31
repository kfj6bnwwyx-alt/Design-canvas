// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { snapshot } from './snapshot.ts';
import { usedTokens } from './usedTokens.ts';

vi.mock('./usedTokens.ts', () => ({
  MAX_RULES: 20_000,
  usedTokens: vi.fn(() => ({ color: '--a' })),
  fontTokenOf: vi.fn(() => undefined),
  cornerTokensOf: vi.fn(() => ({})),
}));

beforeEach(() => {
  document.body.innerHTML = '<p class="x">hi</p>';
  vi.mocked(usedTokens).mockClear();
});

describe('which snapshots name tokens', () => {
  it('only one asked to does: a walk of the page’s rules nobody shows is not paid for by a describe or a pin', () => {
    const el = document.querySelector('p') as Element;
    expect(snapshot(el, 'e1', []).tokens).toBeUndefined();
    expect(usedTokens).not.toHaveBeenCalled();
    expect(snapshot(el, 'e1', [], true).tokens).toEqual({ color: '--a' });
  });
});
