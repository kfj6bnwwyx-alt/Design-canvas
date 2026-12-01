import { describe, expect, it } from 'vitest';
import { boardOrigins, isBoardOrigin } from '../inspector/boardOrigin.ts';
import type { ScreenSource } from '../shared/published.ts';
import { messageOrigin, onBoardOrigin, postTarget, sandboxOf } from './screenOrigin.ts';

const BOARD = 'https://you.github.io';
const draft: ScreenSource = { kind: 'draft', file: 'drafts/home.html' };
const elsewhere: ScreenSource = { kind: 'live', url: 'https://shop.example/orders' };
const ownSite: ScreenSource = { kind: 'live', url: 'https://you.github.io/app/orders' };
const picture: ScreenSource = { kind: 'image', file: 'shots/a.png', capturedAt: '', width: 1, height: 1 };

describe('sandboxOf', () => {
  it('lets a live page of another site run as itself', () => {
    expect(sandboxOf(elsewhere, BOARD)).toBe('allow-scripts allow-same-origin allow-forms allow-popups');
  });

  it('keeps a live page on the board’s own origin from running as itself, which would let it script the board', () => {
    const sandbox = sandboxOf(ownSite, BOARD);
    expect(sandbox).not.toContain('allow-same-origin');
    expect(sandbox).toContain('allow-scripts');
  });

  it('gives a draft scripts only, and a screen with no frame nothing', () => {
    expect(sandboxOf(draft, BOARD)).toBe('allow-scripts');
    expect(sandboxOf(picture, BOARD)).toBeNull();
    expect(sandboxOf(undefined, BOARD)).toBeNull();
  });
});

describe('onBoardOrigin', () => {
  it('compares origins, not paths or ports alone', () => {
    expect(onBoardOrigin('https://you.github.io/app/', BOARD)).toBe(true);
    expect(onBoardOrigin('https://you.github.io:8443/app/', BOARD)).toBe(false);
    expect(onBoardOrigin('http://you.github.io/app/', BOARD)).toBe(false);
    expect(onBoardOrigin('not a url', BOARD)).toBe(false);
  });
});

describe('messageOrigin', () => {
  it('hears a live page of another site only from its published origin', () => {
    expect(messageOrigin(elsewhere, BOARD)).toBe('https://shop.example');
  });

  it('hears a sandboxed page from its opaque origin', () => {
    expect(messageOrigin(draft, BOARD)).toBe('null');
    expect(messageOrigin(ownSite, BOARD)).toBe('null');
  });

  it('hears nothing from a screen with no frame', () => {
    expect(messageOrigin(picture, BOARD)).toBeNull();
    expect(messageOrigin({ kind: 'none', why: 'x' }, BOARD)).toBeNull();
  });
});

describe('postTarget', () => {
  it('posts to a sandboxed page with *, the only target an opaque origin takes', () => {
    expect(postTarget(draft, BOARD)).toBe('*');
    expect(postTarget(ownSite, BOARD)).toBe('*');
  });

  it('posts to a live page of another site at its published origin, wherever it says it is', () => {
    expect(postTarget(elsewhere, BOARD)).toBe('https://shop.example');
  });

  it('posts nowhere for a screen with no frame', () => {
    expect(postTarget(picture, BOARD)).toBeNull();
  });
});

describe('a page on the board’s own origin, sandboxed', () => {
  // Its origin is opaque, but the inspector reads the boards its tag names from the page's address, so both ways of
  // naming the board still switch it on, and the board's welcome, from the board's real origin, is the one it takes.
  it('still switches its inspector on, whether its tag says self or the origin', () => {
    if (ownSite.kind !== 'live') throw new Error('live');
    for (const tag of ['self', BOARD]) {
      const boards = boardOrigins(tag, ownSite.url);
      expect(boards).toEqual([BOARD]);
      expect(isBoardOrigin(BOARD, boards ?? [])).toBe(true);
      expect(isBoardOrigin('null', boards ?? [])).toBe(false);
    }
  });
});
