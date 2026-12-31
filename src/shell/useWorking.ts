import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { AgentSaying, AgentStatus } from '../shared/agentStatus.ts';
import type { Turn } from '../shared/claude.ts';
import { withMissingAsWhole } from './agentPin.ts';
import type { Inspectors } from './bridge.ts';
import { busyScreens } from './busyScreens.ts';
import { type PinRectStore, statusOf } from './pins.ts';
import { workingOn, workingScreens } from './working.ts';

interface Options {
  /** What Claude is working on in each screen, as it was told (`useWorkedOn`). */
  worked: Record<string, string | null>;
  /** Where each screen found the element Claude is working on: one that can't is worked on as a whole. */
  rects: PinRectStore;
  frames: FrameModel[];
  connected: Record<string, boolean>;
  inspectors: Inspectors;
  /** Screens an applied edit is being checked in: they count as in use for as long (busyScreens.ts). */
  verifying: Set<string>;
}

export interface WorkingApi {
  /** Screens Claude is working on: the element in each, or null for the whole screen. */
  marks: Record<string, string | null>;
  /** A new page load starts with nothing marked. */
  pageLoaded: (frameId: string) => void;
}

/** What Claude is working on in each screen, as told by the run in progress and its status: the element, or null for the whole screen. */
export function useWorkedOn(
  turns: Turn[],
  status: AgentStatus | null,
  sayings: AgentSaying[],
  frames: FrameModel[],
): Record<string, string | null> {
  return useMemo(() => workingScreens(workingOn(turns, status, sayings), frames), [turns, status, sayings, frames]);
}

/** What Claude is working on, shown on the board: screens by the shell, elements by the inspector in their page. */
export function useWorking({ worked, rects, frames, connected, inspectors, verifying }: Options): WorkingApi {
  // Heard again only when an element is found or lost, not as pages scroll.
  const found = useSyncExternalStore(rects.subscribe, () => statusOf(rects.get()));
  // biome-ignore lint/correctness/useExhaustiveDependencies: `found` says when the boxes' status changed.
  const marks = useMemo(() => withMissingAsWhole(worked, rects.get()), [worked, rects, found]);
  const sent = useRef<Record<string, string | null>>({});
  const busy = useMemo(() => busyScreens(marks, verifying), [marks, verifying]);
  const busySent = useRef<Record<string, boolean>>({});

  useEffect(() => {
    for (const f of frames) {
      if (!connected[f.id]) continue;
      const selector = marks[f.id] ?? null;
      if ((sent.current[f.id] ?? null) === selector) continue;
      sent.current[f.id] = selector;
      inspectors.send(f.id, { type: 'working', selector });
    }
  }, [marks, frames, connected, inspectors]);

  // Whole-screen work and checking an edit count as the screen being in use, so what loops in it runs meanwhile.
  useEffect(() => {
    for (const f of frames) {
      if (!connected[f.id]) continue;
      const now = busy.has(f.id);
      if ((busySent.current[f.id] ?? false) === now) continue;
      busySent.current[f.id] = now;
      inspectors.send(f.id, { type: 'busy', busy: now });
    }
  }, [busy, frames, connected, inspectors]);

  return {
    marks,
    /** A new page load starts with nothing marked. */
    pageLoaded: (frameId: string) => {
      delete sent.current[frameId];
      delete busySent.current[frameId];
    },
  };
}
