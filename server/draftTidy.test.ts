import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TIDY_AFTER, tidyDrafts } from './draftTidy.ts';

let root: string;
const NOW = Date.parse('2026-12-05T12:00:00Z');
const drafts = () => path.join(root, '.canvas/drafts');
const removed = () => path.join(drafts(), '.removed');

async function draft(slug: string, ageDays: number): Promise<void> {
  await fs.mkdir(drafts(), { recursive: true });
  const file = path.join(drafts(), `${slug}.html`);
  await fs.writeFile(file, `<p>${slug}</p>`);
  const at = new Date(NOW - ageDays * 24 * 60 * 60 * 1000);
  await fs.utimes(file, at, at);
}

const board = (...paths: string[]) => ({ frames: paths.map((p, i) => ({ id: `f${i}`, path: p })) });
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

  it('does nothing with no drafts folder', async () => {
    expect(await tidyDrafts(root, board(), NOW)).toEqual([]);
  });
});
