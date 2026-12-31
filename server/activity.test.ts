import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Thread } from '../src/shared/comment.ts';
import type { Edit } from '../src/shared/edit.ts';
import { ActivityLog, CANVAS, CLAUDE } from './activity.ts';
import { EditStore } from './edits.ts';

const edit = (id: string, page = '/'): Edit => ({
  id,
  framework: 'react',
  css: 'tailwind',
  element: { source: null, page, selector: '.h', classes: 'py-3', text: 'Recent orders', html: '<div>' },
  changes: [{ prop: 'padding-top', from: 'py-3', to: 'pt-4' }],
  status: 'pending',
});
const ana = { kind: 'person' as const, name: 'Ana' };

describe('ActivityLog', () => {
  it('keeps what the element was recorded under, across a restart too', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-activity-'));
    const log = new ActivityLog(root);
    const element = { ...(edit('e1').element as NonNullable<Edit['element']>), leftOut: ['.who'] };
    log.record('sent', { ...edit('e1'), element } as Edit, ana);
    const anchor = { kind: 'element', offset: { x: 0, y: 0 }, ...element };
    log.recordThread('commented', { id: 't1', anchor } as unknown as Thread, ana, 'Hm');
    log.record('sent', edit('e2'), ana);
    expect(log.recent().map((e) => e.leftOut)).toEqual([['.who'], ['.who'], undefined]);
    await vi.waitFor(async () => {
      const again = new ActivityLog(root);
      await again.load();
      expect(again.recent().map((e) => e.leftOut)).toEqual([['.who'], ['.who'], undefined]);
    });
    await fs.rm(root, { recursive: true, force: true });
  });

  it('records which agent a thread was handed to, for asking and taking it back only', () => {
    const log = new ActivityLog(null);
    const thread = { id: 't1', anchor: { kind: 'canvas' } } as unknown as Thread;
    log.recordThread('asked', thread, ana, undefined, 'Codex');
    log.recordThread('unasked', thread, ana, undefined, 'Codex');
    log.recordThread('replied', thread, ana, 'hi', 'Codex');
    expect(log.recent().map((e) => [e.event, e.agent])).toEqual([
      ['asked', 'Codex'],
      ['unasked', 'Codex'],
      ['replied', undefined],
    ]);
  });

  it('records who signed a screen off as ready for dev, and who took it back', () => {
    const log = new ActivityLog(null);
    log.recordScreen('ready', { id: 'f1', name: 'Checkout', page: '/checkout' }, ana);
    log.recordScreen('unready', { id: 'f1', name: 'Checkout', page: '/checkout' }, ana);
    expect(log.recent().map((e) => [e.event, e.who.name, e.screen, e.text, e.page])).toEqual([
      ['ready', 'Ana', 'f1', 'Checkout', '/checkout'],
      ['unready', 'Ana', 'f1', 'Checkout', '/checkout'],
    ]);
    expect(log.recent(100, '/other')).toEqual([]);
  });

  it('appends events to .canvas/activity.jsonl and reads them back after a restart', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-activity-'));
    const log = new ActivityLog(root);
    log.record('sent', edit('e_1'), ana);
    log.record('applied', edit('e_1'), CLAUDE, 'src/Card.tsx:4');
    await log.flushed();
    const lines = (await fs.readFile(path.join(root, '.canvas/activity.jsonl'), 'utf8')).trim().split('\n');
    expect(lines.map((l) => JSON.parse(l).event)).toEqual(['sent', 'applied']);
    expect(JSON.parse(lines[1])).toMatchObject({
      who: CLAUDE,
      detail: 'src/Card.tsx:4',
      changes: 'padding-top py-3 → pt-4',
    });

    const again = new ActivityLog(root);
    await again.load();
    expect(again.recent().map((e) => e.event)).toEqual(['sent', 'applied']);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('moves a very long file aside when it starts', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-activity-'));
    await fs.mkdir(path.join(root, '.canvas'));
    const file = path.join(root, '.canvas', 'activity.jsonl');
    await fs.writeFile(file, 'x'.repeat(5 * 1024 * 1024 + 1));
    await new ActivityLog(root).load();
    await expect(fs.access(file)).rejects.toThrow();
    await expect(fs.access(path.join(root, '.canvas', 'activity.old.jsonl'))).resolves.toBeUndefined();
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('reads only the newest events of a long file', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-activity-'));
    await fs.mkdir(path.join(root, '.canvas'));
    const line = (i: number) =>
      JSON.stringify({
        at: 'x',
        who: ana,
        event: 'sent',
        edit: `e_${i}`,
        page: '/',
        selector: '',
        text: '',
        changes: 'x'.repeat(900),
      });
    await fs.writeFile(
      path.join(root, '.canvas/activity.jsonl'),
      `${Array.from({ length: 2000 }, (_, i) => line(i)).join('\n')}\n`,
    );
    const log = new ActivityLog(root);
    await log.load();
    const ids = log.recent(500).map((e) => e.edit);
    expect(ids.at(-1)).toBe('e_1999');
    expect(ids.length).toBeGreaterThan(400);
    await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
  });

  it('filters by page, ignoring the #hash', () => {
    const log = new ActivityLog(null);
    log.record('sent', edit('e_1', '/orders#top'), ana);
    log.record('sent', edit('e_2', '/'), ana);
    expect(log.recent(100, '/orders').map((e) => e.edit)).toEqual(['e_1']);
  });
});

describe('EditStore events', () => {
  it('reports each change of state with who made it', () => {
    const seen: string[] = [];
    const store = new EditStore(
      null,
      () => {},
      (event, e, who) => seen.push(`${who.name} ${event} ${e.id}`),
    );
    store.send([edit('e_1'), edit('e_2')], ana);
    store.setStatus('e_1', 'applied', 'note', CLAUDE);
    store.setStatus('e_1', 'verified', undefined, CANVAS);
    store.remove(['e_2', 'e_9'], ana);
    expect(seen).toEqual([
      'Ana sent e_1',
      'Ana sent e_2',
      'Claude applied e_1',
      'Canvas verified e_1',
      'Ana withdrawn e_2',
    ]);
  });
});

describe('what the file can hold', () => {
  it("won't read through a link", async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-activity-'));
    await fs.mkdir(path.join(root, '.canvas'));
    const secret = path.join(root, 'secret.jsonl');
    const line = { at: 'x', who: ana, event: 'sent', page: '/', selector: '', text: 'secret', changes: '' };
    await fs.writeFile(secret, `${JSON.stringify(line)}\n`);
    await fs.symlink(secret, path.join(root, '.canvas', 'activity.jsonl'));
    const log = new ActivityLog(root);
    await log.load();
    expect(log.recent()).toEqual([]);
    await fs.rm(root, { recursive: true, force: true });
  });

  it('keeps only what reads as an event, so a stray line breaks nothing', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-activity-'));
    await fs.mkdir(path.join(root, '.canvas'));
    const good = { at: 'x', who: ana, event: 'sent', page: '/a', selector: '', text: '', changes: '' };
    const lines = ['not json', '{"event":"sent","at":"x"}', JSON.stringify({ ...good, page: 5 }), JSON.stringify(good)];
    await fs.writeFile(path.join(root, '.canvas', 'activity.jsonl'), `${lines.join('\n')}\n`);
    const log = new ActivityLog(root);
    await log.load();
    expect(log.recent(100, '/a')).toEqual([good]);
    expect(log.recent()).toHaveLength(1);
    await fs.rm(root, { recursive: true, force: true });
  });
});
