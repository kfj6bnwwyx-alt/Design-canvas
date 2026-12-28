import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TreeAsk, TreeRow } from '../shared/elementTree.ts';
import { MAX_TREE_OPEN, MAX_TREE_QUERY } from '../shared/elementTree.ts';
import type { ShellMessage } from '../shared/protocol.ts';
import { TreeReader } from './treeReader.ts';

const row = (id: string, open: boolean | null = null, depth = 0): TreeRow => ({
  id,
  depth,
  kind: 'box',
  name: id,
  open,
});

const box = { x: 1, y: 2, width: 3, height: 4 };

function setup() {
  const sent: Array<[string, ShellMessage]> = [];
  const shown: unknown[] = [];
  const resting = new Set<string>();
  const waking: Array<() => void> = [];
  const letGo: string[] = [];
  const reader = new TreeReader({
    send: (frameId, msg) => sent.push([frameId, msg]),
    resting: {
      showsSnapshot: (id) => resting.has(id),
      whenLive: () => new Promise<void>((done) => waking.push(done)),
    },
    show: (b) => shown.push(b),
    letGo: (frameId) => letGo.push(frameId),
  });
  const reads = () =>
    sent.flatMap(([, m]) => (m.type === 'read-tree' ? [m as Extract<ShellMessage, { type: 'read-tree' }>] : []));
  const asked = (): TreeAsk => reads().at(-1)?.ask as TreeAsk;
  /** The page answers a question, the last one unless told. */
  const answer = (rows: TreeRow[], at = reads().length - 1, from = 'f') =>
    reader.answered(from, { requestId: reads()[at].requestId, answer: { rows, omitted: 0 } });
  const types = () => sent.map(([id, m]) => `${id} ${m.type}${m.type === 'follow-tree' ? ` ${m.on}` : ''}`);
  return { reader, sent, shown, letGo, resting, waking, reads, asked, answer, types };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('TreeReader', () => {
  it('follows and reads the screen it is shown, and takes the answer', () => {
    const t = setup();
    t.reader.look('f', null);
    expect(t.types()).toEqual(['f follow-tree true', 'f read-tree']);
    expect(t.reader.snapshot()).toMatchObject({ frameId: 'f', state: 'reading', rows: [] });
    t.answer([row('a')]);
    expect(t.reader.snapshot()).toMatchObject({ state: 'ready', rows: [row('a')] });
  });

  it('asks nothing again when looked at the same way', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.look('f', null);
    expect(t.reads()).toHaveLength(1);
  });

  it('drops an older answer', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.setQuery('ca');
    t.answer([row('old')], 0);
    expect(t.reader.snapshot().rows).toEqual([]);
    t.answer([row('new')]);
    expect(t.reader.snapshot().rows).toEqual([row('new')]);
  });

  it('changes nothing for an answer equal to the rows shown', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('a')]);
    const before = t.reader.snapshot();
    t.reader.changed('f');
    vi.advanceTimersByTime(400);
    t.answer([row('a')]);
    expect(t.reader.snapshot()).toBe(before);
  });

  it('is silent after 2 s with no answer, and asks again when the page changes or is ready', () => {
    const t = setup();
    t.reader.look('f', null);
    vi.advanceTimersByTime(1999);
    expect(t.reader.snapshot().state).toBe('reading');
    vi.advanceTimersByTime(1);
    expect(t.reader.snapshot().state).toBe('silent');
    t.reader.changed('f');
    vi.advanceTimersByTime(400);
    expect(t.reads()).toHaveLength(2);
    t.answer([row('a')]);
    expect(t.reader.snapshot().state).toBe('ready');
    t.reader.ready('f');
    expect(t.reads()).toHaveLength(3);
  });

  it('keeps the rows shown while it reads again', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('a')]);
    t.reader.changed('f');
    vi.advanceTimersByTime(400);
    expect(t.reader.snapshot()).toMatchObject({ state: 'ready', rows: [row('a')] });
  });

  it('waits for the answer before reading a change, so a busy page never starves it', () => {
    const t = setup();
    t.reader.look('f', null);
    for (let i = 0; i < 3; i++) {
      t.reader.changed('f');
      vi.advanceTimersByTime(500);
    }
    expect(t.reads()).toHaveLength(1);
    t.answer([row('a')]);
    expect(t.reader.snapshot().rows).toEqual([row('a')]);
    vi.advanceTimersByTime(400);
    expect(t.reads()).toHaveLength(2);
  });

  it('sends a new selection as reveal once, and as keep after', () => {
    const t = setup();
    t.reader.look('f', { id: 'e', box });
    expect(t.asked()).toEqual({ open: [], reveal: 'e' });
    t.answer([row('p', true), row('e', null, 1)]);
    t.reader.toggle('p', false);
    expect(t.asked()).toEqual({ open: [], keep: 'e' });
    t.reader.look('f', { id: 'g', box });
    expect(t.asked()).toEqual({ open: [], reveal: 'g' });
  });

  it('sends the reveal again until it is answered, and not with a filter', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.setQuery('x');
    t.reader.look('f', { id: 'e', box });
    expect(t.asked()).toEqual({ open: [], keep: 'e', query: 'x' });
    t.answer([row('e')]);
    t.reader.setQuery('');
    expect(t.asked()).toEqual({ open: [], reveal: 'e' });
    t.reader.changed('f');
    t.reader.toggle('p', true);
    expect(t.asked()).toEqual({ open: ['p'], reveal: 'e' });
  });

  it('keeps the open rows through a filter', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('p', false)]);
    t.reader.toggle('p', true);
    t.answer([row('p', true), row('c', null, 1)]);
    t.reader.setQuery('zzz');
    t.answer([]);
    t.reader.setQuery('');
    expect(t.asked().open).toEqual(['p']);
  });

  it('sends no more open ids or query than the page takes', () => {
    const t = setup();
    t.reader.look('f', null);
    for (let i = 0; i <= MAX_TREE_OPEN; i++) t.reader.toggle(`r${i}`, true);
    t.reader.setQuery('q'.repeat(MAX_TREE_QUERY + 5));
    expect(t.asked().open).toHaveLength(MAX_TREE_OPEN);
    expect(t.asked().open).toContain(`r${MAX_TREE_OPEN}`);
    expect(t.asked().open).toContain('r0');
    expect(t.asked().query).toHaveLength(MAX_TREE_QUERY);
    expect(t.reader.snapshot().query).toHaveLength(MAX_TREE_QUERY);
  });

  it('reads again when no selected comes back within half a second of a pick', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('a')]);
    t.reader.pick('a');
    expect(t.sent.at(-1)).toEqual(['f', { type: 'select', id: 'a' }]);
    expect(t.reader.snapshot().cursor).toBe('a');
    vi.advanceTimersByTime(499);
    expect(t.reads()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(t.reads()).toHaveLength(2);
    expect(t.shown).toEqual([]);
  });

  it('shows the picked element once selected comes back, and never for a pick on the page', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('a')]);
    t.reader.look('f', { id: 'own', box });
    t.reader.pick('a');
    t.reader.landed('f', 'a');
    t.reader.look('f', { id: 'a', box });
    t.reader.look('f', { id: 'a', box });
    expect(t.shown).toEqual([box]);
    vi.advanceTimersByTime(600);
    t.reader.landed('f', 'b');
    t.reader.look('f', { id: 'b', box });
    expect(t.shown).toEqual([box]);
  });

  it('starts over when the screen loads again, and follows it again', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('p', false)]);
    t.reader.moveTo('p');
    t.reader.toggle('p', true);
    t.reader.ready('f');
    expect(t.reader.snapshot()).toMatchObject({ state: 'reading', rows: [], cursor: null });
    expect(t.types().slice(-2)).toEqual(['f follow-tree true', 'f read-tree']);
    expect(t.asked()).toEqual({ open: [] });
    t.reader.ready('other');
    expect(t.reads()).toHaveLength(3);
  });

  it('starts over for another screen, and turns the first one off', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('p', false)]);
    t.reader.toggle('p', true);
    t.sent.length = 0;
    t.reader.look('g', null);
    expect(t.types()).toEqual(['f follow-tree false', 'f point-away', 'g follow-tree true', 'g read-tree']);
    expect(t.asked()).toEqual({ open: [] });
    expect(t.reader.snapshot()).toMatchObject({ frameId: 'g', rows: [], state: 'reading' });
  });

  it('stops: nothing is followed, timed, paced or pointed at', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('a')]);
    t.reader.changed('f');
    t.reader.pick('a');
    t.sent.length = 0;
    t.reader.look(null, null);
    expect(t.types()).toEqual(['f follow-tree false', 'f point-away']);
    vi.advanceTimersByTime(10_000);
    t.reader.changed('f');
    t.reader.ready('f');
    t.reader.point('a');
    t.reader.toggle('a', true);
    t.reader.pick('a');
    vi.advanceTimersByTime(10_000);
    expect(t.sent).toHaveLength(2);
    expect(t.reader.snapshot().state).not.toBe('silent');
  });

  it('keeps the open rows while the tab is away, unless the page loaded again meanwhile', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('p', true), row('c', null, 1)]);
    t.reader.look(null, null);
    t.reader.look('f', null);
    expect(t.asked().open).toEqual(['p']);
    expect(t.reader.snapshot().rows).toHaveLength(2);
    t.reader.look(null, null);
    t.reader.ready('f');
    t.reader.look('f', null);
    expect(t.asked().open).toEqual([]);
  });

  it('waits for a resting screen to be live before reading it', async () => {
    const t = setup();
    t.resting.add('f');
    t.reader.look('f', null);
    expect(t.reads()).toHaveLength(0);
    vi.advanceTimersByTime(5000);
    expect(t.reader.snapshot().state).toBe('reading');
    t.resting.delete('f');
    t.waking[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.reads()).toHaveLength(1);
  });

  it('drops a wait for a screen that is no longer wanted', async () => {
    const t = setup();
    t.resting.add('f');
    t.reader.look('f', null);
    t.reader.look(null, null);
    t.waking[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.reads()).toHaveLength(0);
  });

  it('points at a row and away, but never wakes a resting screen', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.point('a');
    t.reader.point(null);
    expect(t.types().slice(-2)).toEqual(['f point-to', 'f point-away']);
    t.resting.add('f');
    t.sent.length = 0;
    t.reader.point('a');
    expect(t.sent).toEqual([]);
  });

  it('lets go of the selection once when a pick was of an element that has gone', () => {
    const t = setup();
    t.reader.look('f', { id: 'old', box });
    t.reader.pick('a');
    vi.advanceTimersByTime(499);
    expect(t.letGo).toEqual([]);
    vi.advanceTimersByTime(5000);
    expect(t.letGo).toEqual(['f']);
    t.reader.landed('f', 'a');
    t.reader.look('f', { id: 'a', box });
    expect(t.shown).toEqual([]);
  });

  it('does not let go for a pick that lands, or one overtaken by a pick on the page', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.pick('a');
    t.reader.landed('f', 'a');
    vi.advanceTimersByTime(1000);
    t.reader.pick('b');
    t.reader.look('f', { id: 'page', box });
    vi.advanceTimersByTime(1000);
    expect(t.letGo).toEqual([]);
  });

  it('forgets a pick that arrived once another element is selected', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.pick('a');
    t.reader.landed('f', 'a');
    t.reader.look('f', { id: 'other', box });
    t.reader.look('f', { id: 'a', box });
    expect(t.shown).toEqual([]);
  });

  it('drops the cursor when a filter is cleared and its element is not in the tree', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('a'), row('b')]);
    t.reader.setQuery('x');
    t.answer([row('deep'), row('deeper')]);
    t.reader.moveTo('deeper');
    t.reader.setQuery('');
    t.answer([row('a'), row('b')]);
    expect(t.reader.snapshot().cursor).toBeNull();
    t.reader.moveTo('b');
    t.reader.setQuery('x');
    t.answer([row('deep'), row('deeper')]);
    expect(t.reader.snapshot().cursor).toBeNull();
  });

  it('asks again for a new selection while a question is out, and drops the older answer', () => {
    const t = setup();
    t.reader.look('f', { id: 'e', box });
    t.reader.look('f', { id: 'g', box });
    expect(t.asked()).toEqual({ open: [], reveal: 'g' });
    t.answer([row('old')], 0);
    expect(t.reader.snapshot().rows).toEqual([]);
    t.answer([row('g')]);
    t.reader.toggle('p', true);
    expect(t.asked()).toEqual({ open: ['p'], keep: 'g' });
  });

  it('carries every row toggled while a question is out into the newest one', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.toggle('p', true);
    t.reader.toggle('q', true);
    expect(t.asked().open).toEqual(expect.arrayContaining(['p', 'q']));
    t.answer([row('old')], 1);
    expect(t.reader.snapshot().rows).toEqual([]);
    t.answer([row('p', true), row('q', true)]);
    expect(t.reader.snapshot().rows).toHaveLength(2);
  });

  it('asks only the screen still shown when another comes while one is waking', async () => {
    const t = setup();
    t.resting.add('f');
    t.reader.look('f', null);
    t.reader.look('g', null);
    t.resting.delete('f');
    t.waking[0]();
    await vi.advanceTimersByTimeAsync(0);
    expect(t.sent.filter(([, m]) => m.type === 'read-tree').map(([id]) => id)).toEqual(['g']);
  });

  it('still reads a change heard before the screen went silent', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.changed('f');
    vi.advanceTimersByTime(2000);
    expect(t.reader.snapshot().state).toBe('silent');
    vi.advanceTimersByTime(400);
    expect(t.reads()).toHaveLength(2);
  });

  it('takes an answer only from the screen asked', () => {
    const t = setup();
    t.reader.look('f', null);
    t.answer([row('forged')], 0, 'g');
    expect(t.reader.snapshot()).toMatchObject({ state: 'reading', rows: [] });
    t.answer([row('a')]);
    expect(t.reader.snapshot().rows).toEqual([row('a')]);
  });

  /** `a` picked, then `b` before the page has said `a` is selected, which it then does. */
  const pickedTwice = () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.pick('a');
    t.reader.pick('b');
    t.reader.landed('f', 'a');
    t.reader.look('f', { id: 'a', box });
    return t;
  };

  it('keeps waiting for the newer pick when the one it replaced arrives, and shows it', () => {
    const t = pickedTwice();
    expect(t.reader.landed('f', 'b')).toBe(true);
    t.reader.look('f', { id: 'b', box });
    vi.advanceTimersByTime(1000);
    expect(t.shown).toEqual([box]);
    expect(t.letGo).toEqual([]);
  });

  it('still finds the newer pick gone when the one it replaced arrives', () => {
    const t = pickedTwice();
    vi.advanceTimersByTime(1000);
    expect(t.letGo).toEqual(['f']);
  });

  it('says whether the element a page reports selected is the one picked here', () => {
    const t = setup();
    t.reader.look('f', null);
    t.reader.pick('a');
    expect(t.reader.landed('g', 'a')).toBe(false);
    expect(t.reader.landed('f', 'page')).toBe(false);
    expect(t.reader.landed('f', 'a')).toBe(true);
    expect(t.reader.landed('f', 'a')).toBe(false);
  });
});
