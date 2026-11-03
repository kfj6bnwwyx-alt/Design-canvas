import { useEffect } from 'react';
import type { ThemeSwitch } from '../shared/context.ts';
import type { InspectMode } from '../shared/protocol.ts';
import type { FrameModel } from './board.ts';
import type { Inspectors } from './bridge.ts';

/** The mode and theme every screen shares. Returns how to tell a screen that has just loaded. */
export function useInspectorSettings(
  inspectors: Inspectors,
  frames: FrameModel[] | undefined,
  mode: InspectMode,
  theme: Exclude<ThemeSwitch, { kind: 'media' }> | null,
  themeChoice: string | null,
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

  return (frameId: string) => {
    inspectors.send(frameId, { type: 'set-mode', mode });
    if (theme && themeChoice !== null) inspectors.send(frameId, { type: 'set-theme', theme, value: themeChoice });
  };
}
