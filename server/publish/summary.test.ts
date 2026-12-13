import { expect, it } from 'vitest';
import type { Board } from '../../src/shell/board.ts';
import { describeDone, describePublish } from './summary.ts';

const board: Board = {
  frames: [
    { id: 'f_a', path: '/', device: 'Laptop', x: 0, y: 0, name: 'Home' },
    { id: 'f_b', path: '/__canvas-draft/pricing', device: 'Laptop', x: 0, y: 0 },
  ],
  notes: [{ id: 'n_a', x: 0, y: 0, runs: [] }],
  connectors: [],
};

it('says what will be published, and that it’s public', () => {
  const text = describePublish({
    out: '/srv/board',
    title: 'Site',
    board,
    plans: new Map([
      ['f_a', { kind: 'live', url: 'https://example.com/' }],
      ['f_b', { kind: 'draft', slug: 'pricing', html: '' }],
    ]),
    threads: 3,
    docs: 2,
    issues: 'https://github.com/me/site',
    notices: ['Something.'],
  });
  expect(text).toContain('/srv/board');
  expect(text).toContain('Home /\n      live, framed from https://example.com/');
  expect(text).toContain('draft, copied from .canvas/drafts/pricing.html');
  expect(text).toContain('2 screens, 1 note, 2 documents, 0 lines, 3 comment threads.');
  expect(text).toContain('https://github.com/me/site/issues');
  expect(text).toContain('anyone with the folder’s address can read all of it');
  expect(text).toContain('every note, document, line and comment thread');
  expect(text).toContain(
    'Notes and documents marked Hide from AI are published too: --without-hidden leaves them out.',
  );
  expect(text).toContain('A document’s frontmatter goes out as its title and about lines only.');
  expect(text).toContain('Only documents with a card on the board are published; the rest of .canvas/docs/ isn’t.');
  expect(text).toContain('Note: Something.');
});

it('counts the project’s images the documents show, only when there are some', () => {
  const input = { out: '/b', title: 'Site', board, plans: new Map(), threads: 0, docs: 1, notices: [] };
  expect(describePublish({ ...input, images: 2 })).toContain('1 document, 2 images from the project in them, 0 lines');
  expect(describePublish({ ...input, images: 0 })).not.toContain('from the project');
  expect(describePublish(input)).not.toContain('from the project');
});

it('says which of the app’s files drafts link were copied, and that they are public, only when there are some', () => {
  const input = { out: '/b', title: 'Site', board, plans: new Map(), threads: 0, docs: 0, notices: [] };
  const text = describePublish({ ...input, appFiles: 2, appPaths: ['/assets/app.css', '/logo.png'] });
  expect(text).toContain('2 files of the app that drafts link');
  expect(text).toContain('/assets/app.css, /logo.png');
  expect(text).toContain('beside the board, in app/, and are public with it');
  expect(describePublish({ ...input, appFiles: 0 })).not.toContain('of the app that drafts link');
  expect(describePublish(input)).not.toContain('of the app that drafts link');
});

it('names only the first of many copied files, and counts the rest', () => {
  const input = { out: '/b', title: 'Site', board, plans: new Map(), threads: 0, docs: 0, notices: [] };
  const paths = Array.from({ length: 12 }, (_, i) => `/f${i}.png`);
  const text = describePublish({ ...input, appFiles: 12, appPaths: paths });
  expect(text).toContain('/f7.png, and 4 more');
  expect(text).not.toContain('/f8.png');
});

it('says what --without-hidden left out, instead of warning about it', () => {
  const text = describePublish({
    out: '/srv/board',
    title: 'Site',
    board,
    plans: new Map(),
    threads: 0,
    docs: 0,
    notices: [],
    left: { notes: 2, docs: 1, lines: 3 },
  });
  expect(text).toContain("Left out, as they're hidden from Claude: 2 notes, 1 document, 3 lines.");
  expect(text).not.toContain('are published too');
});

it('says how to look at it, and gives the tag for a site', () => {
  const text = describeDone({
    out: '/srv/board',
    site: 'https://me.github.io/app',
    inspector: true,
    notShown: ['X /x: why'],
  });
  expect(text).toContain('npx serve /srv/board');
  expect(text).toContain(
    '<script src="<board address>/inspector.js" data-canvas-board="<board origin>" defer></script>',
  );
  expect(text).toContain('X /x: why');
  expect(describeDone({ out: '/b', inspector: true, notShown: [] })).not.toContain('<script');
  expect(describeDone({ out: '/b', inspector: false, notShown: [] })).toContain('isn’t built');
  expect(describeDone({ out: '/b', inspector: true, capture: false, notShown: [] })).toContain('picture recorder');
  expect(describeDone({ out: '/b', inspector: true, capture: true, notShown: [] })).not.toContain('picture recorder');
  expect(describeDone({ out: '/b', inspector: true, notShown: [] })).not.toContain('picture recorder');
});

it('counts one document as one', () => {
  const text = describePublish({ out: '/b', title: 'Site', board, plans: new Map(), threads: 0, docs: 1, notices: [] });
  expect(text).toContain('1 note, 1 document, 0 lines');
});
