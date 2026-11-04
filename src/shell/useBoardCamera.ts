import { type RefObject, useRef } from 'react';
import { type CameraApi, useCamera } from './useCamera.ts';

/** Breathing room between fitted content and the floating toolbar. */
const TOOLBAR_GAP = 8;

export interface BoardCameraApi {
  viewport: RefObject<HTMLElement | null>;
  toolbar: RefObject<HTMLDivElement | null>;
  camera: CameraApi;
}

/** The camera, and the stage and toolbar it works around. */
export function useBoardCamera(uiHidden: boolean): BoardCameraApi {
  const viewport = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  // Fitting keeps clear of the floating toolbar, measured rather than assumed.
  // Layout offsets ignore the slide-in transform, so this holds mid-animation too.
  const camera = useCamera(viewport, () => {
    const bar = toolbar.current;
    const stage = viewport.current;
    return uiHidden || !bar || !stage ? 0 : stage.clientHeight - bar.offsetTop + TOOLBAR_GAP;
  });
  return { viewport, toolbar, camera };
}
