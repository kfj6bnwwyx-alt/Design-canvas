// What a screen's label shows: its name, the page it's on, and small tags, as the shell's name bar does.

import { type FrameModel, frameLabel } from '../model/board.ts';
import { draftSlug } from '../shared/drafts.ts';
import type { ScreenSource } from '../shared/published.ts';
import { numbered } from '../shell/outline.ts';

export interface ScreenLabel {
  name: string;
  /** A variant's name is the thing being compared, and is set apart. */
  isVariant: boolean;
  /** The page; null for a draft, whose path is the canvas's own. */
  path: string | null;
  tags: { kind: 'draft' | 'ready'; text: string }[];
  /**
   * How what's shown differs from the screen on the canvas, as the publisher said: a short tag, and the sentence in
   * full for its tooltip and for screen readers. Null when there's nothing to say.
   */
  note: { tag: string; text: string } | null;
  size: string;
}

/** A variant's note says its edits aren't shown; any other note is just a note. */
const noteTag = (frame: FrameModel) => (frame.variant ? 'Unedited' : 'Note');

const isDraft = (frame: FrameModel, source: ScreenSource | undefined) =>
  !frame.optionOf && (source?.kind === 'draft' || draftSlug(frame.path) !== null);

/** `nth`: its number among the screens that read alike (`twinNumbers`), as the outline has it. */
export function screenLabel(
  frame: FrameModel,
  source: ScreenSource | undefined,
  size: { width: number; height: number },
  nth?: number,
): ScreenLabel {
  const draft = isDraft(frame, source);
  const tags: ScreenLabel['tags'] = [];
  if (draft) tags.push({ kind: 'draft', text: 'Draft' });
  if (frame.ready) tags.push({ kind: 'ready', text: 'Ready' });
  return {
    name: numbered(frameLabel(frame), nth),
    isVariant: !!frame.variant,
    path: draft ? null : frame.path,
    tags,
    note: source?.note ? { tag: noteTag(frame), text: source.note } : null,
    size: `${Math.round(size.width)}×${Math.round(size.height)}`,
  };
}
