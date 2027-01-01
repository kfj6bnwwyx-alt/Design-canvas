// Opening a comment's thread, from its pin or the list, describes its element again where `.canvas/private.json` has
// since named more (src/shared/describedAgain.ts): the screen's live page is asked for the element there is no doubt of,
// and what it says is sent to the server, which holds it to the list as it has it. Only a person's opening asks, so no
// page can set this off by itself, and an answer counts only from the screen that was asked.

import { useRef } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { Thread } from '../shared/comment.ts';
import { isUnderOlderList } from '../shared/describedAgain.ts';
import type { ElementRef } from '../shared/elementRef.ts';
import { samePage } from '../shared/paths.ts';
import { recordedUnderMark } from '../shared/privacy.ts';
import { coversPrivate, recordedUnder } from '../shared/privateSelectors.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';
import { leaveOutStore } from './leaveOutStore.ts';
import { restingScreens } from './restingScreens.ts';
import type { Described } from './useDescribe.ts';
import { useRequests } from './useRequests.ts';

const TIMEOUT = 2000;

interface Screens {
  connected: Record<string, boolean>;
  /** Screens showing their last-seen snapshot. */
  reading: Record<string, boolean>;
  resting: (frameId: string) => boolean;
}

/** The screens whose live page can describe a thread's element again; none where there is nothing to do. */
export function screensToAsk(t: Thread, frames: FrameModel[], wanted: readonly string[], at: Screens): string[] {
  if (!isUnderOlderList(t, wanted) || t.anchor.kind !== 'element') return [];
  const { page } = t.anchor;
  return frames
    .filter((f) => at.connected[f.id] && !at.reading[f.id] && !at.resting(f.id) && samePage(f.path, page))
    .map((f) => f.id);
}

/** What to keep of a screen's answer; null where it found nothing, can't vouch for the list, or it is private. */
function vouchedFor(el: ElementSnapshot | null | undefined, wanted: readonly string[]): ElementRef | null {
  if (!el || !coversPrivate(el.leftOut, wanted) || recordedUnderMark(el)) return null;
  const { page, selector, text, html } = el;
  return { page, selector, text, html, ...recordedUnder(el) };
}

interface Options {
  frames: FrameModel[];
  connected: Record<string, boolean>;
  reading?: Record<string, boolean>;
  threads: Thread[];
  inspectors: Inspectors;
  save: (id: string, element: ElementRef) => Promise<unknown>;
}

export function useDescribeAgain({ frames, connected, reading = {}, threads, inspectors, save }: Options) {
  const requests = useRequests<Described>('again-', TIMEOUT);
  /** Which screen each question went to: another's page can't answer it. */
  const askedOf = useRef(new Map<string, string>());

  const ask = (frameId: string, { selector, text, html }: ElementRef) =>
    requests.ask((requestId) => {
      askedOf.current.set(requestId, frameId);
      inspectors.send(frameId, { type: 'describe', requestId, selector, text, html, certain: true });
    });

  /** The first of the screens that finds it says it. */
  const say = async (t: Thread, wanted: string[]) => {
    if (t.anchor.kind !== 'element') return;
    const at = { connected, reading, resting: (id: string) => restingScreens.showsSnapshot(id) };
    for (const frameId of screensToAsk(t, frames, wanted, at)) {
      const element = vouchedFor((await ask(frameId, t.anchor))?.element, wanted);
      if (element) {
        await save(t.id, element);
        return;
      }
    }
  };

  return {
    /** A person opened this thread. It says nothing if it can't be done: the next opening tries again. */
    opened: (id: string | null) => {
      const t = threads.find((other) => other.id === id);
      if (t && !leaveOutStore.problem()) say(t, leaveOutStore.selectors()).catch(() => {});
    },
    onDescribed: (msg: Described, frameId: string) => {
      if (askedOf.current.get(msg.requestId) !== frameId) return;
      askedOf.current.delete(msg.requestId);
      requests.answered(msg);
    },
  };
}
