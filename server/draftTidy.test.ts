import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TIDY_AFTER, tidyDrafts } from './draftTidy.ts';

let root: string;
// Two days on from the clock, so a file's change time, which can't be set, is never "today".
const NOW = Date.now() + 2 * 24 * 60 * 60 * 1000;
const drafts = () => path.join(root, '.canvas/drafts');
const removed = () => path.join(drafts(), '.removed');

async function draft(slug: string, ageDays: number): Promise<void> {
  await fs.mkdir(drafts(), { recursive: true });
  const file = path.join(drafts(), `${slug}.html`);
  await fs.writeFile(file, `<p>${slug}</p>`);
  const at = new Date(NOW - ageDays * 24 * 60 * 60 * 1000);
  await fs.utimes(file, at, at);
}

/** A board as the shell saves it, always with one screen of the app so it reads as a board. */
const board = (...paths: string[]) => ({
  version: 2,
  frames: ['/shop', ...paths].map((p, i) => ({ id: `f${i}`, path: p, device: 'Desktop', x: i * 1500, y: 0 })),
});
const names = async (dir: string) => (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.html')).sort();

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-tidy-'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('tidyDrafts', () => {
  it('moves drafts no screen shows and nobody has changed for two weeks into .removed, keeping them', async () => {
    await draft('shown', 30);
    await draft('old', 30);
    await draft('recent', 3);
    const moved = await tidyDrafts(root, board('/__canvas-draft/shown?v=2', '/shop'), NOW);
    expect(moved).toEqual(['old']);
    expect(await names(drafts())).toEqual(['recent.html', 'shown.html']);
    expect(await fs.readFile(path.join(removed(), 'old.html'), 'utf8')).toBe('<p>old</p>');
  });

  it('leaves a file that arrived today, however old it says it is, such as one moved back from .removed', async () => {
    await draft('back', 30);
    expect(await tidyDrafts(root, board(), Date.now() + 60_000)).toEqual([]);
    expect(await tidyDrafts(root, board(), Date.now() + TIDY_AFTER)).toEqual(['back']);
  });

  it('keeps every draft reachable by links from one a screen shows, however far along', async () => {
    await draft('landing', 30);
    await draft('checkout', 30);
    await draft('thanks', 30);
    await draft('alone', 30);
    await fs.writeFile(path.join(drafts(), 'landing.html'), '<a href="/__canvas-draft/checkout?step=1#top">Buy</a>');
    await fs.writeFile(
      path.join(drafts(), 'checkout.html'),
      `<form action="/__canvas-draft/thanks"></form><a href='/__canvas-draft/landing'>Back</a>`,
    );
    expect(await tidyDrafts(root, board('/__canvas-draft/landing'), NOW)).toEqual(['alone']);
  });

  it('follows links written as whole addresses or relative ones too', async () => {
    await draft('home', 30);
    await draft('about', 30);
    await draft('team', 30);
    await fs.writeFile(
      path.join(drafts(), 'home.html'),
      '<a href="http://localhost:4402/__canvas-draft/about">About</a><a href="team">Team</a>',
    );
    expect(await tidyDrafts(root, board('/__canvas-draft/home'), NOW)).toEqual([]);
  });

  it('follows a srcset, a refresh and an encoded address too', async () => {
    await draft('home', 30);
    for (const d of ['ss', 'refresh', 'enc-slug']) await draft(d, 30);
    await fs.writeFile(
      path.join(drafts(), 'home.html'),
      '<img srcset="/__canvas-draft/ss 1x"><meta http-equiv=refresh content="0;url=/__canvas-draft/refresh"><a href="/__canvas-draft/enc%2Dslug">e</a>',
    );
    expect(await tidyDrafts(root, board('/__canvas-draft/home'), NOW)).toEqual([]);
  });

  it('keeps a draft a kept draft navigates to by script, and only by navigation', async () => {
    await draft('home', 30);
    for (const d of ['checkout', 'pricing', 'faq', 'team', 'alone', 'homepage']) await draft(d, 30);
    await fs.writeFile(
      path.join(drafts(), 'home.html'),
      `<button onclick="location.assign('checkout')">Buy</button><script>window.open("pricing");
       const next = \`faq\`; fetch('/x/team/');</script><p>Our home team is alone here</p>`,
    );
    expect(await tidyDrafts(root, board('/__canvas-draft/home'), NOW)).toEqual(['alone', 'faq', 'homepage', 'team']);
  });

  it('does nothing without a saved board to go by', async () => {
    await draft('old', 30);
    expect(await tidyDrafts(root, null, NOW)).toEqual([]);
    expect(await tidyDrafts(root, { notABoard: true }, NOW)).toEqual([]);
    expect(await names(drafts())).toEqual(['old.html']);
  });

  it('waits the full two weeks', async () => {
    await draft('edge', TIDY_AFTER / (24 * 60 * 60 * 1000) - 0.01);
    expect(await tidyDrafts(root, board(), NOW)).toEqual([]);
  });

  it('never replaces one already set aside', async () => {
    await fs.mkdir(removed(), { recursive: true });
    await fs.writeFile(path.join(removed(), 'old.html'), 'earlier');
    await draft('old', 30);
    expect(await tidyDrafts(root, board(), NOW)).toEqual(['old']);
    expect(await fs.readFile(path.join(removed(), 'old.html'), 'utf8')).toBe('earlier');
    expect(await fs.readFile(path.join(removed(), 'old-2.html'), 'utf8')).toBe('<p>old</p>');
  });

  it('leaves a link alone, and anything that is not a draft', async () => {
    await draft('target', 0);
    await fs.symlink(path.join(drafts(), 'target.html'), path.join(drafts(), 'linked.html'));
    await fs.writeFile(path.join(drafts(), 'notes.txt'), 'x');
    const at = new Date(NOW - 30 * 24 * 60 * 60 * 1000);
    await fs.lutimes(path.join(drafts(), 'linked.html'), at, at);
    await fs.utimes(path.join(drafts(), 'notes.txt'), at, at);
    expect(await tidyDrafts(root, board('/__canvas-draft/target'), NOW)).toEqual([]);
  });

  it('reports nothing it could not move, when every name in .removed is taken', async () => {
    await fs.mkdir(removed(), { recursive: true });
    await fs.writeFile(path.join(removed(), 'foo.html'), 'x');
    for (let n = 2; n < 100; n++) await fs.writeFile(path.join(removed(), `foo-${n}.html`), 'x');
    await draft('foo', 30);
    expect(await tidyDrafts(root, board(), NOW)).toEqual([]);
    expect(await names(drafts())).toEqual(['foo.html']);
  });

  it('moves nothing for a board the shell would not read: a newer version, or no screens', async () => {
    await draft('old', 30);
    expect(await tidyDrafts(root, { ...board(), version: 99 }, NOW)).toEqual([]);
    expect(await tidyDrafts(root, { version: 2, frames: [] }, NOW)).toEqual([]);
    expect(await names(drafts())).toEqual(['old.html']);
  });

  it('keeps a draft a comment thread is on, or that a note on the board mentions', async () => {
    await draft('commented', 30);
    await draft('noted', 30);
    await draft('old', 30);
    await fs.writeFile(
      path.join(root, '.canvas/comments.json'),
      JSON.stringify({
        threads: [{ id: 't1', anchor: { kind: 'screen', page: '/__canvas-draft/commented', offset: { x: 0, y: 0 } } }],
      }),
    );
    const withNote = { ...board(), notes: [{ id: 'n1', text: 'see /__canvas-draft/noted' }] };
    expect(await tidyDrafts(root, withNote, NOW)).toEqual(['old']);
  });

  it('keeps a draft a comments file mentions even while that file is a merge conflict', async () => {
    await draft('commented', 30);
    await fs.writeFile(
      path.join(root, '.canvas/comments.json'),
      '<<<<<<< HEAD\n"page": "/__canvas-draft/commented"\n=======',
    );
    expect(await tidyDrafts(root, board(), NOW)).toEqual([]);
  });

  it('moves nothing for a month after a saved board could not be read and was set aside', async () => {
    await draft('old', 30);
    const setAside = path.join(root, '.canvas/board.json.unreadable');
    await fs.writeFile(setAside, '{"frames": [ broken');
    expect(await tidyDrafts(root, board(), NOW)).toEqual([]);
    expect(await tidyDrafts(root, board(), Date.now() + 31 * 24 * 60 * 60 * 1000)).toEqual(['old']);
  });

  it('keeps what a set-aside board mentions, even once the month is over', async () => {
    await draft('lost', 30);
    await fs.writeFile(path.join(root, '.canvas/board.json.unreadable'), '{"frames": [{"path": "/__canvas-draft/lost"');
    expect(await tidyDrafts(root, board(), Date.now() + 31 * 24 * 60 * 60 * 1000)).toEqual([]);
  });

  it('goes by the newest of several boards set aside, and keeps what any of them mentions', async () => {
    await draft('old', 30);
    await draft('lost', 30);
    const first = path.join(root, '.canvas/board.json.unreadable');
    await fs.writeFile(first, '{"frames": [ broken');
    const later = Date.now() + 40 * 24 * 60 * 60 * 1000;
    expect(await tidyDrafts(root, board(), later)).toEqual(['lost', 'old']);
    await fs.mkdir(path.join(root, '.canvas/drafts'), { recursive: true });
    await draft('old', 30);
    await draft('lost', 30);
    await fs.writeFile(
      path.join(root, '.canvas/board.json.2.unreadable'),
      '{"frames": [{"path": "/__canvas-draft/lost"',
    );
    expect(await tidyDrafts(root, board(), Date.now() + 1000)).toEqual([]);
    expect(await tidyDrafts(root, board(), later)).toEqual(['old']);
  });

  it('does nothing with no drafts folder', async () => {
    expect(await tidyDrafts(root, board(), NOW)).toEqual([]);
  });
});
