import { describe, expect, it } from 'vitest';
import { SaveChain } from './saveChain.ts';

describe('SaveChain', () => {
  it('leads through saves made one upon the other, from no board too', () => {
    const chain = new SaveChain();
    chain.saved(null, 10);
    chain.saved(10, 20);
    chain.saved(20, 30);
    expect(chain.leads(10, 30)).toBe(true);
    expect(chain.leads(null, 30)).toBe(true);
    expect(chain.leads(30, 30)).toBe(true);
  });

  it('does not lead past a board that came from outside, or one it never heard of', () => {
    const chain = new SaveChain();
    chain.saved(10, 20);
    // 30 was a pull; a tab saved on it.
    chain.saved(30, 40);
    expect(chain.leads(20, 40)).toBe(false);
    expect(chain.leads(30, 40)).toBe(true);
    expect(chain.leads(20, 30)).toBe(false);
    expect(chain.leads(null, 40)).toBe(false);
  });

  it('forgets the oldest past a thousand', () => {
    const chain = new SaveChain();
    for (let i = 1; i <= 1100; i++) chain.saved(i, i + 1);
    expect(chain.leads(1, 1101)).toBe(false);
    expect(chain.leads(500, 1101)).toBe(true);
  });
});
