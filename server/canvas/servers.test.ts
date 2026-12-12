import { describe, expect, it } from 'vitest';
import { fontForDrafts, forTheApp } from './servers.ts';

const request = (url: string, site?: string, dest?: string) => ({
  url,
  headers: { 'sec-fetch-site': site, 'sec-fetch-dest': dest },
});

describe('forTheApp', () => {
  it("drops the query from what another origin's page loads, which is how a draft could say something", () => {
    expect(forTheApp(request('/logo.png?data=secret', 'same-site', 'image'))).toBe('/logo.png');
  });

  it("leaves the app's own requests and pages alone", () => {
    expect(forTheApp(request('/api?a=1', 'same-origin', 'empty'))).toBe('/api?a=1');
    expect(forTheApp(request('/page?a=1', 'same-site', 'iframe'))).toBe('/page?a=1');
    expect(forTheApp(request('/page?a=1', 'none', 'document'))).toBe('/page?a=1');
    expect(forTheApp(request('/page?a=1'))).toBe('/page?a=1');
  });
});

describe('fontForDrafts', () => {
  const drafts = 'http://localhost:4402';
  const asked = (dest: string, origin?: string) => ({ headers: { 'sec-fetch-dest': dest, origin } });

  it('lets the drafts origin use a font of the app', () => {
    expect(fontForDrafts(asked('font', drafts), drafts)).toBe(drafts);
  });

  it('lets no other origin, and nothing that is not a font', () => {
    expect(fontForDrafts(asked('font', 'http://localhost:9999'), drafts)).toBeNull();
    expect(fontForDrafts(asked('font'), drafts)).toBeNull();
    expect(fontForDrafts(asked('empty', drafts), drafts)).toBeNull();
    expect(fontForDrafts(asked('image', drafts), drafts)).toBeNull();
  });
});
