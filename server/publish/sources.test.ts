import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../../src/shell/board.ts';
import { describePlan, type Facts, NO_ADDRESS, needsCapture, planScreen, siteAddresses, siteUrl } from './sources.ts';

const frame = (path: string): FrameModel => ({ id: 'f_one', path, device: 'Laptop', x: 0, y: 0 });
const facts = (over: Partial<Facts> = {}): Facts => ({
  drafts: new Map([['pricing', { html: '<p>Pricing</p>' }]]),
  framing: new Map(),
  ...over,
});

describe('planScreen', () => {
  it('copies a draft, and says when its file is gone or too large', () => {
    expect(planScreen(frame('/__canvas-draft/pricing'), facts())).toEqual({
      kind: 'draft',
      slug: 'pricing',
      html: '<p>Pricing</p>',
    });
    expect(planScreen(frame('/__canvas-draft/gone'), facts())).toEqual({
      kind: 'none',
      why: 'Its draft, .canvas/drafts/gone.html, is gone.',
    });
    const big = facts({ drafts: new Map([['big', { why: 'too large' }]]) });
    expect(planScreen(frame('/__canvas-draft/big'), big)).toEqual({ kind: 'none', why: 'too large' });
  });

  it('frames a page of the site live when the site lets it', () => {
    const site = 'https://me.github.io/app/';
    const f = facts({ site, framing: new Map([['https://me.github.io/app/pricing', 'allowed']]) });
    expect(planScreen(frame('/pricing'), f)).toEqual({ kind: 'live', url: 'https://me.github.io/app/pricing' });
  });

  it('takes a picture of a site that refuses a frame, or says why it can’t', () => {
    const site = 'https://example.com';
    const refused = facts({ site, framing: new Map([['https://example.com/', 'refused']]) });
    expect(planScreen(frame('/'), refused)).toEqual({ kind: 'capture', url: 'https://example.com/', site: true });
    const plan = planScreen(frame('/'), { ...refused, noCapture: 'No Chrome.' });
    expect(plan).toEqual({ kind: 'none', why: expect.stringContaining('refuses to be shown in a frame') });
    expect(plan.kind === 'none' && plan.why).toContain('No Chrome.');
  });

  it('shows nothing for a site that didn’t answer', () => {
    const f = facts({
      site: 'https://example.com',
      framing: new Map([['https://example.com/', { unreachable: 'timeout' }]]),
    });
    expect(planScreen(frame('/'), f)).toEqual({ kind: 'none', why: 'https://example.com/ didn’t answer (timeout).' });
  });

  it('takes a picture from the dev server, and says what to pass without one', () => {
    expect(planScreen(frame('/a?b=1'), facts({ target: 'http://localhost:5173/en/' }))).toEqual({
      kind: 'capture',
      url: 'http://localhost:5173/a?b=1',
    });
    expect(planScreen(frame('/'), facts())).toEqual({ kind: 'none', why: NO_ADDRESS });
  });

  it('names no dev server, and no password, when no picture can be taken', () => {
    const f = facts({ target: 'http://ana:s3cret@localhost:5173', noCapture: 'No Chrome.' });
    expect(planScreen(frame('/a'), f)).toEqual({
      kind: 'none',
      why: 'No picture could be taken of /a from the dev server: No Chrome.',
    });
  });

  it('says a site didn’t answer without any address in the reason', () => {
    const f = facts({
      site: 'https://example.com',
      framing: new Map([['https://example.com/', { unreachable: 'getaddrinfo at https://a:b@example.com/' }]]),
    });
    expect(planScreen(frame('/'), f)).toEqual({
      kind: 'none',
      why: 'https://example.com/ didn’t answer (getaddrinfo at (an address)).',
    });
  });
});

describe('the site', () => {
  it('keeps a site’s own path in front of the page', () => {
    expect(siteUrl('https://me.github.io/app', '/pricing')).toBe('https://me.github.io/app/pricing');
    expect(siteUrl('https://example.com/', '/?x=1')).toBe('https://example.com/?x=1');
  });

  it('checks each of its addresses once, and none for drafts', () => {
    const frames = [frame('/'), frame('/'), frame('/__canvas-draft/pricing')];
    expect(siteAddresses(frames, 'https://example.com')).toEqual(['https://example.com/']);
    expect(siteAddresses(frames, undefined)).toEqual([]);
  });
});

it('opens a browser only when a picture is needed', () => {
  expect(needsCapture([frame('/__canvas-draft/pricing')], facts({ target: 'http://localhost:5173' }))).toBe(false);
  expect(needsCapture([frame('/')], facts({ target: 'http://localhost:5173' }))).toBe(true);
});

it('says how each screen will be shown', () => {
  const size = { width: 1440, height: 900 };
  expect(describePlan({ kind: 'capture', url: 'http://ana:s3cret@localhost:5173/' }, size)).toBe(
    'a picture of http://localhost:5173/ at 1440×900',
  );
  expect(describePlan({ kind: 'none', why: 'Gone.' }, size)).toBe('not shown: Gone.');
});

describe('a live page that redirects', () => {
  const site = 'https://example.com';
  const asked = 'https://example.com/pricing';

  it('is framed from the address it ends at, when that is the same site', () => {
    const f = facts({
      site,
      framing: new Map([[asked, 'allowed']]),
      landed: new Map([[asked, { url: 'https://www.example.com/pricing' }]]),
    });
    const plan = planScreen(frame('/pricing'), f);
    expect(plan).toEqual({ kind: 'live', url: 'https://www.example.com/pricing', from: asked });
    expect(describePlan(plan, { width: 1, height: 1 })).toContain('redirects there');
  });

  it('keeps the first address, and the summary says why', () => {
    const f = facts({
      site,
      framing: new Map([[asked, 'allowed']]),
      landed: new Map([[asked, { kept: 'it redirects to login.other.com, another site' }]]),
    });
    const plan = planScreen(frame('/pricing'), f);
    expect(plan).toEqual({ kind: 'live', url: asked, kept: 'it redirects to login.other.com, another site' });
    expect(describePlan(plan, { width: 1, height: 1 })).toContain('keeps this address');
  });
});
