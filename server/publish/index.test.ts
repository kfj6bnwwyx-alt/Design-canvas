import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePublished } from '../../src/model/publishedBoard.ts';
import { MAX_DOC } from '../../src/shared/docs.ts';
import type { ScreenBrowser } from '../screenshot.ts';
import { MARKER } from './folder.ts';
import { type PublishDeps, publish } from './index.ts';
import type { PublishOptions } from './options.ts';
import { readProject } from './read.ts';

let dir: string;
let project: string;
let out: string;
let said: string;

const board = {
  version: 2,
  savedAt: 1,
  frames: [
    { id: 'f_home', path: '/', device: 'Laptop', x: 0, y: 0 },
    { id: 'f_draft', path: '/__canvas-draft/pricing', device: 'Mobile', x: 1400, y: 0 },
    { id: 'f_lost', path: '/__canvas-draft/lost', device: 'Mobile', x: 1900, y: 0 },
  ],
  notes: [],
  connectors: [],
};
const comments = {
  version: 1,
  threads: {
    t_one: {
      id: 't_one',
      anchor: {
        kind: 'element',
        page: '/',
        selector: 'h1',
        text: 'Hi',
        html: '<h1>Hi</h1>',
        offset: { x: 0.5, y: 0.5 },
      },
      resolved: false,
      askedClaude: { at: '2026-12-01T10:00:00Z', by: 'Ana' },
      createdAt: '2026-12-01T09:00:00Z',
      messages: [
        { id: 'm_one', author: { kind: 'person', name: 'Ana' }, body: 'Bigger', createdAt: '2026-12-01T09:00:00Z' },
      ],
    },
  },
};

const browser: ScreenBrowser = {
  capture: async (_url, _size, options) => ({
    png: Buffer.from('png'),
    found: (options?.find ?? []).map(() => ({ x: 100, y: 100, width: 50, height: 20 })),
  }),
  close: vi.fn(async () => {}),
};

const deps = (over: Partial<PublishDeps> = {}): PublishDeps => ({
  built: {
    viewer: path.join(dir, 'viewer'),
    inspector: path.join(dir, 'inspector-view.js'),
    capture: path.join(dir, 'inspector-capture.js'),
  },
  launch: async () => browser,
  confirm: async () => true,
  say: (text) => {
    said += text;
  },
  now: () => new Date('2026-12-01T12:00:00Z'),
  ...over,
});

const options = (over: Partial<PublishOptions> = {}): PublishOptions => ({
  out,
  project,
  target: 'http://localhost:5173',
  issues: 'https://github.com/me/site',
  title: 'Site',
  withoutHidden: false,
  unsentEdits: false,
  yes: true,
  ...over,
});

beforeEach(async () => {
  said = '';
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'publish-cmd-'));
  project = path.join(dir, 'project');
  out = path.join(dir, 'out');
  await fs.mkdir(path.join(project, '.canvas/drafts'), { recursive: true });
  await fs.writeFile(path.join(project, '.canvas/board.json'), JSON.stringify(board));
  await fs.writeFile(path.join(project, '.canvas/comments.json'), JSON.stringify(comments));
  await fs.writeFile(
    path.join(project, '.canvas/drafts/pricing.html'),
    '<html><head></head><body>Pricing</body></html>',
  );
  await fs.mkdir(path.join(dir, 'viewer/assets'), { recursive: true });
  await fs.writeFile(path.join(dir, 'viewer/index.html'), '<!doctype html><title>Board</title>');
  await fs.writeFile(path.join(dir, 'viewer/assets/viewer.js'), '');
  await fs.writeFile(path.join(dir, 'inspector-view.js'), '/* inspector */');
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

