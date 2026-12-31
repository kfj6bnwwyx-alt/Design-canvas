import { useState } from 'react';
import { isOpenTurn, type Turn } from '../shared/claude.ts';
import { type ExploreDoors, exploreOptions, type Wish } from './exploreRun.ts';
import type { SheetTarget } from './sheetRun.ts';
import type { ComponentSheetApi } from './useComponentSheet.ts';
import { useLatest } from './useLatest.ts';

/** What the key of a request for options starts with, by which its run is known, after a reload too. */
const OPTIONS = 'options-';

type Component = NonNullable<SheetTarget>;

export interface ComponentOptionsApi {
  /** One was pressed, and the project is being read or its sheet made. */
  busy: boolean;
  /** Claude is drawing them. */
  drawing: boolean;
  explore: (target: Component, wish: Wish) => Promise<void>;
  notice: string | null;
  dismiss: () => void;
}

interface Options {
  turns: Turn[];
  doors: ExploreDoors;
  sheet: Pick<ComponentSheetApi, 'show' | 'making' | 'settled'>;
}

/** *Explore options* on a component's page: its sheet first where that isn't there, then the options. */
export function useComponentOptions({ turns, doors, sheet }: Options): ComponentOptionsApi {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const at = useLatest({ doors, sheet });
  const drawing = turns.some((t) => isOpenTurn(t) && t.making?.startsWith(OPTIONS));

  const end = (said: string | null) => {
    setNotice(said);
    setBusy(false);
  };
  const explore = async (target: Component, wish: Wish) => {
    if (busy || drawing) return;
    const { making } = at.current.sheet;
    if (making) return setNotice(`Claude is making the ${making}. Explore options again once it’s there.`);
    setNotice(null);
    setBusy(true);
    // *Show on a sheet* may have been pressed just before: it is on the board, or asked for, once that is over.
    await at.current.sheet.settled();
    const draw = () => exploreOptions(target, wish, `${OPTIONS}${crypto.randomUUID()}`.slice(0, 40), at.current.doors);
    const got = await draw();
    if (!got.sheetFirst) return end(got.said ?? null);
    const none = `No options of ${target.name} were drawn: its sheet isn’t whole.`;
    at.current.sheet.show(target, async (how) => {
      if (how === 'busy')
        return end(`Claude is making another sheet. Explore options of ${target.name} again once it’s there.`);
      if (how !== 'shown') return end(how === 'failed' ? none : null);
      const then = await draw();
      end(then.sheetFirst ? none : (then.said ?? null));
    });
  };
  return { busy, drawing, explore, notice, dismiss: () => setNotice(null) };
}
