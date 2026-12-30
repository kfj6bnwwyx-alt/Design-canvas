// Which edit the switch of a selected element acts on, how it stands, and what it says of that edit. Plain functions.

import type { ComponentReach } from '../shared/edit.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { EditPages } from './editPages.ts';
import { editFor, onPage, onSiblingOf, type TrackedEdit } from './edits.ts';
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

/** Whether the edit was made on this very element, in whatever screen it is. */
function isOwn(t: TrackedEdit, el: ElementSnapshot, pages: EditPages): boolean {
  if (t.elementId === el.id) return true;
  return t.edit.element?.selector === el.selector && (onPage(t, el.page) || onSiblingOf(t, el, pages));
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
