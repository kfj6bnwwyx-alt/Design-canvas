import { useState } from 'react';
import { DEFAULT_OPTIONS } from '../shared/claude.ts';
import { OptionCount } from './OptionCount.tsx';
import type { SheetTarget } from './sheetRun.ts';
import type { ComponentOptionsApi } from './useComponentOptions.ts';

/** *Explore options* on a component's page: what to try, how many, and Claude draws them beside its sheet. */
export function ExploreOptions({
  options,
  target,
}: {
  options: ComponentOptionsApi;
  target: NonNullable<SheetTarget>;
}) {
  const [what, setWhat] = useState('');
  const [count, setCount] = useState(DEFAULT_OPTIONS);
  const { busy, drawing, explore } = options;
  const isBusy = busy || drawing;
  return (
    <section aria-label="Options" className="explore-section">
      <label>
        What should they try?
        <textarea
          rows={2}
          placeholder="Leave empty for clearly different ones"
          value={what}
          onChange={(e) => setWhat(e.target.value)}
        />
      </label>
      <div className="components-actions">
        <OptionCount count={count} onCount={setCount} />
        <button
          type="button"
          // Not `disabled` meanwhile: it would drop the focus to the page, where ⌫ is the board's.
          aria-disabled={isBusy || undefined}
          onClick={() => !isBusy && void explore(target, { what, count })}
        >
          Explore options
        </button>
      </div>
      <p className="components-count" role="status">
        {drawing ? 'Claude is drawing them…' : busy ? 'Getting its sheet ready…' : null}
      </p>
    </section>
  );
}
