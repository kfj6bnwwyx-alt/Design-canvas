import { useEffect, useRef, useState } from 'react';
import type { NewScreen } from '../model/addPages.ts';
import type { FrameModel } from '../model/board.ts';
import { FULL_BOARD } from '../model/duplicates.ts';
import type { StoryScreen } from '../model/storySheet.ts';
import type { Action } from '../shared/input.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { AddPagesForm } from './AddPagesForm.tsx';
import { AddStoriesForm } from './AddStoriesForm.tsx';
import { onAddPages } from './addPagesAsk.ts';
import { DocIcon, DraftIcon, FrameIcon, HeadingIcon, NoteIcon, PagesIcon, PlusIcon, StatesIcon } from './icons.tsx';
import { NewScreenForm } from './NewScreenForm.tsx';
import { useMenuNav } from './useMenuNav.ts';
import type { NewScreenApi } from './useNewScreen.ts';
import { useOutsideClose } from './useOutsideClose.ts';
import { type SpotFor, useSpotOver } from './useSpotOver.ts';
import { useStories } from './useStories.ts';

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

/** Closed, its list of things to add, the pages or a Storybook's states to choose from, or one screen's size and page. */
type Open = 'closed' | 'menu' | 'pages' | 'stories' | 'size';

interface Props {
  frames: FrameModel[];
  /** Where the pages' sizes start: the size of the screen in use. */
  device: string;
  onAddScreens: (screens: NewScreen[]) => void;
  onAddStories: (screens: StoryScreen[]) => void;
  /** One screen at a size of one's choosing. */
  newScreen: NewScreenApi;
  /** Where the form for one goes over the board, when where it'll land is in view. */
  spotFor: SpotFor;
  run: (action: Action) => void;
}

/**
 * Everything the board can be given but a screen, which keeps its own button: several pages at once, a draft, a note, a
 * document. One control, with the names written out, rather than four more icons in the toolbar.
 */
export function AddMenu({ frames, device, onAddScreens, onAddStories, newScreen, spotFor, run }: Props) {
  const [open, setOpen] = useState<Open>('closed');
  // The pages another part of the board asked the form to open with.
  const [asked, setAsked] = useState<string[]>([]);
  const close = () => {
    setOpen('closed');
    setAsked([]);
  };
  useEffect(
    () =>
      onAddPages((pages) => {
        setAsked(pages);
        setOpen('pages');
      }),
    [],
  );
  const ref = useOutsideClose(open !== 'closed', close);
  const onKeyDown = useMenuNav(ref, open === 'menu');
  const statesRow = useRef<HTMLButtonElement>(null);
  const stories = useStories(open === 'menu', statesRow);
  const [sizeForm, sizeAt] = useSpotOver(open === 'size', ref, spotFor);
  // The row that opened the pages or the size is gone: the keyboard carries on in what it opened.
  useEffect(() => {
    if (open === 'pages' || open === 'stories') ref.current?.querySelector<HTMLElement>('input, .hint')?.focus();
    if (open === 'size') ref.current?.querySelector<HTMLElement>('select, input, textarea')?.focus();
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
          {/* First, so that coming late it moves no row: the menu opens upwards. */}
          {stories.length > 0 && (
            <button
              ref={statesRow}
              type="button"
              role="menuitem"
              title="The states your Storybook has stories of, as screens"
              onClick={() => setOpen('stories')}
            >
              <StatesIcon />
              <span>Component states…</span>
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            title="Several of the pages your screens link to"
            onClick={() => setOpen('pages')}
          >
            <PagesIcon />
            <span>Several pages…</span>
          </button>
          <button
            type="button"
            role="menuitem"
            title={frames.length >= MAX_SCREENS ? FULL_BOARD : 'One screen, at a size and height you choose'}
            disabled={frames.length >= MAX_SCREENS}
            onClick={() => setOpen('size')}
          >
            <FrameIcon />
            <span>Screen at a size…</span>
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
      {open === 'size' && (
        <div ref={sizeForm} style={sizeAt} className="menu" role="dialog" aria-label="Screen at a size">
          <NewScreenForm
            frames={frames}
            sizeFrom={device}
            noApp={newScreen.noApp}
            unavailable={newScreen.unavailable}
            onPage={(path, size) => {
              if (size) newScreen.addPageAtSize(size, path);
              close();
            }}
            onDraft={(prompt, size) => {
              if (size) void newScreen.addDraftAtSize(size, prompt);
              close();
            }}
          />
        </div>
      )}
      {open === 'stories' && (
        <AddStoriesForm
          stories={stories}
          frames={frames}
          onAdd={(screens) => {
            onAddStories(screens);
            close();
          }}
        />
      )}
      {open === 'pages' && (
        <AddPagesForm
          asked={asked}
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
