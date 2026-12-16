import { useEffect, useState } from 'react';
import type { Action } from '../shared/input.ts';
import { AddPagesForm } from './AddPagesForm.tsx';
import type { NewScreen } from './addPages.ts';
import type { FrameModel } from './board.ts';
import { DocIcon, DraftIcon, HeadingIcon, NoteIcon, PagesIcon, PlusIcon } from './icons.tsx';
import { useMenuNav } from './useMenuNav.ts';
import { useOutsideClose } from './useOutsideClose.ts';

/** What the menu adds in one click, each with the key that does the same. */
const ADDS: { action: Action; label: string; keys: string; title: string; Icon: typeof DocIcon }[] = [
  { action: 'add-draft', label: 'Draft', keys: 'D', title: "A screen that isn't in the app yet", Icon: DraftIcon },
  { action: 'add-note', label: 'Note', keys: 'N', title: 'A note on the board', Icon: NoteIcon },
  {
    action: 'add-heading',
    label: 'Heading',
    keys: '⇧H',
    title: 'A large label for a row or region, readable when the board is zoomed out',
    Icon: HeadingIcon,
  },
  { action: 'add-doc', label: 'Doc', keys: '⇧N', title: 'A page of Markdown kept in .canvas/docs/', Icon: DocIcon },
];

/** Closed, its list of things to add, or the pages to choose from. */
type Open = 'closed' | 'menu' | 'pages';

interface Props {
  frames: FrameModel[];
  /** Where the pages' sizes start: the size of the screen in use. */
  device: string;
  onAddScreens: (screens: NewScreen[]) => void;
  run: (action: Action) => void;
}

/**
 * Everything the board can be given but a screen, which keeps its own button: several pages at once, a draft, a note, a
 * document. One control, with the names written out, rather than four more icons in the toolbar.
 */
export function AddMenu({ frames, device, onAddScreens, run }: Props) {
  const [open, setOpen] = useState<Open>('closed');
  const close = () => setOpen('closed');
  const ref = useOutsideClose(open !== 'closed', close);
  const onKeyDown = useMenuNav(ref, open === 'menu');
  // The row that opened the pages is gone: the keyboard carries on in the list it opened.
  useEffect(() => {
    if (open === 'pages') ref.current?.querySelector<HTMLElement>('input, .hint')?.focus();
  }, [open, ref]);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the keys come up from the button and rows inside, which have the focus
    <div className="zoom-menu" ref={ref} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="tool"
        onClick={() => setOpen(open === 'closed' ? 'menu' : 'closed')}
        aria-haspopup="menu"
        aria-expanded={open !== 'closed'}
        aria-label="Add more"
        title="Add several pages, a draft, a note, a heading or a doc"
      >
        <PlusIcon />
      </button>
      {open === 'menu' && (
        <div className="menu add-menu" role="menu" aria-label="Add">
          <button
            type="button"
            role="menuitem"
            title="Several of the pages your screens link to"
            onClick={() => setOpen('pages')}
          >
            <PagesIcon />
            <span>Several pages…</span>
          </button>
          {ADDS.map(({ action, label, keys, title, Icon }) => (
            <button
              type="button"
              key={action}
              role="menuitem"
              title={title}
              onClick={() => {
                run(action);
                close();
              }}
            >
              <Icon />
              <span>{label}</span>
              <kbd>{keys}</kbd>
            </button>
          ))}
        </div>
      )}
      {open === 'pages' && (
        <AddPagesForm
          frames={frames}
          device={device}
          onAdd={(screens) => {
            onAddScreens(screens);
            close();
          }}
        />
      )}
    </div>
  );
}
