import { useCallback, useState } from 'react';
import type { PointerOver } from './askTarget.ts';
import type { Tool } from './Stage.tsx';

export type PanelView = 'design' | 'comments' | 'claude';

/** What the shell itself is showing, as opposed to what's on the board. Signals go up to ask something to happen once. */
export function useUiState() {
  const [editingNote, setEditingNote] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('inspect');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [uiHidden, setUiHidden] = useState(false);
  const [help, setHelp] = useState(false);
  const [scoped, setScoped] = useState(false);
  const [themeChoice, setThemeChoice] = useState<string | null>(null);
  const [panelView, setPanelView] = useState<PanelView>('design');
  const [labelFocus, setLabelFocus] = useState(0);
  const [copySignal, setCopySignal] = useState(0);
  const [askFocus, setAskFocus] = useState(0);
  const [pointerOver, setPointer] = useState<PointerOver | null>(null);
  // Screens report in any order, so leaving one only counts if the pointer hasn't already reached another.
  const setPointerOver = useCallback((frameId: string, page: boolean, selection: boolean) => {
    setPointer((now) => (page ? { frameId, selection } : now?.frameId === frameId ? null : now));
  }, []);
  return {
    editingNote,
    setEditingNote,
    tool,
    setTool,
    spaceHeld,
    setSpaceHeld,
    uiHidden,
    toggleUi: () => setUiHidden((h) => !h),
    help,
    setHelp,
    scoped,
    setScoped,
    themeChoice,
    setThemeChoice,
    panelView,
    setPanelView,
    labelFocus,
    focusLabel: () => setLabelFocus((n) => n + 1),
    copySignal,
    signalCopy: () => setCopySignal((n) => n + 1),
    askFocus,
    focusAsk: () => setAskFocus((n) => n + 1),
    pointerOver,
    setPointerOver,
  };
}
