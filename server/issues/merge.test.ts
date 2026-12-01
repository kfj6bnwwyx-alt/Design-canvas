import { describe, expect, it } from 'vitest';
import { MAX_MESSAGES, type Thread } from '../../src/shared/comment.ts';
import { mergeThreads as mergeWith, threadIdFor } from './merge.ts';

/** A merge with no issues pulled before. */
const mergeThreads = (have: Thread[], pulled: Thread[]) => mergeWith(have, pulled, []);

const ana = { kind: 'person' as const, name: 'ana' };
const msg = (id: string, body = id) => ({ id, author: ana, body, createdAt: '2026-12-01T10:00:00Z' });
const pulled = (over: Partial<Thread> = {}): Thread => ({
  id: 'gh-7',
  anchor: { kind: 'screen', page: '/a', offset: { x: 0, y: 0 } },
  resolved: false,
  createdAt: '2026-12-01T10:00:00Z',
  messages: [msg('gh-7'), msg('gh-7-1')],
  issue: { number: 7, url: 'https://github.com/a/b/issues/7' },
  ...over,
});

describe('mergeThreads', () => {
  it('adds a thread that is not there yet', () => {
    const m = mergeThreads([], [pulled()]);
    expect(m).toMatchObject({ threadsAdded: 1, messagesAdded: 2, changed: true });
    expect(m.threads).toEqual([pulled()]);
  });

  it('keeps what was done here and takes only messages it lacks', () => {
    const local = pulled({
      resolved: true,
      anchor: { kind: 'screen', page: '/moved', offset: { x: 1, y: 1 } },
      messages: [msg('gh-7'), msg('t_local', 'made here')],
    });
    const m = mergeThreads([local], [pulled()]);
    expect(m.messagesAdded).toBe(1);
    expect(m.threads[0]).toEqual({ ...local, messages: [...local.messages, msg('gh-7-1')] });
  });

  const ref = (closed: boolean) => ({
    ...(pulled().issue as NonNullable<Thread['issue']>),
    ...(closed && { closed: true as const }),
  });
  const seen = (closed: boolean, over: Partial<Thread> = {}) =>
    pulled({ issue: ref(closed), resolved: closed, ...over });

  it('resolves a thread first imported from a closed issue, and marks it closed', () => {
    const m = mergeThreads([], [seen(true)]);
    expect(m.threads[0]).toMatchObject({ resolved: true, issue: { closed: true } });
  });

  it('resolves once when the issue is closed later on GitHub, and an open issue never reopens', () => {
    const first = mergeThreads([pulled({ issue: ref(false) })], [seen(true)]);
    expect(first).toMatchObject({ resolved: 1, changed: true });
    expect(first.threads[0]).toMatchObject({ resolved: true, issue: { closed: true } });
    const open = mergeThreads(first.threads, [seen(false)]);
    expect(open.threads[0]).toMatchObject({ resolved: true });
    expect(open.threads[0].issue?.closed).toBeUndefined();
  });

  it('leaves a thread reopened here open while its issue stays closed', () => {
    const reopenedHere = pulled({ issue: ref(true), resolved: false });
    const m = mergeThreads([reopenedHere], [seen(true)]);
    expect(m).toMatchObject({ resolved: 0, changed: false });
    expect(m.threads[0].resolved).toBe(false);
  });

  it('resolves again when the issue is reopened on GitHub and closed again', () => {
    const reopenedHere = pulled({ issue: ref(true), resolved: false });
    const reopenedThere = mergeThreads([reopenedHere], [seen(false)]);
    expect(reopenedThere.threads[0].issue?.closed).toBeUndefined();
    expect(reopenedThere.threads[0].resolved).toBe(false);
    const closedAgain = mergeThreads(reopenedThere.threads, [seen(true)]);
    expect(closedAgain).toMatchObject({ resolved: 1 });
    expect(closedAgain.threads[0].resolved).toBe(true);
  });

  it('matches a thread to its issue by its address only, never by its id', () => {
    const { issue: _, ...bare } = pulled();
    const m = mergeThreads([bare], [pulled()]);
    expect(m.threads).toHaveLength(2);
    expect(m.threads[0]).toEqual(bare);
    expect(m.threads[1].id).toBe(threadIdFor(7, 'https://github.com/a/b/issues/7'));
  });

  it('keeps the same number from another repository apart', () => {
    const fromA = mergeThreads([], [pulled()]);
    const otherUrl = 'https://github.com/c/d/issues/7';
    const fromB = mergeWith(fromA.threads, [pulled({ issue: { number: 7, url: otherUrl } })], fromA.pulled);
    expect(fromB).toMatchObject({ threadsAdded: 1, changed: true });
    expect(fromB.threads[0]).toEqual(fromA.threads[0]);
    expect(fromB.threads[1]).toMatchObject({ id: threadIdFor(7, otherUrl), issue: { url: otherUrl } });
    expect(fromB.threads[1].id).toMatch(/^gh-7-[0-9a-f]+$/);
    expect(fromB.pulled).toEqual(['https://github.com/a/b/issues/7', otherUrl]);
  });

  it('gives a thread the plain id when it is free, and the same id for the same issue every time', () => {
    expect(mergeThreads([], [pulled()]).threads[0].id).toBe('gh-7');
    const url = 'https://github.com/c/d/issues/7';
    expect(threadIdFor(7, url)).toBe(threadIdFor(7, url));
    expect(threadIdFor(7, url)).not.toBe(threadIdFor(7, 'https://github.com/e/f/issues/7'));
    expect(threadIdFor(123456789, url).length).toBeLessThanOrEqual(64);
  });

  it('remembers every issue pulled, and adds none again whose thread was deleted here', () => {
    const first = mergeThreads([], [pulled()]);
    expect(first.pulled).toEqual(['https://github.com/a/b/issues/7']);
    const again = mergeWith([], [pulled()], first.pulled);
    expect(again).toMatchObject({ threads: [], threadsAdded: 0, notAgain: 1, changed: false });
    expect(again.pulled).toEqual(first.pulled);
  });

  it('remembers the issues of threads already here', () => {
    expect(mergeThreads([pulled()], [pulled()]).pulled).toEqual(['https://github.com/a/b/issues/7']);
  });

  it('says how many messages had no room in their thread', () => {
    const full = pulled({
      messages: [msg('gh-7'), ...Array.from({ length: MAX_MESSAGES - 1 }, (_, i) => msg(`m${i}`))],
    });
    const m = mergeThreads([full], [pulled()]);
    expect(m).toMatchObject({ messagesAdded: 0, leftOut: 1 });
  });

  it('changes nothing the second time', () => {
    const first = mergeThreads(
      [],
      [
        pulled(),
        pulled({ id: 'gh-8', messages: [msg('gh-8')], issue: { number: 8, url: 'https://github.com/a/b/issues/8' } }),
      ],
    );
    const eight = pulled({
      id: 'gh-8',
      messages: [msg('gh-8')],
      issue: { number: 8, url: 'https://github.com/a/b/issues/8' },
    });
    const second = mergeWith(first.threads, [pulled(), eight], first.pulled);
    expect(second).toMatchObject({ threadsAdded: 0, messagesAdded: 0, resolved: 0, changed: false });
    expect(second.threads).toEqual(first.threads);
  });
});
