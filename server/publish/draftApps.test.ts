import { describe, expect, it, vi } from 'vitest';
import type { AppFetch } from './appFetch.ts';
import { copyAppForDrafts } from './draftApps.ts';
import type { Plan } from './sources.ts';

const TARGET = 'http://localhost:5173';
const app: AppFetch = async (url) =>
  new URL(url).pathname === '/logo.png'
    ? { type: 'image/png', bytes: Buffer.from('PNG') }
    : { why: 'the app answered 404' };

const draft = (slug: string, html: string): Plan => ({ kind: 'draft', slug, html });

describe('copyAppForDrafts', () => {
  it('points every screen of a draft at the copies, and copies a file once', async () => {
    const asked = vi.fn(app);
    const plans = new Map<string, Plan>([
      ['a', draft('home', '<img src="/logo.png">')],
      ['b', draft('home', '<img src="/logo.png">')],
      ['c', draft('other', '<img src="/logo.png"><img src="/gone.png">')],
      ['d', { kind: 'live', url: 'https://example.com/' }],
    ]);
    const { plans: out, copy } = await copyAppForDrafts(plans, TARGET, asked);
    expect(copy?.files.size).toBe(1);
    expect(copy?.paths).toEqual(['/logo.png']);
    for (const screen of ['a', 'b', 'c']) {
      const plan = out.get(screen);
      expect(plan?.kind === 'draft' && plan.html).toMatch(/src="\.\.\/app\/[0-9a-f]{16}\.png"/);
    }
    // The one that isn't there stays as it was, with a reason.
    const other = out.get('c');
    expect(other?.kind === 'draft' && other.html).toContain('/gone.png');
    expect(copy?.notices.join(' ')).toContain('/gone.png wasn’t copied');
    expect(out.get('d')).toEqual({ kind: 'live', url: 'https://example.com/' });
    expect(asked.mock.calls.map(([url]) => new URL(url).pathname).sort()).toEqual(['/gone.png', '/logo.png']);
  });

  it('has nothing to do for a board with no draft', async () => {
    const asked = vi.fn(app);
    const plans = new Map<string, Plan>([['d', { kind: 'live', url: 'https://example.com/' }]]);
    const result = await copyAppForDrafts(plans, TARGET, asked);
    expect(result).toEqual({ plans, copy: null });
    expect(asked).not.toHaveBeenCalled();
  });
});
