// Asking the canvas's server to find, write and put back a class swap (server/routes/direct.ts). It is told the edit, or
// its id, and never a file or a place: it works those out itself.

import type { DirectAnswer, DirectWrite } from '../shared/directSwap.ts';
import type { Edit } from '../shared/edit.ts';
import { isObject } from '../shared/guards.ts';
import { isWritten } from './directSwaps.ts';
import { actingAloud } from './pageKey.ts';

const API = '/__canvas/api/edits/direct';

/** The answer, which a refusal is too (409); null when the server didn't answer with one. */
async function ask<Answer>(path: string, body: unknown): Promise<Answer | null> {
  try {
    const res = await actingAloud(API + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const said: unknown = res.ok || res.status === 409 ? await res.json() : null;
    return isObject(said) && ['found', 'written', 'putBack', 'refused'].some((k) => isObject(said[k]))
      ? (said as Answer)
      : null;
  } catch {
    return null;
  }
}

export const findDirect = (edit: Edit) => ask<DirectAnswer>('/find', { edit });
export const writeDirect = (edit: Edit) => ask<DirectWrite>('', { edit });

/** An edit failed its check: if the canvas is what wrote it, what it wrote is taken back. Its row says how that went. */
export async function putBackIfWritten(sent: Edit | undefined): Promise<void> {
  if (sent && isWritten(sent)) await ask('/put-back', { id: sent.id });
}
