import { describe, expect, it } from 'vitest';
import { forTheApp } from './servers.ts';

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
