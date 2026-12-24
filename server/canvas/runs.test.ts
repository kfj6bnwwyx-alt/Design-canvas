import os from 'node:os';
import { describe, expect, it } from 'vitest';
import { deployedTo, sourceHereNotice, whyNoRuns } from './runs.ts';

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

  it('names the option for someone whose folder is that site’s source', () => {
    const said = whyNoRuns({ ...wiring, target: new URL('https://site.example') });
    expect(said).toContain('start the canvas with --source-here');
    expect(said).not.toContain(wiring.root);
  });

  describe('with the source of the site here', () => {
    const here = { ...wiring, target: new URL('https://site.example/'), sourceHere: true };

    it('lets it run for a site elsewhere, reviewed or not', () => {
      expect(whyNoRuns(here)).toBeUndefined();
      expect(whyNoRuns({ ...here, review: { headers: {} } })).toBeUndefined();
      expect(whyNoRuns({ ...here, agent: 'claude' })).toBeUndefined();
    });

    it('refuses a home or root folder, another agent, and a canvas with no app', () => {
      for (const root of [os.homedir(), '/']) expect(whyNoRuns({ ...here, root })).toContain('home or root folder');
      for (const agent of ['codex', 'devin'] as const) expect(whyNoRuns({ ...here, agent })).toContain('Only Claude');
      expect(whyNoRuns({ ...here, review: {}, noApp: true })).toContain('--no-app');
    });

    it('gives way to what refuses any run', () => {
      expect(whyNoRuns({ ...here, claudeBin: undefined })).toContain('switched off');
      expect(whyNoRuns({ ...here, root: '/w*' })).toContain('secrets');
    });

    it('names the site for the run only where the screens show one', () => {
      expect(deployedTo(here)).toBe('site.example');
      expect(deployedTo({ ...here, sourceHere: false })).toBeUndefined();
      expect(deployedTo({ ...wiring, sourceHere: true })).toBeUndefined();
    });
  });

  describe('the notice', () => {
    const here = { ...wiring, root: '/work/shop', target: new URL('https://site.example/'), sourceHere: true };

    it('names the folder and the site, and never the path to the folder', () => {
      expect(sourceHereNotice(here, null)).toBe(
        'Claude changes the folder "shop", which you said deploys to site.example. Changes show there after a deploy. ' +
          'What you select, comment on or send from its pages goes to Claude.',
      );
    });

    it('is left unsaid where Claude won’t run, or the site is this machine’s', () => {
      expect(sourceHereNotice(here, 'Claude isn’t installed.')).toBeNull();
      expect(sourceHereNotice({ ...here, sourceHere: false }, null)).toBeNull();
      expect(sourceHereNotice({ ...here, target: wiring.target }, null)).toBeNull();
    });
  });

  it('says when Claude is switched off', () => {
    expect(whyNoRuns({ ...wiring, claudeBin: undefined })).toContain('switched off');
  });
});
