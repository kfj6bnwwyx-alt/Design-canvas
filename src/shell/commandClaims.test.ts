import { describe, expect, it, vi } from 'vitest';
import { claimCommand } from './commandClaims.ts';

const reply = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe('claiming a command Claude sent to the board', () => {
  const asked = { requestId: 'o4', text: 'x' };

  it('acts when the server says it won', async () => {
    const post = reply({ won: true });
    expect(await claimCommand(asked, post)).toBe(true);
    expect(post).toHaveBeenCalledWith(
      '/__canvas/api/commands/claim',
      expect.objectContaining({ method: 'POST', body: expect.stringMatching(/^\{"id":"o4","tab":"[\w-]+"\}$/) }),
    );
  });

  it('does nothing when another tab won, or the answer cannot be read', async () => {
    expect(await claimCommand(asked, reply({ won: false }))).toBe(false);
    expect(await claimCommand(asked, reply({ won: 'yes' }))).toBe(false);
    expect(await claimCommand(asked, reply(null))).toBe(false);
  });

  it('does nothing when the server cannot be asked: the request stays unclaimed, and no tab acts twice', async () => {
    expect(await claimCommand(asked, reply({ won: true }, false))).toBe(false);
    const down = vi.fn(async () => {
      throw new Error('down');
    });
    expect(await claimCommand(asked, down as unknown as typeof fetch)).toBe(false);
  });

  it('claims nothing for an event that has no request to claim, and acts on it', async () => {
    const post = reply({ won: false });
    expect(await claimCommand({ text: 'x' }, post)).toBe(true);
    expect(await claimCommand(null, post)).toBe(true);
    expect(post).not.toHaveBeenCalled();
  });
});
