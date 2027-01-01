// Counting and outlining the instances of the component whose page is open, in every screen.

import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { ComponentDetail } from '../shared/components.ts';
import type { Inspectors } from './bridge.ts';
import { instanceCounts, type OnBoard } from './instanceCounts.ts';
import { restingScreens } from './restingScreens.ts';
import { snapshotStore } from './snapshotStore.ts';

type Send = Pick<Inspectors, 'send'>;

/** How often a count still coming in is looked at again: a screen that never answers is given up on. */
const LOOK_AGAIN = 1000;

export interface InstancesApi {
  on: OnBoard;
  outlined: boolean;
  toggleOutline: () => void;
  /** Bring the screen's first one into view and select it. */
  goTo: (frameId: string) => void;
  /** Changes with every answer, for what looks at the screens when it does (useResting.ts). */
  version: number;
}

/** Say what's being counted to a screen whose page has loaded. */
export function tellInstances(inspectors: Send, frameId: string): void {
  const ask = instanceCounts.ask();
  if (ask) inspectors.send(frameId, { type: 'show-instances', ask });
}

type Detail = Pick<ComponentDetail, 'id' | 'name' | 'file' | 'line' | 'end' | 'uses' | 'countable'>;

/** `detail` is the component whose page is in view, or null: nothing is counted or outlined without one. */
export function useInstances(inspectors: Send, frames: readonly { id: string }[], detail: Detail | null): InstancesApi {
  const version = useSyncExternalStore(instanceCounts.subscribe, instanceCounts.version);
  const askAll = () => {
    const ask = instanceCounts.ask();
    for (const f of frames) inspectors.send(f.id, { type: 'show-instances', ask });
  };
  // A change to the component's code counts afresh.
  const key = detail ? [detail.id, detail.line, detail.end, detail.countable, ...detail.uses].join('\n') : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once for each component shown
  useEffect(() => {
    if (key === instanceCounts.key()) return;
    if (detail && key !== null) {
      const { file, name, line: from, end: to, uses: users } = detail;
      instanceCounts.start(key, { file, name, from, to, users }, Date.now(), detail.countable === 'no');
    } else instanceCounts.stop();
    askAll();
  }, [key]);

  const [tick, setTick] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` and `tick` say when to look again
  const on = useMemo(() => {
    return instanceCounts.summary(frames, {
      now: Date.now(),
      appUp: snapshotStore.isAppUp(),
      isResting: (id) => restingScreens.isResting(id),
    });
  }, [frames, version, tick]);
  useEffect(() => {
    if (on.waiting === 0) return;
    const timer = setInterval(() => setTick((n) => n + 1), LOOK_AGAIN);
    return () => clearInterval(timer);
  }, [on.waiting]);

  return {
    on,
    outlined: instanceCounts.outlined(),
    toggleOutline: () => {
      instanceCounts.setOutline(!instanceCounts.outlined());
      askAll();
    },
    goTo: (frameId) => {
      // As it is now: the page may be left before the screen is live, and it is still to be gone to.
      const ask = instanceCounts.ask();
      if (!ask) return;
      void restingScreens.whenLive(frameId).then(() => inspectors.send(frameId, { type: 'go-to-instance', ask }));
    },
    version,
  };
}
