import { useCallback, useEffect, useState } from 'react';
import type { AppStatus } from '../shared/appStatus.ts';

const POLL = 2000;

/** Whether the app is running, kept current from the server, and a way to ask the server to start it. */
export function useAppStatus(): { status: AppStatus | null; start: () => void } {
  const [status, setStatus] = useState<AppStatus | null>(null);
  const read = useCallback(() => {
    fetch('/__canvas/api/app')
      .then((res) => res.json())
      .then((data: AppStatus) => setStatus(data))
      .catch(() => {});
  }, []);
  useEffect(() => {
    read();
    const timer = setInterval(read, POLL);
    return () => clearInterval(timer);
  }, [read]);
  const start = () => {
    fetch('/__canvas/api/app/start', { method: 'POST' })
      .then(read)
      .catch(() => {});
  };
  return { status, start };
}
