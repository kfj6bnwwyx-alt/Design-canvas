import { describe, expect, it } from 'vitest';
import { endedPath, redirectNote, seenNote, whyNoSavedCopy } from './shotNotes.ts';

const APP = 'http://localhost:4501';

describe('where a picture ended', () => {
  it('is a path on the app, or the address of another site', () => {
    expect(endedPath(`${APP}/login?next=%2Fa`, APP)).toBe('/login?next=%2Fa');
    expect(endedPath('https://sso.example.com/x', APP)).toBe('https://sso.example.com/x');
    expect(endedPath(undefined, APP)).toBeNull();
    expect(endedPath('not an address', APP)).toBeNull();
  });
});

describe('a redirect to a login', () => {
  it('says as_seen exists when the picture is of another page', () => {
    expect(redirectNote('/account', '/login')).toMatch(/as_seen/);
    expect(redirectNote('/account', 'https://sso.example.com/x')).toMatch(/as_seen/);
  });

  it('says nothing when it is the page asked for, a slash or a hash apart', () => {
    expect(redirectNote('/account', '/account')).toBeNull();
    expect(redirectNote('/account#top', '/account')).toBeNull();
    expect(redirectNote('/account', '/account/')).toBeNull();
    expect(redirectNote('/account', null)).toBeNull();
  });
});

describe('a saved copy', () => {
  it('says it is one, and when', () => {
    expect(seenNote('/a', Date.UTC(2026, 0, 2, 3, 4, 5), 1280, 1280)).toMatch(/saved copy.*2026-01-02T03:04:05/);
  });
  it('says it was taken just now when a live screen gave a fresh one', () => {
    const at = Date.UTC(2026, 0, 2, 3, 4, 5);
    expect(seenNote('/a', at, 1280, 1280, { fresh: true, now: at + 900 })).toMatch(/just now.*2026-01-02T03:04:05/);
  });
  it('says how old the kept one is when none could be had fresh', () => {
    const at = Date.UTC(2026, 0, 2, 3, 4, 5);
    expect(seenNote('/a', at, 1280, 1280, { now: at + 80_000 })).toMatch(/80 s ago.*no live screen/);
    expect(seenNote('/a', at, 1280, 1280, { now: at + 10 * 60_000 })).toMatch(/10 minutes ago/);
  });
  it('says when the width is not the screen’s', () => {
    expect(seenNote('/a', 0, 1024, 1280)).toMatch(/1024px.*1280px/);
  });
});

describe('where a saved copy cannot be had', () => {
  it('refuses a draft, a canvas with no app, and one that keeps no snapshots', () => {
    expect(whyNoSavedCopy('/__canvas-draft/home', false, true)).toMatch(/draft/i);
    expect(whyNoSavedCopy('/a', true, true)).toMatch(/no app/);
    expect(whyNoSavedCopy('/a', false, false)).toMatch(/keeps no snapshots/);
    expect(whyNoSavedCopy('/a', false, true)).toBeNull();
  });
});
