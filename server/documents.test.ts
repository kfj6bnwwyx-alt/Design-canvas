import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import { type DocStamp, MAX_DOC, MAX_DOCS } from '../src/shared/docs.ts';
import { DocFiles, docCardSlugs, docsHiddenFromAI, keepSavedDocSlugs, withDocCardsRenamed } from './documents.ts';

let root: string;
let changes: DocStamp[][];
let docs: DocFiles;
/** macOS's file events can miss what happens the moment watching starts. */
const settle = () => new Promise((r) => setTimeout(r, 100));
const folder = () => path.join(root, '.canvas', 'docs');

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-documents-'));
  changes = [];
  docs = new DocFiles(root, (list) => changes.push(list));
});

afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('DocFiles', () => {
  it('writes nothing until there is a document', async () => {
    expect(await docs.list()).toEqual([]);
    expect(await docs.read('brief')).toBeNull();
    await expect(fs.access(path.join(root, '.canvas'))).rejects.toThrow();
  });

  it('creates a document with a title and an empty body, under a name of its own', async () => {
    const one = await docs.create('Checkout brief');
    expect(one).toMatchObject({
      slug: 'checkout-brief',
      title: 'Checkout brief',
      text: '---\ntitle: Checkout brief\n---\n\n',
    });
    const two = await docs.create('Checkout brief');
    expect(two).toMatchObject({ slug: 'checkout-brief-2', title: 'Checkout brief 2' });
    expect((await docs.create()).slug).toBe('untitled');
    expect((await docs.create('!!!')).slug).toBe('untitled-2');
    expect(await fs.readFile(path.join(folder(), 'checkout-brief.md'), 'utf8')).toBe(one.text);
  });

  it('gives creates at the same time different names', async () => {
    const made = await Promise.all([docs.create('Plan'), docs.create('Plan'), docs.create('Plan')]);
    expect(made.map((d) => d.slug).sort()).toEqual(['plan', 'plan-2', 'plan-3']);
  });

  it('keeps a numbered name within the length a name may have', async () => {
    const long = 'a'.repeat(70);
    await docs.create(long);
    expect((await docs.create(long)).slug).toBe(`${'a'.repeat(58)}-2`);
  });

  it('copies a document under a title and a name of its own, everything else in the file the same', async () => {
    const text = '---\ntitle: Plan\nabout: /a, /b\nowner: design\n---\n\n# One\r\n\nTwo\n';
    await docs.write('plan', text);
    const named: string[] = [];
    const first = await docs.copy('plan', (slug) => {
      // Told before the file is there, so what hides it does from the start.
      expect(changes.at(-1)?.map((d) => d.slug)).toEqual(['plan']);
      named.push(slug);
    });
    expect(first).toMatchObject({ slug: 'plan-copy', title: 'Plan (copy)', about: ['/a', '/b'] });
    expect(first.text).toBe(text.replace('title: Plan', 'title: Plan (copy)'));
    const second = await docs.copy('plan', (slug) => named.push(slug));
    expect(second).toMatchObject({ slug: 'plan-copy-2', title: 'Plan (copy) 2' });
    expect(named).toEqual(['plan-copy', 'plan-copy-2']);
    expect((await docs.read('plan'))?.text).toBe(text);
  });

  it('copies a document named by its heading or its file, and cuts a title too long to add to', async () => {
    await docs.write('notes', '# A heading\n\nText');
    expect((await docs.copy('notes')).text).toBe('---\ntitle: A heading (copy)\n---\n\n# A heading\n\nText');
    await docs.write('long', `---\ntitle: ${'a'.repeat(120)}\n---\n\nx`);
    expect((await docs.copy('long')).title).toBe(`${'a'.repeat(113)} (copy)`);
  });

  it('copies nothing for a document that is gone, or once the folder is full', async () => {
    await expect(docs.copy('gone')).rejects.toThrow(/no document called gone/);
    await docs.write('plan', 'x');
    await Promise.all(
      Array.from({ length: MAX_DOCS - 1 }, (_, i) => fs.writeFile(path.join(folder(), `d${i}.md`), 'x')),
    );
    await expect(docs.copy('plan')).rejects.toThrow(/already holds/);
  });

  it('writes and replaces, reads back, and lists by title', async () => {
    await docs.write('zeta', '# Alpha\n\nFirst.');
    await docs.write('alpha', '---\ntitle: Zulu\nabout: /checkout\n---\n\nText');
    const read = await docs.read('alpha');
    expect(read).toMatchObject({ slug: 'alpha', title: 'Zulu', about: ['/checkout'] });
    expect(Number.isNaN(Date.parse(read?.updatedAt ?? ''))).toBe(false);
    expect((await docs.list()).map((d) => d.title)).toEqual(['Alpha', 'Zulu']);
    await docs.write('zeta', 'Replaced');
    expect((await docs.read('zeta'))?.text).toBe('Replaced');
  });

  it('says what changed with every document’s name and time, not its text, after every write', async () => {
    await docs.create('One');
    await docs.write('two', 'Two');
    expect(changes.map((list) => list.map((d) => d.slug))).toEqual([['one'], ['one', 'two']]);
    expect(Object.keys(changes[1][0]).sort()).toEqual(['slug', 'updatedAt']);
  });

  it('says nothing when nothing has changed since it last spoke', async () => {
    await docs.write('one', 'One');
    await docs.announce();
    await docs.announce();
    expect(changes).toHaveLength(1);
  });

  it('renames a document after its title, numbering it past a name in use, and keeps what it says', async () => {
    const made = await docs.create();
    await docs.write(made.slug, '---\ntitle: Pricing brief\n---\n\nText');
    await docs.write('pricing-brief', 'Someone else’s');
    const renamed = await docs.rename(made.slug, 'Pricing brief');
    expect(renamed).toMatchObject({ slug: 'pricing-brief-2', title: 'Pricing brief' });
    expect(await docs.read('untitled')).toBeNull();
    expect((await docs.read('pricing-brief'))?.text).toBe('Someone else’s');
    expect((await docs.read('pricing-brief-2'))?.text).toContain('Text');
    expect(
      changes
        .at(-1)
        ?.map((d) => d.slug)
        .sort(),
    ).toEqual(['pricing-brief', 'pricing-brief-2']);
  });

  it('writes the typing a rename comes with first, in the same step, whether or not the name changes', async () => {
    const made = await docs.create();
    const typed = '---\ntitle: Pricing brief\n---\n\nTyped before the title was left';
    const renamed = await docs.rename(made.slug, 'Pricing brief', typed);
    expect(renamed).toMatchObject({ slug: 'pricing-brief', text: typed });
    expect((await docs.read('pricing-brief'))?.text).toBe(typed);
    expect(await docs.read('untitled')).toBeNull();

    const kept = await docs.rename('pricing-brief', 'Pricing brief', `${typed} and more`);
    expect(kept).toMatchObject({ slug: 'pricing-brief', text: `${typed} and more` });
    // A file that isn't there is made by nothing, and typing too large is refused before anything is touched.
    await expect(docs.rename('gone', 'Plan', 'x')).rejects.toMatchObject({ status: 404 });
    expect(await docs.read('gone')).toBeNull();
    await expect(docs.rename('pricing-brief', 'Other', 'x'.repeat(MAX_DOC + 1))).rejects.toMatchObject({ status: 413 });
    expect((await docs.read('pricing-brief'))?.text).toBe(`${typed} and more`);
  });

  it('leaves a document whose name already fits its title, and refuses one that is not there', async () => {
    await docs.write('plan-2', 'x');
    expect((await docs.rename('plan-2', 'Plan'))?.slug).toBe('plan-2');
    await expect(docs.rename('gone', 'Plan')).rejects.toMatchObject({ status: 404 });
    await expect(docs.rename('plan-2', '!!!')).rejects.toMatchObject({ status: 400 });
  });

  it("won't rename a document that is a link", async () => {
    const outside = path.join(root, 'outside.md');
    await fs.writeFile(outside, 'secret');
    await fs.mkdir(folder(), { recursive: true });
    await fs.symlink(outside, path.join(folder(), 'linked.md'));
    await expect(docs.rename('linked', 'Plan')).rejects.toMatchObject({ status: 404 });
    await expect(fs.access(path.join(folder(), 'plan.md'))).rejects.toThrow();
  });

  it('hears a file changed by hand, and a folder made after it started watching', async () => {
    const stop = docs.watch(20);
    try {
      await settle();
      await fs.mkdir(folder(), { recursive: true });
      // The folder is looked for by a poll, and then watched: give that a moment before asking whether it's heard.
      await settle();
      await heardIn(folder());
      await fs.writeFile(path.join(folder(), 'by-hand.md'), 'Hello');
      await expect.poll(() => changes.at(-1)?.map((d) => d.slug), { timeout: 4000 }).toEqual(['by-hand']);
      const heard = changes.length;
      await fs.writeFile(path.join(folder(), 'by-hand.md'), 'Hello again, longer');
      await expect.poll(() => changes.length, { timeout: 4000 }).toBeGreaterThan(heard);
      // Its own write is said once, and the watcher hearing it again says nothing more.
      const before = changes.length;
      await docs.write('mine', 'Mine');
      await new Promise((r) => setTimeout(r, 200));
      expect(changes.length).toBe(before + 1);
    } finally {
      stop();
    }
  });

  it('refuses a bad name or too much text, writing nothing', async () => {
    await expect(docs.write('../secret', 'x')).rejects.toMatchObject({ status: 400 });
    await expect(docs.write('Upper', 'x')).rejects.toMatchObject({ status: 400 });
    await expect(docs.write('big', 'x'.repeat(MAX_DOC + 1))).rejects.toMatchObject({ status: 413 });
    expect(await docs.read('../secret')).toBeNull();
    expect(changes).toEqual([]);
    await expect(fs.access(path.join(root, '.canvas'))).rejects.toThrow();
  });

  it("won't read or write through a .canvas/docs that is a link", async () => {
    const elsewhere = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-elsewhere-'));
    try {
      await fs.writeFile(path.join(elsewhere, 'secret.md'), 'secret');
      await fs.mkdir(path.join(root, '.canvas'));
      await fs.symlink(elsewhere, folder());
      expect(await docs.list()).toEqual([]);
      expect(await docs.read('secret')).toBeNull();
      await expect(docs.write('new', 'x')).rejects.toThrow(/link/);
      await expect(fs.access(path.join(elsewhere, 'new.md'))).rejects.toThrow();
    } finally {
      await fs.rm(elsewhere, { recursive: true, force: true });
    }
  });

  it("won't read a document that is a link, and writing replaces the link, not what it points at", async () => {
    const outside = path.join(root, 'outside.md');
    await fs.writeFile(outside, 'secret');
    await fs.mkdir(folder(), { recursive: true });
    await fs.symlink(outside, path.join(folder(), 'linked.md'));
    expect(await docs.read('linked')).toBeNull();
    expect(await docs.list()).toEqual([]);
    await docs.write('linked', 'mine');
    expect(await fs.readFile(outside, 'utf8')).toBe('secret');
    expect((await docs.read('linked'))?.text).toBe('mine');
  });

  it('leaves out of the list what it cannot read, rather than failing', async () => {
    await docs.write('good', 'Good');
    await fs.writeFile(path.join(folder(), 'latin.md'), Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x0a]));
    await fs.writeFile(path.join(folder(), 'NotASlug.md'), 'x');
    await fs.writeFile(path.join(folder(), 'notes.txt'), 'x');
    await fs.writeFile(path.join(folder(), 'huge.md'), 'x'.repeat(MAX_DOC + 1));
    await fs.mkdir(path.join(folder(), 'folder.md'));
    const locked = path.join(folder(), 'locked.md');
    await fs.writeFile(locked, 'x');
    await fs.chmod(locked, 0o000);
    expect((await docs.list()).map((d) => d.slug)).toEqual(['good']);
    await expect(docs.read('latin')).rejects.toMatchObject({ status: 422 });
    await expect(docs.read('huge')).rejects.toMatchObject({ status: 413 });
  });

  it('keeps a document that really has a replacement character', async () => {
    await docs.write('odd', 'A � here');
    expect((await docs.read('odd'))?.text).toBe('A � here');
  });
});

