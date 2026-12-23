// What moves without end in the frames inside a page, held with the page: an iframe of its own origin, in the page, in a
// component's open shadow root or in another such frame (ownFrames.ts). Each is a page of its own, so each is held by
// the same rules as the screen's (idleMotion.ts): its animation frames where the canvas served it, and so put the early
// script in it, only once it has had its time to arrive, and let run for a while when it changes from outside its loops;
// its endless CSS motion and silent looping video in any. A frame of another origin can't be reached by any script here.

import { takeFrames } from './frames.ts';
import type { FrameControl } from './frameWrap.ts';
import { IdleMotion, pageSettled } from './idleMotion.ts';
import { withLeeway } from './lateFrames.ts';
import { MotionHold } from './motion.ts';
import { watchOwnFrames } from './ownFrames.ts';

export class InnerMotion {
  private readonly pages = new Map<IdleMotion, boolean>();
  /** Each document's controls, which can be taken off its window only once: its frame is looked at again as it loads. */
  private readonly controls = new WeakMap<Document, FrameControl>();
  /** Told when what's held may have changed. */
  onChange: () => void = () => {};

  /** Follow the frames in `doc`, those there now and those to come. */
  start(doc: Document): () => void {
    return watchOwnFrames(doc, this.follow);
  }

  private readonly follow = (win: Window): (() => void) => {
    const frames = withLeeway(this.controlOf(win), win.document);
    const motion = new MotionHold(
      () => win.document.getAnimations(),
      () => [...win.document.querySelectorAll('video')],
    );
    const page = new IdleMotion(
      motion,
      frames,
      () => pageSettled(frames, win),
      (held) => {
        this.pages.set(page, held);
        this.onChange();
      },
    );
    this.pages.set(page, false);
    return () => {
      page.sync(true);
      this.pages.delete(page);
      this.onChange();
    };
  };

  private controlOf(win: Window): FrameControl | null {
    const control = this.controls.get(win.document) ?? takeFrames(win);
    if (control) this.controls.set(win.document, control);
    return control;
  }

  /** Whether anything in any of them is held now. */
  get holding(): boolean {
    for (const held of this.pages.values()) if (held) return true;
    return false;
  }

  /** Hold what moves in them now. Safe to call again, which holds what has arrived or started since. */
  hold(): void {
    for (const page of [...this.pages.keys()]) {
      page.sync(false);
      page.sweep();
    }
  }

  release(): void {
    for (const page of [...this.pages.keys()]) page.sync(true);
  }
}
