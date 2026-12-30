import { useEffect, useState } from 'react';
import type { Owner } from '../shared/components.ts';
import { type Asked, askOwner, ownerKey } from './ownerAsk.ts';

export interface OwnerAnswer {
  /** No answer has come yet. */
  waiting: boolean;
  owner: Owner | null;
}

/** Where the selected element is written: asked once for each element, and an answer for another one is dropped. */
export function useOwner(frameId: string, el: Asked): OwnerAnswer {
  const key = ownerKey(frameId, el);
  const [said, setSaid] = useState<{ key: string; owner: Owner | null } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` says which element, and what of it, is asked about
  useEffect(() => {
    let here = true;
    void askOwner(el).then((owner) => here && setSaid({ key, owner }));
    return () => {
      here = false;
    };
  }, [key]);
  return said?.key === key ? { waiting: false, owner: said.owner } : { waiting: true, owner: null };
}