describe('DocFiles and the board', () => {
  it('makes a new document holding a whole text, named from its title', async () => {
    const made = await docs.create('Plan', '---\ntitle: Plan\n---\n\nKept typing');
    expect(made).toMatchObject({ slug: 'plan', text: '---\ntitle: Plan\n---\n\nKept typing' });
    await expect(docs.create('Plan', 'x'.repeat(MAX_DOC + 1))).rejects.toMatchObject({ status: 413 });
  });

  it('replaces only a document that is there: a write to a name with none makes nothing', async () => {
    await docs.write('kept', 'One');
    expect((await docs.replace('kept', 'Two')).text).toBe('Two');
    await expect(docs.replace('gone', 'Back again')).rejects.toMatchObject({ status: 404 });
    await expect(fs.access(path.join(folder(), 'gone.md'))).rejects.toThrow();
  });

  it('moves the cards on the saved board before the file, so whatever hid it hides it under its new name', async () => {
    const seen: string[] = [];
    let board: unknown = { docs: [{ id: 'd', slug: 'untitled', hiddenFromAI: true }] };
    docs = new DocFiles(root, () => {}, {
      renaming: async (from, to) => {
        seen.push(
          `${from}>${to}:${await fs.access(path.join(folder(), `${from}.md`)).then(
            () => 'old',
            () => 'moved',
          )}`,
        );
        board = withDocCardsRenamed(board, from, to);
      },
    });
    await docs.create();
    await docs.rename('untitled', 'Secret plan');
    expect(seen).toEqual(['untitled>secret-plan:old']);
    expect([...docsHiddenFromAI(board)]).toEqual(['secret-plan']);
  });

  it('a new document never takes a name a card on the board shows, even with no file', async () => {
    docs = new DocFiles(root, () => {}, { cards: () => new Set(['brief']) });
    expect((await docs.create('Brief')).slug).toBe('brief-2');
  });

  it('moves the cards of a file gone elsewhere before the new one is written, so a hidden card hides it at once', async () => {
    const seen: string[] = [];
    docs = new DocFiles(root, () => {}, {
      renaming: async (from, to) => {
        const there = await fs.access(path.join(folder(), `${to}.md`)).then(
          () => 'written',
          () => 'not yet',
        );
        seen.push(`${from}>${to}:${there}`);
      },
    });
    await docs.create('Plan', 'Typing', 'gone');
    expect(seen).toEqual(['gone>plan:not yet']);
  });

  it('a new document holding text whose file went elsewhere moves that file’s cards to it', async () => {
    const moves: string[] = [];
    docs = new DocFiles(root, () => {}, { renaming: (from, to) => void moves.push(`${from}>${to}`) });
    await docs.write('kept', 'x');
    await docs.create('Plan', 'Typing', 'gone');
    // Only for a name with no file: a file that's there keeps its cards.
    await docs.create('Other', 'Typing', 'kept');
    expect(moves).toEqual(['gone>plan']);
  });

  it('refuses a new document once the folder holds as many as it lists', async () => {
    await fs.mkdir(folder(), { recursive: true });
    await Promise.all(Array.from({ length: MAX_DOCS }, (_, i) => fs.writeFile(path.join(folder(), `d-${i}.md`), 'x')));
    await expect(docs.create('One more')).rejects.toMatchObject({ status: 409, message: /200 documents/ });
  });

  it('checks and writes in one step: a write checked against a version waits for a rename before it', async () => {
    const made = await docs.create('Plan');
    const renaming = docs.rename(made.slug, 'Moved');
    const check = (doc: { updatedAt: string } | null) => (doc?.updatedAt === made.updatedAt ? null : 'changed');
    await expect(docs.writeChecked(made.slug, 'Claude', check)).rejects.toThrow('changed');
    await renaming;
    await expect(fs.access(path.join(folder(), 'plan.md'))).rejects.toThrow();
    // Without a version to match, a write may make the file.
    expect((await docs.writeChecked('fresh', 'New', () => null)).created).toBe(true);
  });

  it('a file that fails to move leaves the cards where they were', async () => {
    const moves: string[] = [];
    docs = new DocFiles(root, () => {}, { renaming: (from, to) => void moves.push(`${from}>${to}`) });
    await docs.write('untitled', 'x');
    await fs.chmod(folder(), 0o500);
    await expect(docs.rename('untitled', 'Plan')).rejects.toThrow();
    await fs.chmod(folder(), 0o700);
    expect(moves).toEqual(['untitled>plan', 'plan>untitled']);
  });

  it('never renames onto a name a card on the board already shows', async () => {
    docs = new DocFiles(root, () => {}, { cards: () => new Set(['plan']) });
    await docs.create();
    expect((await docs.rename('untitled', 'Plan')).slug).toBe('plan-2');
  });

  it('lists the documents with cards first when the folder holds more than it lists, and says so', async () => {
    await fs.mkdir(folder(), { recursive: true });
    const names = Array.from({ length: MAX_DOCS + 5 }, (_, i) => `doc-${String(i).padStart(3, '0')}`);
    await Promise.all(names.map((n) => fs.writeFile(path.join(folder(), `${n}.md`), n)));
    const warned: string[] = [];
    const omittedSaid: number[] = [];
    docs = new DocFiles(
      root,
      (list, omitted) => {
        changes.push(list);
        omittedSaid.push(omitted);
      },
      {
        cards: () => new Set(['doc-204']),
        warn: (message) => warned.push(message),
      },
    );
    const listed = (await docs.list()).map((d) => d.slug);
    expect(listed).toHaveLength(MAX_DOCS);
    expect(listed).toContain('doc-204');
    await docs.announce();
    expect(changes.at(-1)?.map((s) => s.slug)).toContain('doc-204');
    expect(warned[0]).toMatch(/205 documents.*200/);
    // And the five left out are counted, to the list and to the event, for the outline to say.
    expect(docs.omitted).toBe(5);
    expect(omittedSaid.at(-1)).toBe(5);
  });

  it('says when each document changed from the file’s time alone, even one it could not read', async () => {
    await fs.mkdir(folder(), { recursive: true });
    await fs.writeFile(path.join(folder(), 'huge.md'), 'x'.repeat(MAX_DOC + 1));
    await docs.announce();
    const stat = await fs.stat(path.join(folder(), 'huge.md'));
    expect(changes.at(-1)).toEqual([{ slug: 'huge', updatedAt: stat.mtime.toISOString() }]);
  });
});

