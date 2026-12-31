// The other instances of a component in the check of a change to it: read before a change to one place is applied, and
// looked at once the element the change was made on is found to have it.

import { type RefObject, useEffect, useState } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { EditPages } from '../model/editPages.ts';
import { sendState } from '../model/editSending.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { Edit } from '../shared/edit.ts';
import type { Inspectors } from './bridge.ts';
import { codeChanges } from './codeChanges.ts';
import { askComponent } from './componentsAsk.ts';
import { Baselines, lookAtOthers, type OthersDeps, type OthersSay } from './otherChecks.ts';
import { otherReads } from './otherReads.ts';
import { placedInstances } from './placedInstances.ts';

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

const depsOf = ({ frames, connected, routes, inspectors, sent }: Options): OthersDeps => ({
  frames,
  connected,
  routes,
  hasNone: (t, f) => placedInstances.hasNone(t, f),
  ask: (frameId, msg) =>
    otherReads.ask((requestId) => inspectors.send(frameId, { ...msg, type: 'measure-at', requestId })),
  detail: (id) => askComponent(id),
  inSource: (t) => sendState(t, sent[t.edit.id]) === 'verified',
  filesSince: ({ edit }) => {
    const sentAt = sent[edit.id]?.sentAt;
    return sentAt === undefined ? null : codeChanges.filesSince(sentAt);
  },
});

export function useOtherInstances(opts: Options, latest: RefObject<Options>): (t: TrackedEdit) => Promise<OthersSay> {
  const [baselines] = useState(() => new Baselines());
  // biome-ignore lint/correctness/useExhaustiveDependencies: each screen is read once for what an edit asks (Baselines)
  useEffect(() => {
    const deps = depsOf(opts);
    for (const t of opts.edits) {
      if (BEFORE.has(sendState(t, opts.sent[t.edit.id]))) baselines.note(t, opts.edits, deps);
    }
  }, [opts.edits, opts.sent, opts.connected, opts.frames]);
  return (t) => lookAtOthers(t, latest.current.edits, baselines, depsOf(latest.current));
}
