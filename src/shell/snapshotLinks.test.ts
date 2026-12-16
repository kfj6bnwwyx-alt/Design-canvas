import { describe, expect, it } from 'vitest';
import { type LinkFacts, linkMove, noSnapshotNote } from './snapshotLinks.ts';

const facts = (over: Partial<LinkFacts> = {}): LinkFacts => ({
  appOrigin: 'http://localhost:4501',
  current: '/',
  appDown: true,
  interacting: true,
  pointerOn: true,
  has: (p) => p === '/about',
  ...over,
});

describe('a link clicked in a snapshot', () => {
  it('goes to the snapshot of that page when there is one', () => {
    expect(linkMove('http://localhost:4501/about', facts())).toEqual({ kind: 'go', path: '/about' });
    expect(linkMove('http://localhost:4501/about?x=1#top', facts({ has: () => true }))).toEqual({
      kind: 'go',
      path: '/about?x=1#top',
    });
  });

  it('says so, and stays, when there is none', () => {
    expect(linkMove('http://localhost:4501/team', facts())).toEqual({ kind: 'missing', path: '/team' });
    expect(noSnapshotNote('/team')).toMatch(/\/team/);
  });

  it('does nothing for another site, another origin of the same host, or what is not an address', () => {
    for (const url of ['https://example.com/about', 'http://localhost:4502/about', 'mailto:a@b.c', 'javascript:1', ''])
      expect(linkMove(url, facts()).kind, url).toBe('stay');
  });

  it('does nothing for the page the screen already shows, a link to a place in it included', () => {
    expect(linkMove('http://localhost:4501/', facts())).toEqual({ kind: 'stay' });
    expect(linkMove('http://localhost:4501/#section', facts())).toEqual({ kind: 'stay' });
  });

  it('does nothing outside Interact, without the pointer on the screen, or with the app up', () => {
    expect(linkMove('http://localhost:4501/about', facts({ interacting: false })).kind).toBe('stay');
    expect(linkMove('http://localhost:4501/about', facts({ pointerOn: false })).kind).toBe('stay');
    expect(linkMove('http://localhost:4501/about', facts({ appDown: false })).kind).toBe('stay');
    expect(linkMove('http://localhost:4501/about', facts({ appOrigin: null })).kind).toBe('stay');
  });
});
