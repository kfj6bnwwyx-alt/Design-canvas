import { type RefObject, useRef } from 'react';
import { leftInset } from './insets.ts';
import { type CameraApi, useCamera } from './useCamera.ts';

/** Breathing room between fitted content and the floating toolbar. */
const TOOLBAR_GAP = 8;

/**
 * The outline is a sibling of the stage, not in it, so it is found beside it and its box is what says whether it covers
 * the stage (insets.ts).
 */
function outlineInset(stage: HTMLElement | null, uiHidden: boolean): number {
  const outline = stage?.parentElement?.querySelector('.outline');
  if (uiHidden || !stage || !outline) return 0;
  return leftInset(stage.getBoundingClientRect(), outline.getBoundingClientRect(), TOOLBAR_GAP);
}

/** How far up from the stage's bottom edge the toolbar reaches. */
function toolbarInset(stage: HTMLElement | null, bar: HTMLElement | null, uiHidden: boolean): number {
  if (uiHidden || !stage || !bar) return 0;
  // Layout offsets ignore the slide-in transform, so this holds mid-animation too.
  return stage.clientHeight - bar.offsetTop + TOOLBAR_GAP;
}

export interface BoardCameraApi {
  viewport: RefObject<HTMLElement | null>;
  toolbar: RefObject<HTMLDivElement | null>;
  camera: CameraApi;
}

/** The camera, and the stage and toolbar it works around. */
export function useBoardCamera(uiHidden: boolean): BoardCameraApi {
  const viewport = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  // Fitting and bringing things into view keep clear of the floating toolbar and the outline, measured rather than assumed.
  const camera = useCamera(
    viewport,
    () => toolbarInset(viewport.current, toolbar.current, uiHidden),
    () => outlineInset(viewport.current, uiHidden),
  );
  return { viewport, toolbar, camera };
}
