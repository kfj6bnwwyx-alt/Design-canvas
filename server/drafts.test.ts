import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { heardIn } from '../scripts/heardIn.ts';
import { DraftFiles, draftCsp, type PromoteDeps, pageServed, promoteDraft, serveDraft } from './drafts.ts';

let root: string;
let drafts: DraftFiles;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-drafts-'));
  drafts = new DraftFiles(root);
});

afterEach(() => fs.rm(root, { recursive: true, force: true }));

describe('DraftFiles', () => {
  it('writes nothing until there is a draft', async () => {
    expect(await drafts.list()).toEqual([]);
    expect(await drafts.read('checkout')).toBeNull();
    await expect(fs.access(path.join(root, '.canvas'))).rejects.toThrow();
  });

  it('keeps drafts in .canvas/drafts, and replaces one of the same name', async () => {
    expect(await drafts.write('checkout', '<p>one</p>')).toBe('.canvas/drafts/checkout.html');
    await drafts.write('checkout', '<p>two</p>');
    expect(await drafts.read('checkout')).toBe('<p>two</p>');
    expect(await drafts.list()).toEqual(['checkout']);
    expect(await drafts.setAside('checkout')).toBe('.canvas/drafts/.removed/checkout.html');
    expect(await drafts.list()).toEqual([]);
  });

  it('keeps a removed screen’s file before drawing over it, and leaves a shown or linked one', async () => {
    await drafts.write('landing', '<a href="/__canvas-draft/thanks">x</a>');
    await drafts.write('thanks', '<p>one</p>');
    await drafts.write('pricing', '<p>one</p>');
    const shown = ['/__canvas-draft/landing', '/shop'];
    expect(await drafts.keepUnshown('landing', '<p>two</p>', shown)).toBeNull();
    expect(await drafts.keepUnshown('thanks', '<p>two</p>', shown)).toBeNull();
    expect(await drafts.keepUnshown('pricing', '<p>one</p>', shown)).toBeNull();
    expect(await drafts.keepUnshown('new', '<p>one</p>', shown)).toBeNull();
    expect(await drafts.keepUnshown('pricing', '<p>two</p>', shown)).toBe('.canvas/drafts/.removed/pricing.html');
    await drafts.write('pricing', '<p>two</p>');
    expect(await drafts.keepUnshown('pricing', '<p>three</p>', shown)).toBe('.canvas/drafts/.removed/pricing-2.html');
  });

  it('gives each blank draft its own name, and escapes what it shows', async () => {
    expect(await drafts.createBlank()).toEqual({ slug: 'new-draft', name: 'New draft' });
    expect(await drafts.createBlank()).toEqual({ slug: 'new-draft-2', name: 'New draft 2' });
    const { slug } = await drafts.createBlank('<b>Plans</b>');
    expect(await drafts.read(slug)).toContain('&#60;b&#62;Plans');
  });

  it('gives drafts made at the same moment each a name of their own', async () => {
    const made = await Promise.all([1, 2, 3, 4].map(() => drafts.createBlank()));
    expect(new Set(made.map((d) => d.slug)).size).toBe(4);
    expect((await drafts.list()).sort()).toEqual(made.map((d) => d.slug).sort());
  });
});

describe('DraftFiles.watch', () => {
  const folder = () => path.join(root, '.canvas', 'drafts');

  it('hears a draft written by anything else, once for a burst, and not what it wrote itself', async () => {
    await drafts.write('plan', 'one');
    await drafts.write('other', 'one');
    const heard: string[][] = [];
    const stop = drafts.watch((slugs) => heard.push(slugs), 250);
    try {
      await heardIn(folder());
      // Its own writes are no news.
      await drafts.write('plan', 'two');
      await new Promise((r) => setTimeout(r, 700));
      expect(heard).toEqual([]);

      // A script writing the file twice, and another beside it, is one announcement.
      await fs.writeFile(path.join(folder(), 'plan.html'), 'three');
      await fs.writeFile(path.join(folder(), 'plan.html'), 'four');
      await fs.writeFile(path.join(folder(), 'fresh.html'), 'new');
      await vi.waitFor(() => expect(heard.flat().sort()).toEqual(['fresh', 'plan']), { timeout: 5000 });
      expect(heard).toHaveLength(1);

      // Written again with what it already says: nothing changed.
      await fs.writeFile(path.join(folder(), 'plan.html'), 'four');
      await new Promise((r) => setTimeout(r, 700));
      expect(heard).toHaveLength(1);
    } finally {
      stop();
    }
  });

  it('ignores what is set aside, and stops when told', async () => {
    await drafts.write('plan', 'one');
    const heard: string[][] = [];
    const stop = drafts.watch((slugs) => heard.push(slugs), 250);
    await heardIn(folder());
    await fs.mkdir(path.join(folder(), '.removed'));
    await fs.writeFile(path.join(folder(), '.removed', 'old.html'), 'x');
    await new Promise((r) => setTimeout(r, 700));
    expect(heard).toEqual([]);
    stop();
    await fs.writeFile(path.join(folder(), 'plan.html'), 'two');
    await new Promise((r) => setTimeout(r, 700));
    expect(heard).toEqual([]);
  });
});

