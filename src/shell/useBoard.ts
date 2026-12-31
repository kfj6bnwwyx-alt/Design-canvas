import { useCallback, useState } from 'react';
import type { ArrangeRequest } from '../shared/screenCommands.ts';
import type { NewScreen } from './addPages.ts';
import type { Board, CanvasItem, Connector, ConnectorEnd, Doc, FrameModel, Heading, Note } from './board.ts';
import type { OptionMark } from './boardChanges.ts';
import {
  copyOfFrame,
  newConnector,
  newNote,
  renamedVariant,
  screenOnPage,
  variantOfFrame,
  withConnector,
  withConnectorPatched,
  withDoc,
  withDocPatched,
  withDocRenamed,
  withFrame,
  withFrameChanged,
  withHeading,
  withHeadingPatched,
  withNote,
  withNotePatched,
  withoutFrames,
  withoutItem,
} from './boardChanges.ts';
import { type Clip, pasteOf } from './boardClipboard.ts';
import { arrangedBoard, docAt, headingAt, noteNear, screensAdded, sizesAdded, tidiedBoard } from './boardMaking.ts';
import { cardHeights } from './cardHeights.ts';
import { type Duplicate, docCopy, duplicateOf, withDuplicate } from './duplicates.ts';
import type { HeadingAlign, HeadingSize } from './headings.ts';
import type { NoteView } from './noteSpot.ts';
import type { Adopted } from './outsideBoard.ts';
import { type SizeRow, withDetached, withFrameMoved, withSizeRow } from './sizeSets.ts';
import { type StoryScreen, storySheet, withStorySheet } from './storySheet.ts';
import { useChanges } from './useChanges.ts';
import { type FrameSizesApi, useFrameSizes } from './useFrameSizes.ts';
import { type KeptNotice, useKeptBoard } from './useKeptBoard.ts';
import { useKeptEdits } from './useKeptEdits.ts';
import { type PlacedMoves, usePlacedScreens } from './usePlacedScreens.ts';
import { type MergedNotice, type SaveConflict, type ServerFixed, useSavedBoard } from './useSavedBoard.ts';

const TIDY_DURATION = 450;

/** The board for one target app, and the changes that can be made to it. */
export interface BoardApi extends FrameSizesApi {
  board: Board | null;
  /** The last change the server made to a save (`useSavedBoard`): undo's history takes it too. */
  serverFixed: ServerFixed | null;
  /** The last board taken from a change made outside the canvas (`useOutsideBoard`): undo's history starts from it. */
  outsideAdopted: Adopted | null;
  /** The project's board is newer than the one this tab loaded, and saving waits for a choice; null otherwise. */
  saveConflict: SaveConflict | null;
  /** What to tell the person while saves to the project keep failing (`saveNotice`); null when nothing is wrong. */
  saveTrouble: string | null;
  /** Another tab's changes were merged into this board (`useSavedBoard`); null once dismissed. */
  mergedNotice: MergedNotice | null;
  /** A board file on disk couldn't be read while running, and what a save did about it (`useKeptBoard`); null otherwise. */
  keptNotice: KeptNotice | null;
  /** The same of the saved edits' file (`useKeptEdits`). */
  editsNotice: ReturnType<typeof useKeptEdits>;
  /** Put the whole board back as it was (undo). */
  restore: (to: Board) => void;
  /** Screens are gliding into place after a tidy. */
  tidying: boolean;
  /** The last time screens the canvas placed were laid out again for their pages' heights: undo's history takes it too. */
  placementMoved: PlacedMoves | null;
  updateFrame: (id: string, patch: Partial<FrameModel>) => void;
  updateNote: (id: string, patch: Partial<Note>) => void;
  updateHeading: (id: string, patch: Partial<Heading>) => void;
  updateConnector: (id: string, patch: Partial<Connector>) => void;
  updateDoc: (id: string, patch: Partial<Doc>) => void;
  /** Every card for the document `from` showing it under its new name `to`. */
  renameDocCards: (from: string, to: string) => void;
  /** Move something; a screen in a size set takes the set with it unless it moves `alone` (Alt held). */
  moveItem: (item: CanvasItem, x: number, y: number, alone?: boolean) => void;
  /** A copy of a screen or note beside it (duplicates.ts). */
  addDuplicate: (item: CanvasItem) => Duplicate | null;
  /** A paste of what was copied (boardClipboard.ts): at `at` when that's free, else beside the original. */
  addPaste: (clip: Clip, at?: { x: number; y: number }) => Duplicate | null;
  /** `source`'s page at these sizes, in a row beside it and in a size set with it (sizeSets.ts). */
  addSizes: (source: FrameModel, devices: string[]) => SizeRow | null;
  /** Take a screen out of its size set. */
  detachSizes: (id: string) => void;
  addFrame: (like: FrameModel) => FrameModel | null;
  addVariant: (source: FrameModel, name?: string) => FrameModel | null;
  addScreen: (path: string, device: string, name?: string, option?: OptionMark, height?: number) => FrameModel | null;
  /** A screen made where it was drawn (drawnLanding.ts), its place and size already settled. */
  addDrawn: (frame: FrameModel) => FrameModel | null;
  renameVariant: (id: string, name: string) => void;
  addNote: (x: number, y: number) => Note | null;
  /** A note wanted at x, y, moved to the nearest spot not on top of another note or a card (noteSpot.ts). */
  addNoteNear: (x: number, y: number, view?: NoteView) => Note | null;
  /** A heading wanted at x, y, moved to the nearest spot clear of what's there (newCardSpot.ts, `freeHeadingAt`). */
  addHeadingNear: (
    x: number,
    y: number,
    more?: { text?: string; sub?: string; size?: HeadingSize; align?: HeadingAlign },
  ) => Heading | null;
  /** A card for the document in `slug`, its top left at x, y. */
  addDoc: (x: number, y: number, slug: string) => Doc | null;
  /** A card like this one beside it, for the copy of its document in `slug`; null with no room, or the card gone. */
  addDocCopy: (id: string, slug: string) => Doc | null;
  addConnector: (from: ConnectorEnd, to: ConnectorEnd) => Connector | null;
  /** Remove anything on the board, and the lines attached to it. The last screen stays; returns whether anything went. */
  removeItem: (item: CanvasItem) => boolean;
  /** Take several screens off the board at once, and the lines attached to them. */
  removeFrames: (ids: string[]) => void;
  /** Line screens up in a row, or a grid when the row would be very wide; `tidying` lets CSS glide them into place. */
  tidy: () => void;
  /** Several new screens, placed together. */
  addScreens: (screens: NewScreen[]) => FrameModel[];
  /** Stories, a row to a component under its name (storySheet.ts). */
  addStories: (screens: StoryScreen[]) => FrameModel[];
  /** Lay screens out in a grid, gliding into place like a tidy. */
  arrange: (request: ArrangeRequest) => void;
}

