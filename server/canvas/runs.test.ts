import { describe, expect, it } from 'vitest';
import { whyNoRuns } from './runs.ts';

const wiring = {
  claudeBin: 'claude',
  noApp: false,
  target: new URL('http://localhost:1'),
  root: '/work',
};

describe('whyNoRuns', () => {
  it('lets a project on this machine run', () => {
    expect(whyNoRuns(wiring)).toBeUndefined();
  });

  it.each(['/work [old]/app', '/work*/app', '/w?rk', '/{a}/b'])(
    'refuses %s, where the rules protecting secrets would match the wrong thing',
    (root) => {
      expect(whyNoRuns({ ...wiring, root })).toContain('secrets');
    },
  );

  it('refuses a site on another machine', () => {
    expect(whyNoRuns({ ...wiring, target: new URL('https://site.example') })).toContain('another machine');
    expect(whyNoRuns({ ...wiring, review: { headers: {} } })).toContain('another machine');
  });

  it('says when Claude is switched off', () => {
    expect(whyNoRuns({ ...wiring, claudeBin: undefined })).toContain('switched off');
  });
});
