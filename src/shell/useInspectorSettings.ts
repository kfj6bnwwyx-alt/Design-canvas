import { useEffect } from 'react';
import type { FrameModel } from '../model/board.ts';
import type { ThemeSwitch } from '../shared/context.ts';
import type { InspectMode } from '../shared/protocol.ts';
import type { Inspectors } from './bridge.ts';

/** The mode, theme and motion every screen shares. Returns how to tell a screen that has just loaded. */
export function useInspectorSettings(
  inspectors: Inspectors,
  frames: FrameModel[] | undefined,
  mode: InspectMode,
  theme: Exclude<ThemeSwitch, { kind: 'media' }> | null,
  themeChoice: string | null,
  /** Hold still the endless motion in screens nobody is using. */
  holdMotion: boolean,
) {
  // Screens that load later get the theme on `ready`.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberately not re-sent when screens change
  useEffect(() => {
    if (!theme) return;
    for (const f of frames ?? []) inspectors.send(f.id, { type: 'set-theme', theme, value: themeChoice });
  }, [themeChoice, theme, inspectors]);

  // Screens that load later get the mode on `ready`.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberately not re-sent when screens change
  useEffect(() => {
    for (const f of frames ?? []) inspectors.send(f.id, { type: 'set-mode', mode });
  }, [mode, inspectors]);

  // Screens that load later are told on `ready`.
  // biome-ignore lint/correctness/useExhaustiveDependencies: deliberately not re-sent when screens change
  useEffect(() => {
    for (const f of frames ?? []) inspectors.send(f.id, { type: 'set-motion', hold: holdMotion });
  }, [holdMotion, inspectors]);

  return (frameId: string) => {
    inspectors.send(frameId, { type: 'set-mode', mode });
    inspectors.send(frameId, { type: 'set-motion', hold: holdMotion });
    if (theme && themeChoice !== null) inspectors.send(frameId, { type: 'set-theme', theme, value: themeChoice });
  };
}