describe('a board sent to be saved', () => {
  const card = (id: string, slug: string, hidden = false) => ({
    id,
    slug,
    x: 0,
    y: 0,
    ...(hidden && { hiddenFromAI: true }),
  });

  it('keeps the saved name of every card already saved: only a rename on the server changes it', () => {
    const saved = { docs: [card('d1', 'brief-v2', true), card('d2', 'other')] };
    const sent = { frames: [], docs: [card('d1', 'brief', true), card('d2', 'other'), card('d3', 'new')] };
    const { board, corrected } = keepSavedDocSlugs(saved, sent);
    expect((board as typeof sent).docs.map((d) => d.slug)).toEqual(['brief-v2', 'other', 'new']);
    expect(corrected).toEqual({ d1: 'brief-v2' });
    expect(docsHiddenFromAI(board)).toEqual(new Set(['brief-v2']));
  });

  it('leaves a board alone when nothing needs keeping, or nothing was saved', () => {
    const sent = { docs: [card('d1', 'brief')] };
    expect(keepSavedDocSlugs(null, sent)).toEqual({ board: sent, corrected: null });
    expect(keepSavedDocSlugs({ docs: [card('d1', 'brief')] }, sent)).toEqual({ board: sent, corrected: null });
    expect(keepSavedDocSlugs({ docs: [{ id: 'd1', slug: '../x' }] }, sent).corrected).toBeNull();
  });
});

