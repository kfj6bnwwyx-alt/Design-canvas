import { useCallback, useEffect, useRef, useState } from 'react';
import type { AppStatus } from '../shared/appStatus.ts';
import { canvasGone, nextMisses } from './canvasReach.ts';
import { acting, actingAloud } from './pageKey.ts';

const POLL = 2000;

/**
 * Whether the app is running, kept current from the server, a way to ask the server to start it, and whether the
 * canvas's own server has stopped answering (then `status` is the last it said, which no longer means anything).
 */
export function useAppStatus(): { status: AppStatus | null; start: () => void; gone: boolean } {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const [gone, setGone] = useState(false);
  const misses = useRef(0);
  const read = useCallback(() => {
    const answered = (ok: boolean) => {
      misses.current = nextMisses(misses.current, ok);
      setGone(canvasGone(misses.current));
    };
    acting('/__canvas/api/app')
      .then(async (res) => {
        const data = (await res.json()) as AppStatus;
        // Refused for want of a key, the canvas is there and the app is as it last said.
        if (res.ok) setStatus(data);
        answered(true);
      })
      .catch(() => answered(false));
  }, []);
  useEffect(() => {
    read();
    const timer = setInterval(read, POLL);
    return () => clearInterval(timer);
  }, [read]);
  const start = () => {
    actingAloud('/__canvas/api/app/start', { method: 'POST' })
      .then(read)
      .catch(() => {});
  };
  return { status, start, gone };
}
