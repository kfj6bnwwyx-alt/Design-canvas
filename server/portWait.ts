import { setTimeout as delay } from 'node:timers/promises';
import { answers } from './devFollow.ts';

const PAUSE = 200;

/**
 * Ask this machine's port for a connection until it takes one (true), or `signal` calls it off (false). Nothing is
 * sent on the connection. Another `probe` asks for more than a connection (`pathOk`).
 */
export async function portAnswers(port: number, signal: AbortSignal, probe = answers, pause = PAUSE): Promise<boolean> {
  const url = new URL(`http://localhost:${port}/`);
  while (!signal.aborted) {
    if (await probe(url)) return !signal.aborted;
    // Called off meanwhile, the pause rejects at once, and there is nothing more to ask.
    await delay(pause, undefined, { signal }).catch(() => {});
  }
  return false;
}
