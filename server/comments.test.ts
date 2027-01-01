import fs from 'node:fs/promises';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import type { CommentAnchor, Thread } from '../src/shared/comment.ts';
import { awaitingClaude, parseAnchor, parseThread } from '../src/shared/comment.ts';
import { ActivityLog } from './activity.ts';
import { startCanvas } from './canvas.ts';
import { formatComments, parseComments } from './comments/format.ts';
import { CommentStore } from './comments.ts';
import { fetchAsPage } from './fetchAsPage.ts';

// Real servers, files and processes: how long they take is the machine's, which five test runs at once make ten times slower.
vi.setConfig({ testTimeout: 30_000 });

const ana = { kind: 'person' as const, name: 'Ana' };
const header: CommentAnchor = {
  kind: 'element',
  page: '/orders',
  selector: '.card > .header',
  text: 'Recent orders',
  html: '<div class="header">Recent orders</div>',
  offset: { x: 0.5, y: 0.25 },
};

const tempDir = () => fs.mkdtemp(path.join(os.tmpdir(), 'canvas-comments-'));
const cleanUp = (root: string) => fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });

const theirs: Thread = {
  id: 't_theirs',
  anchor: { kind: 'screen', page: '/', offset: { x: 0.1, y: 0.2 } },
  resolved: false,
  createdAt: '2026-10-01T10:00:00.000Z',
  messages: [{ id: 'm_1', author: { kind: 'person', name: 'Bo' }, body: 'Hi', createdAt: '2026-10-01T10:00:00.000Z' }],
};

/** Write the comments file as someone else would (a git pull, a merge). */
async function writeFromOutside(root: string, text: string) {
  await fs.mkdir(path.join(root, '.canvas'), { recursive: true });
  await fs.writeFile(path.join(root, '.canvas/comments.json'), text);
}

describe('describing an element again', () => {
  const list = ['.total'];
  const now = {
    page: '/orders',
    selector: 'main > .card > .header',
    text: 'Recent orders',
    html: header.kind === 'element' ? header.html : '',
    leftOut: list,
  };

  it('saves it with the thread and nothing else: no event, no message, and only once', async () => {
    const root = await tempDir();
    const events: string[] = [];
    const revs: number[] = [];
    const store = new CommentStore(
      root,
      (_, rev) => revs.push(rev),
      (e) => events.push(e),
    );
    await store.load();
    const made = (await store.create({ anchor: header, body: '@claude tidy' }, ana)) as Thread;
    const file = path.join(root, '.canvas/comments.json');

    const after = (await store.describeAgain(made.id, now, list)) as Thread;
    expect(after.anchor).toEqual({ ...header, selector: now.selector, leftOut: list });
    expect({ ...after, anchor: made.anchor }).toEqual(made);
    expect(events).toEqual(['commented']);
    expect(revs).toHaveLength(2);
    expect(parseComments(await fs.readFile(file, 'utf8'))?.[0].anchor).toEqual(after.anchor);

    // A second tab, with its own description: the stored one is under the list now, so nothing is written.
    const written = await fs.stat(file);
    await store.describeAgain(made.id, { ...now, selector: '.header' }, list);
    expect(store.get(made.id)?.anchor).toEqual(after.anchor);
    expect(revs).toHaveLength(2);
    expect((await fs.stat(file)).mtimeMs).toBe(written.mtimeMs);
    await cleanUp(root);
  });

  it('keeps the newer description against a tab still on an older list', async () => {
    const store = new CommentStore(null, () => {});
    const made = (await store.create({ anchor: header, body: 'Tidy' }, ana)) as Thread;
    await store.describeAgain(made.id, { ...now, leftOut: ['.total', '.name'] }, ['.total', '.name']);
    await store.describeAgain(made.id, { ...now, selector: '.header' }, ['.total', '.name']);
    expect(store.get(made.id)?.anchor).toMatchObject({ selector: now.selector, leftOut: ['.total', '.name'] });
  });

  it('says there is no such thread', async () => {
    const store = new CommentStore(null, () => {});
    expect(await store.describeAgain('t_none', now, list)).toMatch(/No thread/);
  });
});