describe('publish', () => {
  it('writes the viewer, the board, the inspector, drafts and pictures', async () => {
    expect(await publish(options(), deps())).toBe(0);
    const files = (await fs.readdir(out, { recursive: true })).sort();
    expect(files).toEqual(
      [
        '.canvas-published',
        '.nojekyll',
        'assets',
        'assets/viewer.js',
        'board.json',
        'drafts',
        'drafts/pricing.html',
        'index.html',
        'inspector.js',
        'shots',
        'shots/f_home.png',
      ].sort(),
    );
    const published = parsePublished(JSON.parse(await fs.readFile(path.join(out, 'board.json'), 'utf8')));
    expect(published?.sources.f_home).toMatchObject({ kind: 'image', file: 'shots/f_home.png' });
    expect(published?.sources.f_lost).toEqual({ kind: 'none', why: 'Its draft, .canvas/drafts/lost.html, is gone.' });
    expect(published?.pins).toEqual([{ thread: 't_one', screen: 'f_home', x: 125, y: 110 }]);
    expect(published?.threads[0]).not.toHaveProperty('askedClaude');
    expect(said).toContain('a picture of http://localhost:5173/');
    expect(said).toContain('npx serve');
    expect(browser.close).toHaveBeenCalled();
  });

  it('leaves out notes and documents hidden from Claude, with their lines, and says so, when asked', async () => {
    const withNotes = {
      ...board,
      notes: [
        { id: 'n_open', x: 0, y: 900, runs: [] },
        { id: 'n_secret', x: 300, y: 900, runs: [], hiddenFromAI: true },
      ],
      connectors: [{ id: 'c_secret', from: { item: 'f_home' }, to: { item: 'n_secret' }, arrow: 'end', dash: false }],
    };
    await fs.writeFile(path.join(project, '.canvas/board.json'), JSON.stringify(withNotes));
    const asked = await publish(options({ withoutHidden: true }), deps());
    expect(asked).toBe(0);
    const published = parsePublished(JSON.parse(await fs.readFile(path.join(out, 'board.json'), 'utf8')));
    expect(published?.board.notes.map((n) => n.id)).toEqual(['n_open']);
    expect(published?.board.connectors).toEqual([]);
    expect(said).toContain("Left out, as they're hidden from Claude: 1 note, 1 line.");
  });

  it('shows the edits not yet sent on pictures and drafts when asked, and says where', async () => {
    const edit = (id: string, page: string, to: string) => ({
      frameId: 'f_home',
      elementId: 'p1',
      group: '',
      edit: {
        id,
        framework: 'react',
        css: 'none',
        element: { page, selector: '.cta', classes: 'cta', text: 'Buy', html: '<a></a>' },
        changes: [{ prop: 'padding-top', from: '0px', to }],
        status: 'pending',
      },
      values: { 'padding-top|': { from: '0px', to } },
    });
    const tracked = [
      edit('e_a_01', '/', '16px'),
      edit('e_a_02', '/__canvas-draft/pricing', '24px'),
      edit('e_a_03', '/', '2px'),
    ];
    await fs.writeFile(
      path.join(project, '.canvas/tracked-edits.json'),
      JSON.stringify({ version: 1, edits: tracked }),
    );
    // The third was sent, so it's Claude's now and not published.
    await fs.writeFile(path.join(project, '.canvas/edits.json'), JSON.stringify({ edits: [tracked[2].edit] }));
    const seen: (string | undefined)[] = [];
    const recording: ScreenBrowser = {
      capture: async (_url, _size, options) => {
        seen.push(options?.css);
        return { png: Buffer.from('png'), found: [] };
      },
      close: async () => {},
    };
    expect(await publish(options({ unsentEdits: true }), deps({ launch: async () => recording }))).toBe(0);
    expect(seen).toEqual(['.cta { padding-top: 16px !important; }']);
    const draft = await fs.readFile(path.join(out, 'drafts/pricing.html'), 'utf8');
    expect(draft).toContain('.cta { padding-top: 24px !important; }');
    expect(said).toContain('Edits not yet sent to Claude (2 edits) are published too');
  });

  it('shows no unsent edit without being asked', async () => {
    await fs.writeFile(path.join(project, '.canvas/tracked-edits.json'), JSON.stringify({ version: 1, edits: [] }));
    expect(await publish(options(), deps())).toBe(0);
    expect(said).toContain('--unsent-edits shows them on pictures and drafts');
  });

  describe('a draft that links the app’s files', () => {
    const linked =
      '<!doctype html><html><head><link rel="stylesheet" href="/assets/app.css?v=1"></head>' +
      '<body><img src="/logo.png"><script>alert(1)</script></body></html>';
    const app: PublishDeps['fetchApp'] = async (url) => {
      const file = new URL(url).pathname;
      if (file === '/assets/app.css')
        return { type: 'text/css', bytes: Buffer.from('a{background:url(/bg.png);font:url(/f.woff2)}') };
      if (file === '/logo.png' || file === '/bg.png') return { type: 'image/png', bytes: Buffer.from('PNG') };
      if (file === '/f.woff2') return { type: 'font/woff2', bytes: Buffer.from('FONT') };
      return { why: 'the app answered 404' };
    };

    beforeEach(() => fs.writeFile(path.join(project, '.canvas/drafts/pricing.html'), linked));

    it('copies them beside the board, points the draft at the copies, and says they are public', async () => {
      expect(await publish(options(), deps({ fetchApp: app }))).toBe(0);
      const copies = (await fs.readdir(path.join(out, 'app'))).sort();
      expect(copies).toHaveLength(4);
      expect(copies.filter((f) => f.endsWith('.css'))).toHaveLength(1);
      const draft = await fs.readFile(path.join(out, 'drafts/pricing.html'), 'utf8');
      expect(draft).not.toContain('/assets/app.css');
      expect(draft).toMatch(/href="\.\.\/app\/[0-9a-f]{16}\.css"/);
      expect(draft).toMatch(/src="\.\.\/app\/[0-9a-f]{16}\.png"/);
      // The draft's own script is still taken out, and the inspector is the only one left.
      expect(draft).not.toContain('alert(1)');
      const css = copies.find((f) => f.endsWith('.css')) as string;
      expect(await fs.readFile(path.join(out, 'app', css), 'utf8')).toMatch(/url\([0-9a-f]{16}\.png\)/);
      expect(said).toContain('4 files of the app that drafts link');
      expect(said).toContain('/assets/app.css');
      expect(said).toContain('are public with it');
    });

    it('publishes the draft as it was, and says why, when the app is not running', async () => {
      const down: PublishDeps['fetchApp'] = async () => ({ why: 'the app didn’t answer', down: true });
      expect(await publish(options(), deps({ fetchApp: down }))).toBe(0);
      expect(await fs.readdir(out)).not.toContain('app');
      expect(await fs.readFile(path.join(out, 'drafts/pricing.html'), 'utf8')).toContain('/assets/app.css');
      expect(said).toContain('isn’t running');
    });

    it('asks nothing of an app when there is no --target, and says so', async () => {
      const asked = vi.fn(app);
      expect(await publish(options({ target: undefined }), deps({ fetchApp: asked }))).toBe(0);
      expect(asked).not.toHaveBeenCalled();
      expect(said).toContain('no --target was given');
    });

    it('carries no file over from a --target that is not on this machine', async () => {
      const asked = vi.fn(app);
      expect(await publish(options({ target: 'https://app.example.com' }), deps({ fetchApp: asked }))).toBe(0);
      expect(asked).not.toHaveBeenCalled();
      expect(said).toContain('isn’t a dev server on this machine');
    });
  });

  it('publishes again over its own files', async () => {
    await publish(options(), deps());
    expect(await publish(options({ target: undefined }), deps())).toBe(0);
    expect(await fs.readdir(path.join(out))).not.toContain('shots');
    expect(await fs.readdir(out)).toContain(MARKER);
  });

  it('still publishes without a browser, saying why there are no pictures', async () => {
    const launch = async () => {
      throw new Error('Screenshots need Google Chrome.');
    };
    expect(await publish(options(), deps({ launch }))).toBe(0);
    const published = parsePublished(JSON.parse(await fs.readFile(path.join(out, 'board.json'), 'utf8')));
    expect(published?.sources.f_home).toEqual({
      kind: 'none',
      why: 'No picture could be taken of / from the dev server: Screenshots need Google Chrome.',
    });
  });

  it('writes no dev server’s address into board.json, and prints no password', async () => {
    const target = 'http://ana:s3cret@localhost:5173/';
    const failing: ScreenBrowser = {
      capture: async (url) => {
        throw new Error(`page.goto: net::ERR_CONNECTION_REFUSED at ${url}\nCall log: navigating to "${url}"`);
      },
      close: async () => {},
    };
    expect(await publish(options({ target }), deps({ launch: async () => failing }))).toBe(0);
    const text = await fs.readFile(path.join(out, 'board.json'), 'utf8');
    expect(text).not.toContain('s3cret');
    expect(text).not.toContain('localhost');
    expect(text).not.toContain('askedClaude');
    expect(said).not.toContain('s3cret');
    expect(said).toContain('a picture of http://localhost:5173/');
  });

  it('refuses, in one line and changing nothing, a publish that would write over a file of the person’s own', async () => {
    await publish(options(), deps());
    await fs.writeFile(path.join(out, 'robots.txt'), 'mine');
    await fs.writeFile(path.join(dir, 'viewer/robots.txt'), 'ours');
    let err = '';
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation((c) => {
      err += String(c);
      return true;
    });
    expect(await publish(options(), deps())).toBe(1);
    stderr.mockRestore();
    expect(err.trim().split('\n')).toHaveLength(1);
    expect(err).toContain('robots.txt is there already');
    expect(await fs.readFile(path.join(out, 'robots.txt'), 'utf8')).toBe('mine');
    expect(await fs.readFile(path.join(out, MARKER), 'utf8')).not.toContain('robots.txt');
    expect(await fs.readdir(out)).toContain('board.json');
  });

  it('skips the inspector when it isn’t built', async () => {
    await fs.rm(path.join(dir, 'inspector-view.js'));
    expect(await publish(options(), deps())).toBe(0);
    expect(await fs.readdir(out)).not.toContain('inspector.js');
  });

  it('writes nothing when it isn’t confirmed, there’s no board, or no viewer', async () => {
    const stderr = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    expect(await publish(options(), deps({ confirm: async () => false }))).toBe(1);
    await expect(fs.stat(out)).rejects.toThrow();
    expect(
      await publish(options(), deps({ built: { viewer: path.join(dir, 'nope'), inspector: '', capture: '' } })),
    ).toBe(1);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('npm run build'));
    await fs.rm(path.join(project, '.canvas/board.json'));
    expect(await publish(options(), deps())).toBe(1);
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('no saved board'));
    // An unchanged board is never saved, so being told to open the canvas isn't enough: it says what to change.
    expect(stderr).toHaveBeenCalledWith(expect.stringContaining('move a screen, or add one'));
    await expect(fs.stat(out)).rejects.toThrow();
    stderr.mockRestore();
  });
});