describe('the board as the documents read it', () => {
  it('names the slugs that have cards, and moves cards from one name to another', () => {
    const board = { docs: [{ id: 'a', slug: 'one' }, { id: 'b', slug: '../x' }, null], frames: [1] };
    expect([...docCardSlugs(board)]).toEqual(['one']);
    expect(withDocCardsRenamed(board, 'one', 'two')).toEqual({
      docs: [{ id: 'a', slug: 'two' }, { id: 'b', slug: '../x' }, null],
      frames: [1],
    });
    expect(withDocCardsRenamed(board, 'nope', 'two')).toBe(board);
    expect(withDocCardsRenamed(null, 'one', 'two')).toBeNull();
  });
});

describe('docsHiddenFromAI', () => {
  it('names the documents whose cards are hidden, reading the board as untrusted', () => {
    const board = {
      docs: [
        { id: 'a', slug: 'brief', hiddenFromAI: true },
        { id: 'b', slug: 'open' },
        { id: 'c', slug: '../x', hiddenFromAI: true },
        { id: 'd', slug: 'open', hiddenFromAI: 'yes' },
        null,
      ],
    };
    expect([...docsHiddenFromAI(board)]).toEqual(['brief']);
    expect(docsHiddenFromAI(null).size).toBe(0);
    expect(docsHiddenFromAI({ docs: 'no' }).size).toBe(0);
  });
});