/** The board (screens, notes and lines) for one target app. See boardChanges.ts for what each change does to it. */
export function useBoard(target: string | null, project: string | null = null): BoardApi {
  const [board, setBoard, serverFixed, saveConflict, outsideAdopted, saveTrouble, mergedNotice] = useSavedBoard(
    target,
    project,
  );
  const keptNotice = useKeptBoard(!!target);
  const editsNotice = useKeptEdits(!!target);
  const [tidying, setTidying] = useState(false);
  const { latest, change } = useChanges(board, setBoard);
  /** Every change goes through here, building on the last, even one made in the same tick. */
  const changeBoard = useCallback((edit: (b: Board) => Board) => change((b) => b && edit(b)), [change]);
  const changeFrame = useCallback(
    (id: string, edit: (frame: FrameModel) => FrameModel) => changeBoard((b) => withFrameChanged(b, id, edit)),
    [changeBoard],
  );
  const frameSizes = useFrameSizes(target, board?.frames, changeFrame);
  const { sizes, pageSizes } = frameSizes;
  const glide = useCallback(() => {
    setTidying(true);
    setTimeout(() => setTidying(false), TIDY_DURATION);
  }, []);
  const placed = usePlacedScreens(board, pageSizes, changeBoard, glide);

  const updateFrame = (id: string, patch: Partial<FrameModel>) => changeFrame(id, (f) => ({ ...f, ...patch }));
  const updateNote = (id: string, patch: Partial<Note>) => changeBoard((b) => withNotePatched(b, id, patch));
  const updateHeading = (id: string, patch: Partial<Heading>) => changeBoard((b) => withHeadingPatched(b, id, patch));
  const updateDoc = (id: string, patch: Partial<Doc>) => changeBoard((b) => withDocPatched(b, id, patch));

  /** Put something new on the board, made from the board as it stands. */
  const added = <T>(make: (b: Board) => T, add: (b: Board, thing: T) => Board): T | null => {
    const base = latest.current;
    if (!base) return null;
    const thing = make(base);
    changeBoard((b) => add(b, thing));
    return thing;
  };

  return {
    board,
    serverFixed,
    outsideAdopted,
    saveConflict,
    saveTrouble,
    mergedNotice,
    keptNotice,
    editsNotice,
    restore: (to) => change(() => to),
    ...frameSizes,
    tidying,
    placementMoved: placed.moved,
    updateFrame,
    updateNote,
    updateDoc,
    updateHeading,
    renameDocCards: (from, to) => changeBoard((b) => withDocRenamed(b, from, to)),
    updateConnector: (id, patch) => changeBoard((b) => withConnectorPatched(b, id, patch)),
    // A connector has no position of its own: its ends move, by their handles or with what they're attached to.
    moveItem: (item, x, y, alone) => {
      if (item.kind === 'frame') changeBoard((b) => withFrameMoved(b, item.id, { x, y }, alone));
      else if (item.kind === 'note') updateNote(item.id, { x, y });
      else if (item.kind === 'doc') updateDoc(item.id, { x, y });
      else if (item.kind === 'heading') updateHeading(item.id, { x, y });
    },
    addFrame: (like) => added((b) => copyOfFrame(b, like, sizes, cardHeights.all()), withFrame),
    addScreens: (screens) =>
      added(
        (b) =>
          screensAdded(b, pageSizes, screens, (frames, origin) =>
            placed.trackGrid(frames, pageSizes, { by: 'page' }, origin),
          ),
        (b, frames) => frames.reduce(withFrame, b),
      ) ?? [],
    addStories: (screens) => {
      const sheet = added((b) => storySheet(b, pageSizes, screens, cardHeights.all()), withStorySheet);
      if (!sheet) return [];
      placed.trackGrid(sheet.frames, pageSizes, { by: 'page' }, sheet.origin, sheet.riding);
      return sheet.frames;
    },
    addDuplicate: (item) => {
      const copy = latest.current && duplicateOf(latest.current, item, sizes, cardHeights.all());
      if (copy) changeBoard((b) => withDuplicate(b, copy));
      return copy ?? null;
    },
    addPaste: (clip, at) => {
      const copy = latest.current && pasteOf(latest.current, clip, sizes, cardHeights.all(), at);
      if (copy) changeBoard((b) => withDuplicate(b, copy));
      return copy ?? null;
    },
    addSizes: (source, devices) =>
      devices.length
        ? added(
            (b) => sizesAdded(b, source, devices, pageSizes, (row, from) => placed.trackRow(row, from, pageSizes)),
            (b, row) => withSizeRow(b, source.id, row),
          )
        : null,
    detachSizes: (id) => changeBoard((b) => withDetached(b, id)),
    addVariant: (source, name) => added((b) => variantOfFrame(b, source, sizes, name, cardHeights.all()), withFrame),
    addScreen: (path, device, name, option, height) =>
      added((b) => screenOnPage(b, sizes, { path, device, name, height, ...option }, cardHeights.all()), withFrame),
    addDrawn: (frame) => added(() => frame, withFrame),
    renameVariant: (id, name) => changeFrame(id, (f) => renamedVariant(f, name)),
    addNote: (x, y) => added(() => newNote(x, y), withNote),
    addNoteNear: (x, y, view) => added((b) => noteNear(b, sizes, x, y, view), withNote),
    addHeadingNear: (x, y, more) => added((b) => headingAt(b, sizes, x, y, more), withHeading),
    addDoc: (x, y, slug) => added((b) => docAt(b, sizes, x, y, slug), withDoc),
    addDocCopy: (id, slug) => {
      const base = latest.current;
      const doc = base?.docs?.find((d) => d.id === id);
      const copy = base && doc && docCopy(base, doc, slug, sizes, cardHeights.all());
      if (copy) changeBoard((b) => withDoc(b, copy));
      return copy ?? null;
    },
    addConnector: (from, to) => added(() => newConnector(from, to), withConnector),
    removeItem: (item) => {
      const base = latest.current;
      if (!base || (item.kind === 'frame' && base.frames.length < 2)) return false;
      if (item.kind === 'frame') frameSizes.forget(item.id);
      changeBoard((b) => withoutItem(b, item.id));
      return true;
    },
    removeFrames: (ids) => {
      for (const id of ids) frameSizes.forget(id);
      changeBoard((b) => withoutFrames(b, ids));
    },
    tidy: () => {
      glide();
      changeBoard((b) => tidiedBoard(b, pageSizes));
    },
    arrange: (request) => {
      glide();
      changeBoard((b) =>
        arrangedBoard(b, pageSizes, request, (frames, origin, riding) =>
          placed.trackGrid(frames, pageSizes, request, origin, riding),
        ),
      );
    },
  };
}
