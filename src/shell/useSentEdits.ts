import { useCallback, useEffect, useState } from 'react';
import type { Edit, EditStatus } from '../shared/edit.ts';
import { type EditHolds, parseHolds } from '../shared/editHolds.ts';
import { actingAloud, isPageRefused } from './pageKey.ts';
import { chosenRun } from './runChoiceStore.ts';
import { useServerEvent } from './serverEvents.ts';

const API = '/__canvas/api/edits';

function byId(list: unknown): Record<string, Edit> {
  return Array.isArray(list) ? Object.fromEntries((list as Edit[]).map((e) => [e.id, e])) : {};
}

async function post(path: string, body: unknown): Promise<Record<string, Edit>> {
  const res = await actingAloud(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return byId(await res.json());
}

export interface SentEditsApi {
  sent: Record<string, Edit>;
  /** Who has each waiting edit that's been taken. */
  holds: EditHolds;
  /** The first list has arrived. */
  loaded: boolean;
  unreachable: boolean;
  /** Each resolves to whether the server took it. If not, the edits list says so, so no caller has to. */
  send: (edits: Edit[]) => Promise<boolean>;
  withdraw: (ids?: string[]) => Promise<boolean>;
  /** Withdraw those still waiting that nobody has taken. Resolves to what the server then holds, or null. */
  takeBack: (ids: string[]) => Promise<Record<string, Edit> | null>;
  /** `said`: the person decided it, not a measurement. */
  setStatus: (id: string, status: EditStatus, reason?: string, said?: boolean) => Promise<boolean>;
}

/**
 * Edits as the server holds them (sent to Claude, with their status), kept in
 * step through the event stream. `loaded` turns true once the first list arrived.
 */
export function useSentEdits(): SentEditsApi {
  const [sent, setSent] = useState<Record<string, Edit>>({});
  const [holds, setHolds] = useState<EditHolds>({});
  const [loaded, setLoaded] = useState(false);
  const [unreachable, setUnreachable] = useState(false);

  useEffect(() => {
    fetch(API)
      .then((r) => r.json())
      .then((list) => setSent(byId(list)))
      .catch(() => setUnreachable(true))
      .finally(() => setLoaded(true));
  }, []);

  useServerEvent('edits', (list) => setSent(byId(list)));
  useServerEvent('edit-takes', (data) => setHolds(parseHolds(data)));

  /** Whether the server took it. If not, the edits list says so, so no caller has to. */
  const held = useCallback(async (path: string, body: unknown): Promise<Record<string, Edit> | null> => {
    try {
      const list = await post(path, body);
      setSent(list);
      setUnreachable(false);
      return list;
    } catch {
      // Refused for want of the page's key: the server answered, and a notice says what to do.
      setUnreachable(!isPageRefused());
      return null;
    }
  }, []);
  const attempt = useCallback(async (path: string, body: unknown) => !!(await held(path, body)), [held]);
  const takeBack = useCallback((ids: string[]) => held('/withdraw', { ids, unlessTaken: true }), [held]);
  const send = useCallback((edits: Edit[]) => attempt('', { edits, ...chosenRun() }), [attempt]);
  const withdraw = useCallback((ids?: string[]) => attempt('/withdraw', { ids }), [attempt]);
  const setStatus = useCallback(
    (id: string, status: EditStatus, reason?: string, said?: boolean) =>
      attempt('/status', { id, status, reason, said }),
    [attempt],
  );

  return { sent, holds, loaded, unreachable, send, withdraw, takeBack, setStatus };
}
