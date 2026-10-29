import { useCallback, useEffect, useState } from 'react';
import type { Edit, EditStatus } from '../shared/edit.ts';
import { useServerEvent } from './serverEvents.ts';

const API = '/__canvas/api/edits';

function byId(list: unknown): Record<string, Edit> {
  return Array.isArray(list) ? Object.fromEntries((list as Edit[]).map((e) => [e.id, e])) : {};
}

async function post(path: string, body: unknown): Promise<Record<string, Edit>> {
  const res = await fetch(API + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
  return byId(await res.json());
}

/**
 * Edits as the server holds them (sent to Claude, with their status), kept in
 * step through the event stream. `loaded` turns true once the first list arrived.
 */
export function useSentEdits() {
  const [sent, setSent] = useState<Record<string, Edit>>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    fetch(API)
      .then((r) => r.json())
      .then((list) => setSent(byId(list)))
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  useServerEvent('edits', (list) => setSent(byId(list)));

  const send = useCallback((edits: Edit[]) => post('', { edits }).then(setSent), []);
  const withdraw = useCallback((ids?: string[]) => post('/withdraw', { ids }).then(setSent), []);
  const setStatus = useCallback(
    (id: string, status: EditStatus, reason?: string) => post('/status', { id, status, reason }).then(setSent),
    [],
  );

  return { sent, loaded, send, withdraw, setStatus };
}