describe('promoteDraft', () => {
  const deps = (over: Partial<PromoteDeps> = {}) => {
    const calls: string[] = [];
    const all: PromoteDeps = {
      drafts,
      pageServed: async () => true,
      moveThreads: async (from, to) => void calls.push(`threads ${from} ${to}`),
      swapPage: async (from, to) => {
        calls.push(`swap ${from} ${to}`);
        return null;
      },
      ...over,
    };
    return { all, calls };
  };
  const removed = () => fs.readdir(path.join(root, '.canvas', 'drafts', '.removed')).catch(() => []);

  it('has the board swap the page, then moves the threads, then moves the draft aside, never deleting it', async () => {
    await drafts.write('checkout', '<p>hi</p>');
    const { all, calls } = deps();
    const kept = '.canvas/drafts/.removed/checkout.html';
    expect(await promoteDraft(all, 'checkout', '/checkout')).toEqual({ kept });
    expect(calls).toEqual(['swap /__canvas-draft/checkout /checkout', 'threads /__canvas-draft/checkout /checkout']);
    expect(await drafts.list()).toEqual([]);
    expect(await fs.readFile(path.join(root, kept), 'utf8')).toBe('<p>hi</p>');
  });

  it('keeps every draft of a name that is promoted more than once', async () => {
    for (const text of ['one', 'two']) {
      await drafts.write('checkout', text);
      await promoteDraft(deps().all, 'checkout', '/checkout');
    }
    expect((await removed()).sort()).toEqual(['checkout-2.html', 'checkout.html']);
  });

  it('changes nothing when it can not be done, a board that never answers included', async () => {
    await drafts.write('checkout', '<p>hi</p>');
    for (const over of [{ swapPage: async () => 'no board answered' }, { pageServed: async () => false }]) {
      const { all, calls } = deps(over);
      expect(await promoteDraft(all, 'checkout', '/checkout')).toHaveProperty('why');
      expect(calls).toEqual([]);
    }
    expect(await promoteDraft(deps().all, 'nothing', '/checkout')).toEqual({
      why: expect.stringContaining('no draft'),
    });
    expect(await drafts.list()).toEqual(['checkout']);
    expect(await removed()).toEqual([]);
  });

  it('keeps the draft where it is when its threads can’t be moved, says what was done, and finishes when asked again', async () => {
    await drafts.write('checkout', '<p>hi</p>');
    const moveThreads = async () => {
      throw new Error('comments.json has conflict markers');
    };
    const { why } = (await promoteDraft(deps({ moveThreads }).all, 'checkout', '/checkout')) as { why: string };
    expect(why).toContain('comments.json has conflict markers');
    expect(why).toContain('now show /checkout');
    expect(why).toContain('promote_draft again');
    expect(await drafts.list()).toEqual(['checkout']);
    expect(await promoteDraft(deps().all, 'checkout', '/checkout')).toHaveProperty('kept');
  });

  it('says so when the draft’s file can’t be moved aside, which leaves it where it is', async () => {
    await drafts.write('checkout', '<p>hi</p>');
    await fs.symlink(os.tmpdir(), path.join(root, '.canvas', 'drafts', '.removed'));
    expect(await promoteDraft(deps().all, 'checkout', '/checkout')).toEqual({
      why: expect.stringContaining('now show /checkout'),
    });
    expect(await drafts.list()).toEqual(['checkout']);
  });
});

describe('a project that links its way out of .canvas/drafts', () => {
  it("doesn't serve the file a link points to, or write through a linked folder", async () => {
    await fs.writeFile(path.join(root, '.env'), 'SECRET=1');
    await drafts.write('real', '<p>real</p>');
    await fs.symlink('../../.env', path.join(root, '.canvas', 'drafts', 'leak.html'));
    expect(await drafts.read('leak')).toBeNull();

    await fs.rm(path.join(root, '.canvas', 'drafts'), { recursive: true });
    await fs.mkdir(path.join(root, 'elsewhere'));
    await fs.symlink('../elsewhere', path.join(root, '.canvas', 'drafts'));
    await expect(drafts.write('owned', '<p>x</p>')).rejects.toThrow('is a link');
    expect(await fs.readdir(path.join(root, 'elsewhere'))).toEqual([]);
  });
});

