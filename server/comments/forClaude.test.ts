import { describe, expect, it } from 'vitest';
import { CommentStore } from '../comments.ts';
import { withoutHiddenThreads } from './forClaude.ts';

const me = { kind: 'person' as const, name: 'You' };

async function withDocThread() {
  const store = new CommentStore(null, () => {});
  const t = await store.create({ anchor: { kind: 'doc', slug: 'pricing' }, body: 'Old prices' }, me);
  if (typeof t === 'string') throw new Error(t);
  return { store, id: t.id };
}

describe('threads as Claude gets them', () => {
  it('leaves out those on a document hidden from it, and refuses to change them', async () => {
    const { store, id } = await withDocThread();
    const hidden = new Set<string>();
    const view = withoutHiddenThreads(store, () => hidden);
    expect(view.list()).toHaveLength(1);
    hidden.add('pricing');
    expect(view.list()).toEqual([]);
    expect(view.get(id)).toBeUndefined();
    expect(await view.reply(id, 'Hi', me)).toBe(`No thread with id ${id}.`);
    expect(await view.setResolved(id, true, me)).toBe(`No thread with id ${id}.`);
    expect(store.get(id)?.messages).toHaveLength(1);
  });

  it('keeps a thread on its document when the file is renamed', async () => {
    const { store, id } = await withDocThread();
    await store.moveDoc('pricing', 'plans', me);
    expect(store.get(id)?.anchor).toEqual({ kind: 'doc', slug: 'plans' });
  });
});
