import { describe, expect, it } from 'vitest';
import { portAnswers } from './portWait.ts';

describe('portAnswers', () => {
  it('asks until the port takes a connection', async () => {
    let asked = 0;
    const probe = async (url: URL) => {
      expect(url.href).toBe('http://localhost:4000/');
      return ++asked === 3;
    };
    expect(await portAnswers(4000, new AbortController().signal, probe, 1)).toBe(true);
    expect(asked).toBe(3);
  });

  it('stops asking when called off, mid pause', async () => {
    const stop = new AbortController();
    let asked = 0;
    const waiting = portAnswers(
      4000,
      stop.signal,
      async () => {
        asked++;
        queueMicrotask(() => stop.abort());
        return false;
      },
      60_000,
    );
    expect(await waiting).toBe(false);
    expect(asked).toBe(1);
  });
});
