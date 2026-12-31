import { useEffect, useRef, useState } from 'react';
import { deviceOf, type FrameModel } from '../model/board.ts';
import type { ProjectInfo } from '../shared/project.ts';
import type { Inspectors } from './bridge.ts';
import { colorNote, noteFor, type ProbedBootstrap } from './classProbes.ts';
import { learn, type ProbeSession, type SendProbe, sessionOf } from './probeSession.ts';
import { colorGuesses } from './scaleTailwind.ts';

/** What the live page has said of a project's classes: for the scale, and for the detection note. */
export interface ClassProbes {
  bootstrap: ProbedBootstrap;
  /** Whether each `bg-*` or `text-*` class the page was asked about sets a colour. */
  colors: ReadonlyMap<string, boolean>;
  /** Words for the detection note about what was read from the page. */
  notes: string[];
  /** Changes whenever the page taught something new, so what is built from this is built again. */
  version: number;
}

const NOTHING_YET: ClassProbes = { bootstrap: {}, colors: new Map(), notes: [], version: 0 };

interface Options {
  project: ProjectInfo;
  /** Which project this is, for what is remembered for the session. */
  key: string;
  frames: FrameModel[];
  connected: Record<string, boolean>;
  inspectors: Inspectors;
  /** The classes of the selected element and the screen it is in, when it is in a live page. */
  selected: { frameId: string; classes: string } | null;
}

/** What the session has learned, as the next version of what the scale is built from. */
const taken = (session: ProbeSession, version: number): ClassProbes => ({
  bootstrap: session.probed,
  colors: new Map(session.colors),
  notes: [noteFor(session.found, session.missed, session.whole), colorNote(session.colors)].filter(
    (n): n is string => n !== null,
  ),
  version: version + 1,
});

/** The connected screen with the widest device: a page's full-size type is read from there. */
function widestConnected(frames: FrameModel[], connected: Record<string, boolean>): FrameModel | undefined {
  return frames.filter((f) => connected[f.id]).sort((a, b) => deviceOf(b).width - deviceOf(a).width)[0];
}

/**
 * Asking the live page what the canvas can't read from source: a Bootstrap project's values its Sass reader gave up on
 * (one question to the widest screen, once), and whether a Tailwind class like `bg-noise` sets a colour where the theme
 * is no help (the selected element's own classes, to its screen). With no live screen nothing is asked and nothing
 * changes. What's learned is kept for the session, per project.
 */
export function useClassProbes({ project, key, frames, connected, inspectors, selected }: Options): ClassProbes {
  const [probes, setProbes] = useState<ClassProbes>(NOTHING_YET);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const send: SendProbe = (frameId, requestId, asks) =>
    inspectors.send(frameId, { type: 'probe-classes', requestId, asks });
  const latestSend = useRef(send);
  latestSend.current = send;

  const unread = project.css === 'bootstrap' ? project.bootstrap?.unread : undefined;
  const screen = widestConnected(frames, connected)?.id;
  const guesses =
    project.css === 'tailwind' && selected && connected[selected.frameId]
      ? colorGuesses(project.tailwind ?? { version: 4 }, selected.classes)
      : [];
  const guessKey = guesses.map((g) => g.cls).join(' ');
  const selectedFrame = selected?.frameId;

  // biome-ignore lint/correctness/useExhaustiveDependencies: what is asked is named by the keys; the rest is read when it runs
  useEffect(() => {
    const session = sessionOf(key);
    const now = { unread, screen, guesses, selectedFrame };
    // One question at a time, each after the one before it: a selection that changes while the page is being asked is asked next.
    queue.current = queue.current
      .then(() => learn(session, now, latestSend.current))
      .then((taught) => {
        if (taught) setProbes((was) => taken(session, was.version));
      })
      .catch(() => {});
  }, [key, unread, screen, guessKey, selectedFrame]);

  return probes;
}