describe('serveDraft', () => {
  it('shows that a draft is too large rather than reading it, and that the canvas is still there', async () => {
    await drafts.write('huge', 'x');
    await fs.truncate(path.join(root, '.canvas', 'drafts', 'huge.html'), 9 * 1024 * 1024);
    await drafts.write('plan', '<!doctype html><p>Plan</p>');
    const answer = async (url: string) => {
      const out = { status: 0, body: '' };
      const res = {
        writeHead: (status: number) => {
          out.status = status;
          return res;
        },
        end: (body: string) => {
          out.body = body;
          return res;
        },
      };
      await serveDraft(drafts, url, res as never, 'http://localhost:1');
      return out;
    };
    expect(await answer('/__canvas-draft/huge')).toMatchObject({
      status: 413,
      body: expect.stringContaining('too large'),
    });
    expect((await answer('/__canvas-draft/plan')).status).toBe(200);
    expect((await answer('/__canvas-draft/gone')).status).toBe(404);
  });

  it('says not to sniff it or look up addresses in it', async () => {
    await drafts.write('plan', '<!doctype html><p>Plan</p>');
    const heard: Record<string, unknown> = {};
    const res = {
      writeHead: (_status: number, headers: Record<string, unknown>) => {
        Object.assign(heard, headers);
        return res;
      },
      end: () => res,
    };
    await serveDraft(drafts, '/__canvas-draft/plan', res as never, 'http://localhost:1');
    expect(heard['x-content-type-options']).toBe('nosniff');
    expect(heard['x-dns-prefetch-control']).toBe('off');
  });
});

describe('draftCsp', () => {
  const APP = 'http://localhost:1';
  const csp = draftCsp(APP);
  const directive = (name: string) => csp.split('; ').find((d) => d.startsWith(`${name} `)) ?? '';

  it('runs nothing but what this origin serves, which is the inspector', () => {
    expect(directive('script-src')).toBe("script-src 'self'");
  });

  it('stops a new window taking data elsewhere', () => {
    expect(directive('sandbox')).toBe('sandbox allow-scripts allow-same-origin');
  });

  it('keeps everything on its own origin, fetching included', () => {
    expect(directive('default-src')).toBe("default-src 'self' data: blob:");
    expect(directive('connect-src')).toBe('');
    expect(directive('frame-src')).toBe("frame-src 'none'");
    expect(directive('form-action')).toBe("form-action 'none'");
    expect(directive('object-src')).toBe("object-src 'none'");
  });

  it("lets a draft load the app's look, and fonts, and nothing from anywhere else", () => {
    for (const name of ['style-src', 'font-src', 'img-src']) expect(directive(name)).toContain(APP);
    const others = (csp.match(/https?:\/\/[^\s;]+/g) ?? []).filter((u) => u !== APP);
    expect(new Set(others)).toEqual(new Set(['https://fonts.googleapis.com', 'https://fonts.gstatic.com']));
  });
});

describe('pageServed', () => {
  const serve = (status: number, headers: Record<string, string> = {}) =>
    new Promise<http.Server>((resolve) => {
      const server = http.createServer((_req, res) => {
        res.writeHead(status, headers);
        res.end();
      });
      server.listen(0, '127.0.0.1', () => resolve(server));
    });
  const urlOf = (server: http.Server) => new URL(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);

  it('asks only the app, whatever the path says', async () => {
    let asked = 0;
    const elsewhere = http.createServer((_req, res) => {
      asked++;
      res.end();
    });
    await new Promise<void>((resolve) => elsewhere.listen(0, '127.0.0.1', resolve));
    const app = await serve(200);
    const host = urlOf(elsewhere).host;
    expect(await pageServed(urlOf(app), `/\\${host}/?d=secret`)).toBe(false);
    expect(await pageServed(urlOf(app), `//${host}/`)).toBe(false);
    expect(asked).toBe(0);
    app.close();
    elsewhere.close();
  });

  it('takes a redirect as an answer, without following it off the app', async () => {
    let asked = 0;
    const elsewhere = http.createServer((_req, res) => {
      asked++;
      res.end();
    });
    await new Promise<void>((resolve) => elsewhere.listen(0, '127.0.0.1', resolve));
    const app = await serve(302, { location: urlOf(elsewhere).href });
    expect(await pageServed(urlOf(app), '/old')).toBe(true);
    expect(asked).toBe(0);
    app.close();
    elsewhere.close();
  });

  it('takes an error as no answer', async () => {
    const app = await serve(404);
    expect(await pageServed(urlOf(app), '/nope')).toBe(false);
    app.close();
  });
});
