// Which edit the switch of a selected element acts on, how it stands, and what it says of that edit. Plain functions.

import type { EditPages } from '../model/editPages.ts';
import { editFor, isOwn, type TrackedEdit } from '../model/edits.ts';
import type { ComponentReach } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { elementLabel, tagOf } from './names.ts';

type Reach = ComponentReach['reach'];

export interface SwitchOn {
  /** The edit a change to the element goes into: its own, or another instance's that goes to every one. */
  edit?: TrackedEdit;
  /** That edit was made on another instance. */
  elsewhere: boolean;
  /** It is in the source and checked: a choice is for the change made next. */
  done: boolean;
}

export function switchOn(
  edits: TrackedEdit[],
  el: ElementSnapshot,
  group: string,
  pages: EditPages,
  verified: (t: TrackedEdit) => boolean,
  chosen: Reach | undefined,
): SwitchOn {
  const reachOf = () => (chosen ? ({ reach: chosen } as ComponentReach) : undefined);
  const edit = editFor(edits, el, group, {
    framework: 'unknown',
    css: 'none',
    idFor: () => '',
    pages,
    verified,
    reachOf,
  });
  return edit ? { edit, elsewhere: !isOwn(edit, el, pages), done: verified(edit) } : { elsewhere: false, done: false };
}

/** Which way the switch stands. */
export function standsAt({ edit, done }: SwitchOn, chosen: Reach | undefined): Reach {
  const had = edit?.edit.componentReach?.reach;
  return (done ? (chosen ?? had) : (had ?? chosen)) ?? 'every';
}

/** What it says besides: that the change was made elsewhere, or that the choice isn't for the change already made. */
export function switchNote({ edit, elsewhere, done }: SwitchOn, reach: Reach, component: string): string | null {
  const el = edit?.edit.element;
  if (!el) return null;
  if (elsewhere) {
    return `This change is on every ${component}. It was made on ${elementLabel(el.text, tagOf(el.html), el.classes)}`;
  }
  const had = edit.edit.componentReach?.reach;
  return done && had && had !== reach ? 'This is for your next change: the last one is in the code' : null;
}
