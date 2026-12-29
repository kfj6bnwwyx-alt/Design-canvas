import { type Dispatch, type SetStateAction, useCallback, useEffect, useRef, useState } from 'react';
import { loadAllMotion, saveAllMotion } from './allMotion.ts';
import type { PointerOver } from './askTarget.ts';
import { loadBar, saveBar } from './barSetting.ts';
import { type CopyAsk, newAsk, takeAsk } from './copyAsk.ts';
import { loadKeepLive, saveKeepLive } from './keepLive.ts';
import type { Tool } from './Stage.tsx';

/** The document card open over the board, read or being written. */
export interface OpenDoc {
  id: string;
  edit: boolean;
  /** Just made: writing starts at its title, ready to be typed over. */
  fresh?: boolean;
}

export interface UiApi {
  editingNote: string | null;
  setEditingNote: (id: string | null) => void;
  openDoc: OpenDoc | null;
  setOpenDoc: (open: OpenDoc | null) => void;
  tool: Tool;
  setTool: (tool: Tool) => void;
  spaceHeld: boolean;
  setSpaceHeld: (held: boolean) => void;
  uiHidden: boolean;
  toggleUi: () => void;
  hideUi: () => void;
  /** Show the interface if it's hidden, then run `then` once it's there: what it works through isn't mounted before. */
  showUiThen: (then: () => void) => void;
  help: boolean;
  setHelp: Dispatch<SetStateAction<boolean>>;
  /** Edits are limited to the device of the screen being edited. */
  scoped: boolean;
  setScoped: (scoped: boolean) => void;
  /** Screens nobody is using keep moving too, rather than having their endless motion held still. */
  allMotion: boolean;
  toggleAllMotion: () => void;
  /** Every screen stays a live page, though nobody is using it (resting.ts). */
  keepLive: boolean;
  toggleKeepLive: () => void;
  /** The bar of everyday controls at a picked element shows. */
  elementBar: boolean;
  toggleElementBar: () => void;
  themeChoice: string | null;
  setThemeChoice: (choice: string | null) => void;
  /** Goes up when a line's label should take focus. */
  labelFocus: number;
  focusLabel: () => void;
  /** The selection's name was asked to be copied (copyAsk.ts). */
  copySignal: CopyAsk | null;
  signalCopy: () => void;
  /** Goes up when the box for asking Claude should take focus. */
  askFocus: number;
  focusAsk: () => void;
  pointerOver: PointerOver | null;
  setPointerOver: (frameId: string, page: boolean, selection: boolean) => void;
}

/** What the shell itself is showing, as opposed to what's on the board. Signals go up to ask something to happen once. */
export function useUiState(): UiApi {
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [openDoc, setOpenDoc] = useState<OpenDoc | null>(null);
  const [tool, setTool] = useState<Tool>('inspect');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const afterShown = useRef<(() => void) | null>(null);
  const [scoped, setScoped] = useState(false);
  const [allMotion, setAllMotion] = useState(loadAllMotion);
  const [keepLive, setKeepLive] = useState(loadKeepLive);
  const [elementBar, setElementBar] = useState(() => loadBar());
  const [themeChoice, setThemeChoice] = useState<string | null>(null);
  const [labelFocus, setLabelFocus] = useState(0);
  const [copySignal, setCopySignal] = useState<CopyAsk | null>(null);
  const [askFocus, setAskFocus] = useState(0);
  const [pointerOver, setPointer] = useState<PointerOver | null>(null);
  // A name that shows has taken it by now (a child's effects run first): one that comes later copies nothing.
  useEffect(() => {
    takeAsk(copySignal);
  }, [copySignal]);
  // Screens report in any order, so leaving one only counts if the pointer hasn't already reached another.
  const setPointerOver = useCallback((frameId: string, page: boolean, selection: boolean) => {
    setPointer((now) => (page ? { frameId, selection } : now?.frameId === frameId ? null : now));
  }, []);
  // The panel and the ask box mount with the interface and take a signal sent as they mount for no signal at all, so what
  // needs them waits until they're there (a child's effects run before this one).
  useEffect(() => {
    if (uiHidden) return;
    const run = afterShown.current;
    afterShown.current = null;
    run?.();
  }, [uiHidden]);
  return {
    editingNote,
    setEditingNote,
    openDoc,
    setOpenDoc,
    tool,
    setTool,
    spaceHeld,
    setSpaceHeld,
    uiHidden,
    toggleUi: () => setUiHidden((h) => !h),
    hideUi: () => setUiHidden(true),
    showUiThen: (then) => {
      if (!uiHidden) return then();
      afterShown.current = then;
      setUiHidden(false);
    },
    help,
    setHelp,
    scoped,
    setScoped,
    allMotion,
    toggleAllMotion: () => {
      saveAllMotion(!allMotion);
      setAllMotion(!allMotion);
    },
    keepLive,
    toggleKeepLive: () => {
      saveKeepLive(!keepLive);
      setKeepLive(!keepLive);
    },
    elementBar,
    toggleElementBar: () => {
      saveBar(!elementBar);
      setElementBar(!elementBar);
    },
    themeChoice,
    setThemeChoice,
    labelFocus,
    focusLabel: () => setLabelFocus((n) => n + 1),
    copySignal,
    signalCopy: () => setCopySignal(newAsk()),
    askFocus,
    focusAsk: () => setAskFocus((n) => n + 1),
    pointerOver,
    setPointerOver,
  };
}