describe('CommentStore', () => {
  it('starts, replies to, resolves and deletes threads, reporting each change and event', async () => {
    const lists: number[] = [];
    const revs: number[] = [];
    const events: string[] = [];
    const store = new CommentStore(
      null,
      (l, rev) => {
        lists.push(l.length);
        revs.push(rev);
      },
      (e, _t, who, body) => events.push(`${who.name} ${e}${body ? `: ${body}` : ''}`),
    );
    const t = await store.create({ anchor: header, breakpoint: 'Mobile', body: '  Feels cramped  ' }, ana);
    if (typeof t === 'string') throw new Error(t);
    expect(t).toMatchObject({ anchor: header, breakpoint: 'Mobile', resolved: false });
    expect(t.messages).toMatchObject([{ author: ana, body: 'Feels cramped' }]);

    const elsewhere: CommentAnchor = { kind: 'screen', page: '/orders', offset: { x: 0, y: 0 } };
    expect(await store.move(t.id, elsewhere, undefined, ana)).not.toHaveProperty('breakpoint');
    expect(store.get(t.id)?.anchor).toEqual(elsewhere);
    await store.setResolved(t.id, true, ana);
    // Resolving again changes nothing, and logs nothing.
    await store.setResolved(t.id, true, ana);
    // A reply reopens a resolved thread.
    expect(await store.reply(t.id, 'Still cramped', ana)).toMatchObject({ resolved: false });
    expect(store.get(t.id)?.messages).toHaveLength(2);
    await store.remove(t.id, ana);
    expect(store.list()).toEqual([]);
    expect(lists).toEqual([1, 1, 1, 1, 0]);
    expect(revs.map((r) => r - revs[0])).toEqual([0, 1, 2, 3, 4]);
    expect(events).toEqual([
      'Ana commented: Feels cramped',
      'Ana moved',
      'Ana resolved',
      'Ana replied: Still cramped',
      'Ana deleted',
    ]);
  });

  it('refuses empty or oversized text and unknown threads', async () => {
    const store = new CommentStore(null, () => {});
    expect(await store.create({ anchor: header, body: '   ' }, ana)).toMatch(/needs some text/);
    expect(await store.create({ anchor: header, body: 'x'.repeat(10_001) }, ana)).toMatch(/needs some text/);
    expect(await store.reply('t_nope', 'hi', ana)).toMatch(/No thread/);
    expect(await store.setResolved('t_nope', true, ana)).toMatch(/No thread/);
    expect(await store.remove('t_nope', ana)).toMatch(/No thread/);
  });

  it('mirrors threads into .canvas/comments.json, keyed by id, and reads them back', async () => {
    const root = await tempDir();
    const store = new CommentStore(root, () => {});
    const a = (await store.create({ anchor: header, body: 'First' }, ana)) as Thread;
    const b = (await store.create({ anchor: { kind: 'canvas', x: 10, y: -20 }, body: 'Second' }, ana)) as Thread;
    const file = JSON.parse(await fs.readFile(path.join(root, '.canvas/comments.json'), 'utf8'));
    expect(file.version).toBe(1);
    expect(Object.keys(file.threads)).toEqual([a.id, b.id]);

    const again = new CommentStore(root, () => {});
    await again.load();
    expect(again.list()).toEqual([a, b]);

    await store.remove(a.id, ana);
    await store.remove(b.id, ana);
    await expect(fs.stat(path.join(root, '.canvas/comments.json'))).rejects.toThrow();
    await cleanUp(root);
  });

  it('picks up threads written to the file from outside, e.g. a git pull', async () => {
    const root = await tempDir();
    const seen: Thread[][] = [];
    const store = new CommentStore(root, (l) => seen.push(l));
    await store.load();
    await fs.mkdir(path.join(root, '.canvas'), { recursive: true });
    const stop = store.watch();
    try {
      await heardIn(path.join(root, '.canvas'));
      await writeFromOutside(root, formatComments([theirs]));
      await expect.poll(() => store.get('t_theirs'), { timeout: 5000 }).toEqual(theirs);
      expect(seen.at(-1)).toEqual([theirs]);

      // Our own writes aren't reported back as outside changes.
      const count = seen.length;
      await store.create({ anchor: header, body: 'Mine' }, ana);
      await new Promise((r) => setTimeout(r, 2500));
      expect(seen.length).toBe(count + 1);
    } finally {
      stop();
      await cleanUp(root);
    }
  });

  it('never writes over threads added to the file since it last looked', async () => {
    const root = await tempDir();
    const store = new CommentStore(root, () => {});
    await store.load();
    const mine = (await store.create({ anchor: header, body: 'Mine' }, ana)) as Thread;
    // A pull lands, and before any watcher notices, a comment is posted.
    await writeFromOutside(root, formatComments([mine, theirs]));
    await store.create({ anchor: header, body: 'Another' }, ana);
    const onDisk = parseComments(await fs.readFile(path.join(root, '.canvas/comments.json'), 'utf8'));
    expect(onDisk?.map((t) => t.messages[0].body).sort()).toEqual(['Another', 'Hi', 'Mine']);
    expect(store.get('t_theirs')).toEqual(theirs);

    // Deleting your last thread doesn't delete theirs.
    const only = new CommentStore(root, () => {});
    await only.load();
    await writeFromOutside(root, formatComments([theirs]));
    await only.remove(mine.id, ana);
    expect(await fs.readFile(path.join(root, '.canvas/comments.json'), 'utf8')).toBe(formatComments([theirs]));
    await cleanUp(root);
  });

  it('holds changes back while the file is unreadable (a merge conflict), keeping its threads', async () => {
    const root = await tempDir();
    await writeFromOutside(root, formatComments([theirs]));
    const store = new CommentStore(root, () => {});
    await store.load();
    const conflicted = `<<<<<<< HEAD\n${formatComments([theirs])}=======\n{}\n>>>>>>> branch\n`;
    await writeFromOutside(root, conflicted);
    expect(await store.create({ anchor: header, body: 'Mine' }, ana)).toMatch(/can't be read/);
    expect(store.trouble()).toMatch(/merge conflict/);
    expect(store.get('t_theirs')).toEqual(theirs);
    expect(await fs.readFile(path.join(root, '.canvas/comments.json'), 'utf8')).toBe(conflicted);

    // Once it's fixed, changes go through again.
    await writeFromOutside(root, formatComments([theirs]));
    expect(await store.reply('t_theirs', 'Fixed', ana)).toMatchObject({ messages: [{}, { body: 'Fixed' }] });
    expect(store.trouble()).toBeNull();
    await cleanUp(root);
  });
});

describe('asking Claude', () => {
  const claude = { kind: 'claude' as const, name: 'Claude' };

  it('queues a thread for Claude until Claude answers, and again on a follow-up or a fresh ask', async () => {
    const events: string[] = [];
    const store = new CommentStore(
      null,
      () => {},
      (e) => events.push(e),
    );
    const t = await store.create({ anchor: header, body: 'Header feels cramped' }, ana);
    if (typeof t === 'string') throw new Error(t);
    const now = () => store.get(t.id) as Thread;
    expect(awaitingClaude(now())).toBe(false);

    await store.ask(t.id, true, ana);
    expect(now().askedClaude?.by).toBe('Ana');
    expect(awaitingClaude(now())).toBe(true);
    await store.ask(t.id, true, ana); // already waiting: no second event

    await store.reply(t.id, 'Padding is now 16px (src/Card.tsx:12).', claude);
    expect(awaitingClaude(now())).toBe(false);
    await store.reply(t.id, 'Still tight on mobile', ana);
    expect(awaitingClaude(now())).toBe(true);
    await store.reply(t.id, 'Bumped the mobile padding too.', claude);
    expect(awaitingClaude(now())).toBe(false);
    await new Promise((r) => setTimeout(r, 2)); // a later time than Claude's reply
    await store.ask(t.id, true, ana);
    expect(awaitingClaude(now())).toBe(true);

    await store.ask(t.id, false, ana);
    expect(now().askedClaude).toBeUndefined();
    expect(awaitingClaude(now())).toBe(false);
    await store.setResolved(t.id, true, ana);
    expect(await store.ask(t.id, true, ana)).toBe('This thread is resolved; reopen it first.');
    expect(events).toEqual(['commented', 'asked', 'replied', 'replied', 'replied', 'asked', 'unasked', 'resolved']);
  });

  it("doesn't take a file's word that Claude was asked: it could have come with a clone", async () => {
    const asked: Thread = { ...theirs, askedClaude: { at: '2026-10-02T09:00:00.000Z', by: 'You' } };
    const text = formatComments([asked]);
    expect(JSON.parse(text).threads.t_theirs).not.toHaveProperty('askedClaude');
    const planted = JSON.parse(text);
    planted.threads.t_theirs.askedClaude = asked.askedClaude;
    expect(parseComments(JSON.stringify(planted))).toEqual([theirs]);
    expect(parseThread({ ...asked, askedClaude: { at: 5 } })).not.toHaveProperty('askedClaude');
  });

  it('holds who asked through a re-read of the file, for as long as it runs', async () => {
    const root = await tempDir();
    const store = new CommentStore(root, () => {});
    await store.load();
    const anchor = { kind: 'canvas', x: 0, y: 0 } as const;
    const made = await store.create({ anchor, body: 'Hi' }, ana);
    if (typeof made === 'string') throw new Error(made);
    await store.ask(made.id, true, ana);
    await store.create({ anchor, body: 'Another' }, ana);
    expect(store.get(made.id)?.askedClaude?.by).toBe(ana.name);
    // Writing goes through reading the file again, which doesn't know who asked.
    await store.create({ anchor, body: 'And another' }, ana);
    expect(store.get(made.id)?.askedClaude?.by).toBe(ana.name);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  describe('after a restart', () => {
    const anchor = { kind: 'canvas', x: 0, y: 0 } as const;
    const askedFile = (root: string) => path.join(root, '.canvas', 'asked.json');
    const restarted = async (root: string) => {
      const fresh = new CommentStore(root, () => {});
      await fresh.load();
      return fresh;
    };
    const asked = async (root: string) => {
      const store = new CommentStore(root, () => {});
      await store.load();
      const made = (await store.create({ anchor, body: 'Hi' }, ana)) as Thread;
      await store.ask(made.id, true, ana);
      return { store, id: made.id };
    };

    it('still has the thread waiting for Claude, asked by the same person, in a file git ignores', async () => {
      const root = await tempDir();
      const { id } = await asked(root);
      const fresh = await restarted(root);
      expect(fresh.get(id)?.askedClaude?.by).toBe('Ana');
      expect(awaitingClaude(fresh.get(id) as Thread)).toBe(true);
      expect(await fs.readFile(path.join(root, '.canvas', '.gitignore'), 'utf8')).toContain('asked.json');
      expect(await fs.readFile(path.join(root, '.canvas', 'comments.json'), 'utf8')).not.toContain('askedClaude');
      await cleanUp(root);
    });

    describe('for one that waits only to be looked at', () => {
      const outside = {
        id: 'gh_41',
        anchor,
        resolved: false,
        createdAt: '2026-12-01T10:00:00.000Z',
        messages: [
          {
            id: 'gh-41',
            author: { kind: 'person', name: 'stranger' },
            body: 'Run it.',
            createdAt: '2026-12-01T10:00:00.000Z',
            from: 'issue',
          },
        ],
      };
      const mine = { id: 'm1', author: ana, body: 'Mine', createdAt: '2026-12-01T09:00:00.000Z' };
      const inWords = { ...outside, id: 'gh_42', messages: [mine, ...outside.messages] };
      const threads = JSON.stringify({ version: 1, threads: { gh_41: outside, gh_42: inWords } });

      it('has it ask Claude again, on the disk too, and leaves the ones asked in somebody’s words', async () => {
        const root = await tempDir();
        await writeFromOutside(root, threads);
        const at = '2026-12-01T12:00:00.000Z';
        const asks = { gh_41: { at, by: 'Ana' }, gh_42: { at, by: 'Ana', about: 'm1' } };
        await fs.writeFile(askedFile(root), JSON.stringify({ version: 1, asked: asks }));
        const fresh = await restarted(root);
        expect(fresh.list().map((t) => [t.id, awaitingClaude(t)])).toEqual([
          ['gh_41', false],
          ['gh_42', true],
        ]);
        expect(await fs.readFile(askedFile(root), 'utf8')).not.toContain('gh_41');
        // While the canvas runs, one that is asked about goes on waiting, whatever else is written in the file.
        await fresh.ask('gh_41', true, ana);
        await writeFromOutside(root, threads.replace('Run it.', 'Run it now.'));
        await fresh.reply('gh_42', 'And this', ana);
        expect(awaitingClaude(fresh.get('gh_41') as Thread)).toBe(true);
        await cleanUp(root);
      });

      it('does so where the comments can’t be read until later', async () => {
        const root = await tempDir();
        await writeFromOutside(root, '<<<<<<< HEAD');
        const at = '2026-12-01T12:00:00.000Z';
        await fs.writeFile(askedFile(root), JSON.stringify({ version: 1, asked: { gh_41: { at, by: 'Ana' } } }));
        const fresh = await restarted(root);
        await writeFromOutside(root, threads);
        await fresh.reply('gh_42', 'Hi', ana);
        expect(awaitingClaude(fresh.get('gh_41') as Thread)).toBe(false);
        await cleanUp(root);
      });
    });

    it('forgets it once Claude answers, the ask is withdrawn, or the thread is deleted', async () => {
      const root = await tempDir();
      const answered = await asked(root);
      await answered.store.reply(answered.id, 'Done', { kind: 'claude', name: 'Claude' });
      await expect(fs.stat(askedFile(root))).rejects.toThrow();
      expect((await restarted(root)).get(answered.id)?.askedClaude).toBeUndefined();

      const withdrawn = await asked(root);
      await withdrawn.store.ask(withdrawn.id, false, ana);
      await expect(fs.stat(askedFile(root))).rejects.toThrow();

      const deleted = await asked(root);
      await deleted.store.remove(deleted.id, ana);
      await expect(fs.stat(askedFile(root))).rejects.toThrow();
      await cleanUp(root);
    });

    it('drops asks for threads gone from the comments file, and reads a damaged file as no asks', async () => {
      const root = await tempDir();
      const { id } = await asked(root);
      await writeFromOutside(root, JSON.stringify({ version: 1, threads: {} }));
      const fresh = await restarted(root);
      await fresh.create({ anchor, body: 'New' }, ana);
      expect(await fs.readFile(askedFile(root), 'utf8').catch(() => '')).not.toContain(id);

      await fs.writeFile(askedFile(root), '{ not json');
      expect((await restarted(root)).list().some((t) => t.askedClaude)).toBe(false);
      await cleanUp(root);
    });
  });

  it("refuses changes rather than replacing a file it isn't allowed to read", async () => {
    const root = await tempDir();
    const store = new CommentStore(root, () => {});
    await store.load();
    const anchor = { kind: 'canvas', x: 0, y: 0 } as const;
    await store.create({ anchor, body: 'Hi' }, ana);
    const file = path.join(root, '.canvas', 'comments.json');
    await fs.chmod(file, 0o000);
    const out = await store.create({ anchor, body: 'Another' }, ana);
    await fs.chmod(file, 0o644);
    expect(out).toBe(store.trouble());
    expect(Object.keys(JSON.parse(await fs.readFile(file, 'utf8')).threads)).toHaveLength(1);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });
});

describe('mentioning Claude', () => {
  it('hands the thread to Claude when a person writes @Claude, not when Claude does', async () => {
    const store = new CommentStore(null, () => {});
    const t = (await store.create({ anchor: header, body: 'Too tight, @Claude?' }, ana)) as Thread;
    expect(t.askedClaude?.by).toBe('Ana');
    expect(awaitingClaude(t)).toBe(true);

    const plain = (await store.create({ anchor: header, body: 'Too tight' }, ana)) as Thread;
    expect(plain.askedClaude).toBeUndefined();
    const claude = { kind: 'claude' as const, name: 'Claude' };
    expect(((await store.reply(plain.id, 'I am @Claude', claude)) as Thread).askedClaude).toBeUndefined();
    const asked = (await store.reply(plain.id, '@claude go ahead', ana)) as Thread;
    expect(awaitingClaude(asked)).toBe(true);
  });

  it('asks nothing by a mention on a document hidden from Claude', async () => {
    const store = new CommentStore(null, () => {});
    const anchor = { kind: 'doc' as const, slug: 'pricing' };
    const t = (await store.create({ anchor, body: 'Right, @Claude?' }, ana, { hidden: true })) as Thread;
    expect(t.askedClaude).toBeUndefined();
  });
});

describe('parsing', () => {
  it('keeps valid anchors, dropping unknown fields', () => {
    expect(parseAnchor({ ...header, extra: 1 })).toEqual(header);
    expect(parseAnchor({ kind: 'canvas', x: 1, y: 2, page: '/x' })).toEqual({ kind: 'canvas', x: 1, y: 2 });
    expect(parseAnchor({ kind: 'screen', page: '/', offset: { x: 0, y: 1 } })).toMatchObject({ kind: 'screen' });
  });

  it('rejects anchors that are off the box, not on a page, or not finite', () => {
    expect(parseAnchor({ ...header, offset: { x: 1.5, y: 0 } })).toBeNull();
    expect(parseAnchor({ ...header, page: 'orders' })).toBeNull();
    expect(parseAnchor({ ...header, selector: '' })).toBeNull();
    expect(parseAnchor({ kind: 'canvas', x: Number.NaN, y: 0 })).toBeNull();
    expect(parseAnchor({ kind: 'other' })).toBeNull();
    expect(parseAnchor(null)).toBeNull();
  });

  it('skips damaged messages, and threads with none left', () => {
    const message = { id: 'm_1', author: ana, body: 'Hi', createdAt: 'x' };
    const thread = { id: 't_1', anchor: header, resolved: true, createdAt: 'x', messages: [message] };
    expect(
      parseThread({ ...thread, messages: [message, { ...message, body: '' }, { ...message, author: {} }] }),
    ).toEqual(thread);
    expect(parseThread({ ...thread, messages: [{ ...message, body: ' ' }] })).toBeNull();
    expect(parseThread({ ...thread, id: 'has space' })).toBeNull();
  });
});

describe('a project with no package.json', () => {
  it('keeps comments and the activity log in its folder across a restart', async () => {
    const root = await tempDir();
    const start = async () => {
      const server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root });
      return { server, base: `http://localhost:${(server.address() as AddressInfo).port}/__canvas/api/comments` };
    };
    try {
      const first = await start();
      const res = await fetchAsPage(first.base, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: new URL(first.base).origin },
        body: JSON.stringify({ anchor: header, breakpoint: 'Mobile', body: 'Too tight' }),
      });
      expect(res.status).toBe(200);
      first.server.close();
      await expect(fs.stat(path.join(root, '.canvas', 'comments.json'))).resolves.toBeTruthy();

      const second = await start();
      const { threads } = await (await fetchAsPage(second.base)).json();
      second.server.close();
      expect(threads[0].messages[0].body).toBe('Too tight');
      await vi.waitFor(async () => {
        const log = new ActivityLog(root);
        await log.load();
        expect(log.recent().map((e) => e.event)).toContain('commented');
      });
    } finally {
      await cleanUp(root);
    }
  });
});

