import { useEffect, useState } from 'react';
import { ALL_LAYERS, type Layers, loadLayers, saveLayers } from './layers.ts';

/** Which kinds of things the board shows, remembered per browser. */
export function useLayers(target: string | null) {
  const [layers, setLayers] = useState<Layers>(ALL_LAYERS);

  useEffect(() => {
    if (target) setLayers(loadLayers(target));
  }, [target]);

  const change = (next: Layers) => {
    setLayers(next);
    if (target) saveLayers(target, next);
  };

  /** Using a tool or adding a note brings its kind back into view, so what's made is never invisible. */
  const show = (layer: keyof Layers) => {
    if (!layers[layer]) change({ ...layers, [layer]: true });
  };

  /** Returns the layers after the change. */
  const toggle = (layer: keyof Layers): Layers => {
    const next = { ...layers, [layer]: !layers[layer] };
    change(next);
    return next;
  };

  return { layers, show, toggle };
}
