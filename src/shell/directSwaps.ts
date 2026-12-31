// Which edits' rows offer to have the canvas write them, and what each says (SPEC.md section 6b, "Direct class swaps").
// Pure: `useDirectSwaps` asks the page and the server, `DirectNote` shows it.

import { sendState } from '../model/editSending.ts';
import { placed, type TrackedEdit } from '../model/edits.ts';
import {
  type DirectAnswer,
  NOT_A_SWAP,
  NOT_PUT_BACK,
  NOT_WRITTEN,
  PUT_BACK_NOTE,
  type SwapRefusal,
  swapsOf,
  WRITTEN_NOTE,
} from '../shared/directSwap.ts';
import type { Edit } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { parseSourcePlace } from '../shared/sourcePlace.ts';

/** What the source said of one edit as it stood: its place, or why it's Claude's. */
export interface Look {
  /** `lookKey` of the edit it was asked for. */
  key: string;
  answer: DirectAnswer;
  /** Elements on the page with the same tag and classes, itself included. */
  alike: number;
}

/** What a row says of having the canvas write its edit. */
export type DirectRow =
  | { kind: 'looking' }
  | { kind: 'refused'; why: string }
  | {
      kind: 'offer';
      /** `Apply directly`, or `Put back directly` for what undo left. */
      action: string;
      /** `Card.tsx:12`, or null while it isn't known. */
      place: string | null;
      /** The whole path, and what is swapped there. */
      title: string;
      alike: string | null;
      /** Why it can't be done just now. */
      blocked: string | null;
    };

/** What a look at the source was asked for: another change or element needs another. */
export const lookKey = (t: TrackedEdit): string => JSON.stringify([t.edit.changes, t.edit.element?.selector]);

/**
 * Whether an edit is one the canvas could be asked to write: an element's, in no variant and no version still to be
 * picked, that isn't in the source and isn't with Claude. One that failed isn't offered again: the same write would
 * fail again.
 */
export function mayBeDirect(t: TrackedEdit, sent: Edit | undefined, held: ReadonlySet<string>): boolean {
  if (!t.edit.element || t.group || t.notChosen || held.has(t.edit.id)) return false;
  return ['unsent', 'changed'].includes(sendState(t, sent)) && sent?.status !== 'pending';
}

/**
 * The edit with its element as the page has it now: what is looked for in the source is the classes it has today, and
 * where it says it is written may have moved since.
 */
export function asOnPage(
  edit: Edit,
  el: Pick<ElementSnapshot, 'classes' | 'text' | 'html' | 'similar' | 'leftOut' | 'source' | 'sourceWithin'>,
): Edit {
  if (!edit.element) return edit;
  const { classes, text, html, similar } = el;
  return { ...edit, element: { ...edit.element, ...placed(el), classes, text, html, leftOut: el.leftOut, similar } };
}

interface Standing {
  /** False while the app isn't answering. */
  appUp: boolean;
  /** The page of a screen that shows the element is there, `snapshot` if only its last-seen copy is, or nothing. */
  shown: 'live' | 'snapshot' | 'nowhere';
  /** An agent's run is going or queued. */
  working: boolean;
  agent: string;
}

/** Why an edit can't be written just now, or null: the change couldn't be checked, or an agent may be in the same file. */
export function whyBlocked({ appUp, shown, working, agent }: Standing): string | null {
  if (!appUp) return "The app isn't running, so the change couldn't be checked";
  if (shown === 'snapshot') return 'The screen shows a last-seen copy of the page, so the change could not be checked';
  if (shown === 'nowhere') return 'No screen shows this page, so the change could not be checked';
  return working ? `${agent} is working, or has something waiting, and may be changing the same file` : null;
}

/**
 * How many elements of the page a write may change: those the tag written to puts there, where the page says which tag
 * that is, or else those with the element's tag and classes, which may come from anywhere.
 */
export function alikeOf(el: Pick<ElementSnapshot, 'similar' | 'source' | 'fromSource'>, answer: DirectAnswer): number {
  const at = 'found' in answer && `${answer.found.file}:${answer.found.line}`;
  const place = parseSourcePlace(el.source);
  return at && place && at === `${place.file}:${place.line}` ? (el.fromSource ?? el.similar) : el.similar;
}

/** A refusal in a sentence for the row; null for an edit that is no class swap, whose row says nothing. */
export function refusedText({ refused: { reason, why, count } }: SwapRefusal): string | null {
  if (Object.hasOwn(NOT_A_SWAP, reason)) return null;
  if (Object.hasOwn(NOT_WRITTEN, reason)) return `Not written: ${why}.`;
  return `Can’t apply directly: ${why}${reason === 'several' ? ` (${count} found)` : ''}.`;
}

const baseName = (file: string): string => file.slice(file.lastIndexOf('/') + 1);

function offerOf(t: TrackedEdit, look: Look | undefined, blocked: string | null): DirectRow {
  const found = look && 'found' in look.answer ? look.answer.found : null;
  const swaps = found?.swaps.map(({ from, to }) => `${from} → ${to}`).join(', ');
  return {
    kind: 'offer',
    action: t.putBack ? 'Put back directly' : 'Apply directly',
    place: found && `${baseName(found.file)}:${found.line}`,
    title: found ? `Write ${swaps} in ${found.file}:${found.line}` : '',
    alike: look && look.alike > 1 ? `changes ${look.alike} like it` : null,
    blocked,
  };
}

/** What a row says, for an edit `mayBeDirect` lets through; null for nothing. */
export function directRow(t: TrackedEdit, look: Look | undefined, blocked: string | null): DirectRow | null {
  const known = look?.key === lookKey(t) ? look : undefined;
  if (known && 'refused' in known.answer) {
    const why = refusedText(known.answer);
    return why === null ? null : { kind: 'refused', why };
  }
  if (known) return offerOf(t, known, blocked);
  // Its classes may have changed since, which only the page can say; as they were, it is one or it isn't.
  if ('refused' in swapsOf(t.edit)) return null;
  return blocked ? offerOf(t, undefined, blocked) : { kind: 'looking' };
}

/** Whether the canvas wrote what an edit asks for, by the note it left. */
export const isWritten = (sent: Edit | undefined): boolean => !!sent?.note?.startsWith(WRITTEN_NOTE);

/** A write the page didn't show, in the short parts its row draws. */
export interface WrittenFailure {
  /** What became of the write. */
  label: string;
  /** The place it was put back at and the swap, or why it wasn't. */
  words: string;
  /** What the check measured, with nothing of how it was made; null where nothing was. */
  measured: string | null;
  /** The reason as it is kept, which the activity log and Claude are given. */
  whole: string;
}

/** What `failureReason` adds, in brackets, of what the page did before it was measured. */
const HOW_MEASURED = /(?: \(the page [^()]*\))+$/;
const noStop = (text: string): string => text.trim().replace(/\.$/, '');

/** An edit the canvas wrote and the page didn't show, once it was put back or couldn't be; null for any other. */
export function writtenFailure(sent: Edit | undefined): WrittenFailure | null {
  if (sent?.status !== 'failed' || !isWritten(sent)) return null;
  const whole = sent.reason ?? '';
  for (const said of [PUT_BACK_NOTE, NOT_PUT_BACK]) {
    const at = whole.lastIndexOf(said);
    if (at < 0) continue;
    return {
      label: said === PUT_BACK_NOTE ? 'Put back' : noStop(said).replace(/:$/, ''),
      words: noStop(whole.slice(at + said.length)),
      measured: noStop(whole.slice(0, at)).replace(HOW_MEASURED, '') || null,
      whole,
    };
  }
  return null;
}
