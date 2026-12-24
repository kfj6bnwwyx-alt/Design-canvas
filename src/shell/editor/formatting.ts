// The toolbar's commands, each with whether it's on where the cursor is.

import type { Editor } from '@tiptap/core';
import { safeHref } from '../../shared/markdown.ts';
import { itemAt, toggleTaskItem } from './mixedLists.ts';

export interface Format {
  name: string;
  /** What it shows: a letter or a short word. */
  label: string;
  keys?: string;
  isOn: (editor: Editor) => boolean;
  /** Whether it can be used where the cursor is; always, if it doesn't say. */
  can?: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
}

const chain = (editor: Editor) => editor.chain().focus();

export const FORMATS: Format[] = [
  {
    name: 'Bold',
    label: 'B',
    keys: '⌘B',
    isOn: (e) => e.isActive('bold'),
    run: (e) => chain(e).toggleBold().run(),
  },
  {
    name: 'Italic',
    label: 'I',
    keys: '⌘I',
    isOn: (e) => e.isActive('italic'),
    run: (e) => chain(e).toggleItalic().run(),
  },
  {
    name: 'Code',
    label: '</>',
    isOn: (e) => e.isActive('code'),
    run: (e) => chain(e).toggleCode().run(),
  },
  {
    name: 'Heading',
    label: 'H',
    isOn: (e) => e.isActive('heading'),
    run: (e) => chain(e).toggleHeading({ level: 2 }).run(),
  },
  {
    name: 'Bulleted list',
    label: '•',
    isOn: (e) => e.isActive('bulletList'),
    run: (e) => chain(e).toggleBulletList().run(),
  },
  {
    name: 'Numbered list',
    label: '1.',
    isOn: (e) => e.isActive('orderedList'),
    run: (e) => chain(e).toggleOrderedList().run(),
  },
  {
    name: 'Checklist',
    label: '☐',
    isOn: (e) => e.isActive('taskList'),
    run: (e) => chain(e).toggleTaskList().run(),
  },
  {
    name: 'Task item',
    label: '☑',
    isOn: (e) => itemAt(e.state.selection)?.node.type.name === 'taskItem',
    can: (e) => itemAt(e.state.selection) !== null,
    run: (e) =>
      chain(e)
        .command(({ tr }) => toggleTaskItem(tr))
        .run(),
  },
  {
    name: 'Quote',
    label: '❝',
    isOn: (e) => e.isActive('blockquote'),
    run: (e) => chain(e).toggleBlockquote().run(),
  },
];

/** The address of the link at the cursor, if there is one. */
export const linkAt = (editor: Editor): string => String(editor.getAttributes('link').href ?? '');

/**
 * Makes the selection a link to `address`, or the address itself a link where nothing is selected; an empty address
 * takes the link off. False, and nothing done, for an address that isn't absolute http(s).
 */
export function setLink(editor: Editor, address: string): boolean {
  const typed = address.trim();
  if (!typed) {
    chain(editor).extendMarkRange('link').unsetMark('link').run();
    return true;
  }
  const href = safeHref(typed);
  if (!href) return false;
  const { empty } = editor.state.selection;
  if (empty && !editor.isActive('link')) {
    chain(editor)
      .insertContent({ type: 'text', text: typed, marks: [{ type: 'link', attrs: { href } }] })
      .run();
  } else {
    chain(editor).extendMarkRange('link').setMark('link', { href }).run();
  }
  return true;
}
