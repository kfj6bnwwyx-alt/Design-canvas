// The other instances of a component in the check of a change to it: read before a change to one place is applied, and
// looked at once the element the change was made on is found to have it.

import { type RefObject, useEffect, useState } from 'react';
import type { Edit } from '../shared/edit.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';
import { askComponent } from './componentsAsk.ts';
import type { EditPages } from './editPages.ts';
import { sendState } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import { Baselines, lookAtOthers, type OthersDeps, type OthersSay } from './otherChecks.ts';
import { otherReads } from './otherReads.ts';

interface Options {
  edits: TrackedEdit[];
  sent: Record<string, Edit>;
  frames: FrameModel[];
  connected: Record<string, boolean>;
  inspectors: Inspectors;
  routes?: EditPages;
}

/** The states of an edit whose source hasn't changed yet. */
const BEFORE = new Set(['unsent', 'pending', 'changed']);

const depsOf = ({ frames, connected, routes, inspectors }: Options): OthersDeps => ({
  frames,
  connected,
  routes,
  ask: (frameId, msg) => otherReads.ask((m) => inspectors.send(frameId, m), msg),
  detail: (id) => askComponent(id),
});

export function useOtherInstances(opts: Options, latest: RefObject<Options>): (t: TrackedEdit) => Promise<OthersSay> {
  const [baselines] = useState(() => new Baselines());
  // biome-ignore lint/correctness/useExhaustiveDependencies: each is read once for what it asks (Baselines)
  useEffect(() => {
    const deps = depsOf(opts);
    for (const t of opts.edits) {
      if (BEFORE.has(sendState(t, opts.sent[t.edit.id]))) baselines.note(t, opts.edits, deps);
    }
  }, [opts.edits, opts.sent, opts.connected]);
  return (t) => lookAtOthers(t, latest.current.edits, baselines, depsOf(latest.current));
}
