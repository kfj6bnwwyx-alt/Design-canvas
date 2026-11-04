import { describe, expect, it, vi } from 'vitest';
import { JsonRpcPeer, type RequestHandler } from './jsonRpc.ts';

function peer(onRequest: RequestHandler = vi.fn(async () => ({ ok: true })), onNotification = vi.fn()) {
  const sent: Record<string, unknown>[] = [];
  const p = new JsonRpcPeer((line) => sent.push(JSON.parse(line)), onRequest, onNotification);
  return { p, sent, onRequest, onNotification };
}

describe('JsonRpcPeer', () => {
  it('matches an answer to what was asked', async () => {
    const { p, sent } = peer();
    const asked = p.call('thing', { a: 1 });
    expect(sent[0]).toMatchObject({ method: 'thing', params: { a: 1 } });
    p.take(JSON.stringify({ id: sent[0].id, result: { b: 2 } }));
    await expect(asked).resolves.toEqual({ b: 2 });
  });

  it('turns an error into a rejection', async () => {
    const { p, sent } = peer();
    const asked = p.call('thing', {});
    p.take(JSON.stringify({ id: sent[0].id, error: { message: 'nope' } }));
    await expect(asked).rejects.toThrow('nope');
  });

  it('answers what the other side asks, and says when it can not', async () => {
    const { p, sent } = peer(
      vi.fn(async (method: string) => {
        if (method === 'bad') throw new Error('no such thing');
        return { yes: 1 };
      }),
    );
    p.take(JSON.stringify({ id: 7, method: 'good', params: {} }));
    p.take(JSON.stringify({ id: 8, method: 'bad', params: {} }));
    await vi.waitFor(() => expect(sent).toHaveLength(2));
    expect(sent[0]).toMatchObject({ id: 7, result: { yes: 1 } });
    expect(sent[1]).toMatchObject({ id: 8, error: { message: 'no such thing' } });
  });

  it('passes on notifications and ignores anything that is not a message', () => {
    const { p, onNotification, onRequest } = peer();
    p.take('a line of logging');
    p.take('[1,2]');
    p.take(JSON.stringify({ method: 'news', params: { n: 1 } }));
    expect(onNotification).toHaveBeenCalledExactlyOnceWith('news', { n: 1 });
    expect(onRequest).not.toHaveBeenCalled();
  });

  it('lets go of what is still waiting when the other side goes', async () => {
    const { p } = peer();
    const asked = p.call('thing', {});
    p.closed('gone');
    await expect(asked).rejects.toThrow('gone');
  });
});