it('reads only the drafts the board shows', async () => {
  await fs.writeFile(path.join(project, '.canvas/drafts/other.html'), '<p>Other</p>');
  const read = await readProject(project);
  expect(typeof read !== 'string' && [...read.drafts.keys()].sort()).toEqual(['lost', 'pricing']);
});

describe('documents', () => {
  const cards = [
    { id: 'd_brief', x: 0, y: 900, slug: 'brief', width: 360 },
    { id: 'd_link', x: 400, y: 900, slug: 'link', width: 360 },
    { id: 'd_gone', x: 800, y: 900, slug: 'gone', width: 360 },
    { id: 'd_long', x: 1200, y: 900, slug: 'long', width: 360 },
  ];
  beforeEach(async () => {
    await fs.writeFile(path.join(project, '.canvas/board.json'), JSON.stringify({ ...board, docs: cards }));
    const docs = path.join(project, '.canvas/docs');
    await fs.mkdir(docs);
    await fs.writeFile(path.join(docs, 'brief.md'), '# The brief\n\nWhat we build.');
    await fs.writeFile(path.join(docs, 'private.md'), 'Uncarded secret words.');
    await fs.writeFile(path.join(project, 'secret.txt'), 'A secret outside .canvas.');
    await fs.symlink(path.join(project, 'secret.txt'), path.join(docs, 'link.md'));
    await fs.writeFile(path.join(docs, 'long.md'), 'x'.repeat(MAX_DOC + 1));
  });

  it('reads only the documents the board has cards for, follows no link, and says what it skipped', async () => {
    const read = await readProject(project);
    if (typeof read === 'string') throw new Error(read);
    expect([...read.docs.keys()]).toEqual(['brief']);
    expect(read.notices).toEqual([
      '.canvas/docs/link.md isn’t there (or is a link, which isn’t followed), so its card says so.',
      '.canvas/docs/gone.md isn’t there (or is a link, which isn’t followed), so its card says so.',
      '.canvas/docs/long.md is too long to publish.',
    ]);
  });

  it('publishes them, counts them before asking, and leaves a document with no card out of every file', async () => {
    expect(await publish(options(), deps())).toBe(0);
    expect(said).toContain('3 screens, 0 notes, 1 document, 0 lines, 1 comment thread.');
    const published = parsePublished(JSON.parse(await fs.readFile(path.join(out, 'board.json'), 'utf8')));
    expect(published?.docs.brief).toEqual({ title: 'The brief', about: [], text: '# The brief\n\nWhat we build.' });
    expect(published?.board.docs).toHaveLength(4);
    for (const file of await fs.readdir(out, { recursive: true })) {
      const body = await fs.readFile(path.join(out, file)).catch(() => Buffer.from(''));
      expect(body.toString()).not.toContain('Uncarded secret');
      expect(body.toString()).not.toContain('A secret outside');
    }
  });
});