describe('a file renamed by hand', () => {
  const moved: [string, string][] = [];
  let mine: DocFiles;
  const heard = (n: number) => expect.poll(() => changes.length, { timeout: 4000 }).toBeGreaterThanOrEqual(n);

  beforeEach(async () => {
    moved.length = 0;
    mine = new DocFiles(root, (list) => changes.push(list), { renaming: (from, to) => void moved.push([from, to]) });
    await fs.mkdir(folder(), { recursive: true });
  });

  it('moves its card when one file went and one with the same text came', async () => {
    await fs.writeFile(path.join(folder(), 'old.md'), 'Same words');
    await fs.writeFile(path.join(folder(), 'other.md'), 'Other');
    await mine.announce();
    const stop = mine.watch(20);
    try {
      await heardIn(folder());
      await settle();
      await fs.rename(path.join(folder(), 'old.md'), path.join(folder(), 'new.md'));
      await expect.poll(() => moved, { timeout: 4000 }).toEqual([['old', 'new']]);
    } finally {
      stop();
    }
  });

  it('moves its card just after another document was removed', async () => {
    await fs.writeFile(path.join(folder(), 'gone.md'), 'Going');
    await fs.writeFile(path.join(folder(), 'old.md'), 'Same words');
    await mine.announce();
    await fs.rm(path.join(folder(), 'gone.md'));
    await mine.announce();
    await fs.rename(path.join(folder(), 'old.md'), path.join(folder(), 'new.md'));
    await mine.announce();
    expect(moved).toEqual([['old', 'new']]);
  });

  it('changes nothing when it is not certain', async () => {
    await fs.writeFile(path.join(folder(), 'a.md'), 'One');
    await fs.writeFile(path.join(folder(), 'b.md'), 'Two');
    await mine.announce();
    const stop = mine.watch(20);
    try {
      await heardIn(folder());
      await settle();
      const before = changes.length;
      await fs.rename(path.join(folder(), 'a.md'), path.join(folder(), 'c.md'));
      await fs.rename(path.join(folder(), 'b.md'), path.join(folder(), 'd.md'));
      await heard(before + 1);
      await fs.writeFile(path.join(folder(), 'e.md'), 'Brand new');
      await fs.rm(path.join(folder(), 'c.md'));
      await settle();
      await settle();
      expect(moved).toEqual([]);
    } finally {
      stop();
    }
  });

  it("doesn't move the cards a second time for a rename made through the canvas", async () => {
    const made = await mine.write('plan', '---\ntitle: Plan\n---\n\nBody');
    expect(made.slug).toBe('plan');
    const stop = mine.watch(20);
    try {
      await heardIn(folder());
      await settle();
      await mine.rename('plan', 'Roadmap');
      await settle();
      await settle();
      expect(moved).toEqual([['plan', 'roadmap']]);
    } finally {
      stop();
    }
  });
});
