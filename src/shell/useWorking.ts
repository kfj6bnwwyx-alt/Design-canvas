import { useEffect, useMemo, useRef } from 'react';
import type { AgentStatus } from '../shared/agentStatus.ts';
import type { Turn } from '../shared/claude.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { workingOn, workingScreens } from './working.ts';

interface Options {
  turns: Turn[];
  status: AgentStatus | null;
  frames: FrameModel[];
  connected: Record<string, boolean>;
  inspectors: Inspectors;
}

export interface WorkingApi {
  /** Screens Claude is working on: the element in each, or null for the whole screen. */
  marks: Record<string, string | null>;
  /** A new page load starts with nothing marked. */
  pageLoaded: (frameId: string) => void;
}

/** What Claude is working on, shown on the board: screens by the shell, elements by the inspector in their page. */
export function useWorking({ turns, status, frames, connected, inspectors }: Options): WorkingApi {
  const marks = useMemo(() => workingScreens(workingOn(turns, status), frames), [turns, status, frames]);
  const sent = useRef<Record<string, string | null>>({});

  useEffect(() => {
    for (const f of frames) {
      if (!connected[f.id]) continue;
      const selector = marks[f.id] ?? null;
      if ((sent.current[f.id] ?? null) === selector) continue;
      sent.current[f.id] = selector;
      inspectors.send(f.id, { type: 'working', selector });
    }
  }, [marks, frames, connected, inspectors]);

  return {
    marks,
    /** A new page load starts with nothing marked. */
    pageLoaded: (frameId: string) => {
      delete sent.current[frameId];
    },
  };
}