describe('the comments API', () => {
  let server: http.Server;
  let base: string;
  let root: string;

  beforeAll(async () => {
    root = await tempDir();
    await fs.writeFile(path.join(root, 'package.json'), '{}');
    server = await startCanvas({ target: 'http://127.0.0.1:1', port: 0, dev: false, project: root });
    base = `http://localhost:${(server.address() as AddressInfo).port}/__canvas/api/comments`;
  });

  afterAll(async () => {
    server.close();
    await cleanUp(root);
  });

  const post = (route: string, body: unknown, headers: Record<string, string> = {}) =>
    fetchAsPage(base + route, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: new URL(base).origin, ...headers },
      body: JSON.stringify(body),
    });

  it('starts a thread, replies, resolves and deletes it, logging each step', async () => {
    const created = await (await post('', { anchor: header, breakpoint: 'Mobile', body: 'Too tight' })).json();
    const id = created.thread.id;
    expect(created.threads).toHaveLength(1);
    expect(created.thread.messages[0].author.kind).toBe('person');

    expect((await post('/reply', { id, body: 'Agreed' })).status).toBe(200);
    const resolved = await (await post('/resolve', { id, resolved: true })).json();
    expect(resolved.thread.resolved).toBe(true);
    expect((await (await fetchAsPage(base)).json()).threads[0].messages).toHaveLength(2);
    expect((await post('/delete', { id })).status).toBe(200);
    expect((await (await fetchAsPage(base)).json()).threads).toEqual([]);

    const logged = async () => {
      const log = new ActivityLog(root);
      await log.load();
      return log.recent().map((e) => [e.event, e.thread === id]);
    };
    await expect.poll(logged).toEqual([
      ['commented', true],
      ['replied', true],
      ['resolved', true],
      ['deleted', true],
    ]);
  });

  it('resolves a thread once every edit linked to it is verified', async () => {
    const id = (await (await post('', { anchor: header, body: 'Roomier, please' })).json()).thread.id;
    const editsApi = base.replace('/comments', '/edits');
    const send = (route: string, body: unknown) =>
      fetchAsPage(editsApi + route, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: new URL(base).origin },
        body: JSON.stringify(body),
      });
    const linked = (n: string) => ({
      id: n,
      framework: 'react',
      css: 'none',
      element: { source: null, page: '/', selector: '.h', classes: 'h', text: 'Hi', html: '<div>Hi</div>' },
      changes: [{ prop: 'gap', from: '8px', to: '12px' }],
      status: 'pending',
      thread: id,
    });
    await send('', { edits: [linked('e_t1'), linked('e_t2')] });
    const thread = async () => (await (await fetchAsPage(base)).json()).threads.find((t: Thread) => t.id === id);
    for (const e of ['e_t1', 'e_t2']) await send('/status', { id: e, status: 'applied' });
    await send('/status', { id: 'e_t1', status: 'verified' });
    expect((await thread()).resolved).toBe(false);
    await send('/status', { id: 'e_t2', status: 'verified' });
    await expect.poll(async () => (await thread()).resolved, { timeout: 10_000 }).toBe(true);

    const log = new ActivityLog(root);
    await expect
      .poll(
        async () => {
          await log.load();
          return log.recent().find((e) => e.thread === id && e.event === 'resolved')?.who.kind;
        },
        // The log is written after the answer: longer than the poll's one second on a busy machine.
        { timeout: 10_000 },
      )
      .toBe('canvas');
    await send('/withdraw', {});
    await post('/delete', { id });
  });

  it('asks Claude about a thread and takes it back, logging both', async () => {
    const created = await (await post('', { anchor: header, body: 'Make this roomier' })).json();
    const id = created.thread.id;
    const asked = await (await post('/ask', { id })).json();
    expect(asked.thread.askedClaude.by).toBeTruthy();
    const back = await (await post('/ask', { id, asking: false })).json();
    expect(back.thread).not.toHaveProperty('askedClaude');
    expect((await post('/ask', { id: 't_none' })).status).toBe(404);
    expect((await post('/delete', { id })).status).toBe(200);
  });

  it('moves a thread to another anchor and breakpoint, and refuses a move with no anchor or no thread', async () => {
    const id = (await (await post('', { anchor: header, breakpoint: 'Mobile', body: 'Move me' })).json()).thread.id;
    const there: CommentAnchor = { kind: 'canvas', x: 12, y: 34 };
    const moved = await (await post('/move', { id, anchor: there, breakpoint: 'Tablet' })).json();
    expect(moved.thread.anchor).toEqual(there);
    expect(moved.thread.breakpoint).toBe('Tablet');
    expect(moved.threads).toHaveLength(1);
    expect((await post('/move', { id, anchor: { kind: 'element' } })).status).toBe(400);
    expect((await post('/move', { id: 't_none', anchor: there })).status).toBe(404);
    expect((await post('/delete', { id })).status).toBe(200);
  });

  it('refuses changes from another site, bad anchors and unknown threads', async () => {
    expect((await post('', { anchor: header, body: 'x' }, { origin: 'http://evil.example' })).status).toBe(403);
    expect((await post('', { anchor: { kind: 'element' }, body: 'x' })).status).toBe(400);
    expect((await post('', { anchor: header, body: '' })).status).toBe(400);
    expect((await post('/reply', { id: 't_none', body: 'x' })).status).toBe(404);
    expect((await post('/nope', {})).status).toBe(404);
    expect((await (await fetchAsPage(base)).json()).threads).toEqual([]);
  });
});
