import { useSyncExternalStore } from 'react';
import { MAX_CELLS, MAX_EACH, NEEDS_STORYBOOK, type SheetRead } from '../shared/componentSheet.ts';
import { sheetReads, showText } from './sheetReads.ts';
import type { SheetTarget } from './sheetRun.ts';
import type { ComponentSheetApi } from './useComponentSheet.ts';

interface Props {
  sheet: ComponentSheetApi;
  target: SheetTarget;
  /** How many components there are, for a sheet of them all. */
  total?: number;
  /** What the page of its sheet on the board says of its cells. */
  read: SheetRead | null;
}

function Failed({ failed }: Pick<SheetRead, 'failed'>) {
  if (!failed.length) return null;
  return (
    <ul className="sheet-failed" aria-label="Doesn’t show">
      {failed.map(({ cell, why }, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a page may give two the same name
        <li key={i}>
          <span className="part-name">{cell}</span>
          <span className="part-takes">{why}</span>
        </li>
      ))}
    </ul>
  );
}

/** How many examples a sheet has no room for. One made of stories is only as full as the board. */
function leftOut({ sheet: { can, plan }, target, total = 0 }: Omit<Props, 'read'>): number {
  if (target) return plan?.left ?? 0;
  return can?.way === 'page' ? Math.max(0, total - MAX_EACH) : 0;
}

/** *Show on a sheet*, for one component or for them all, and what the sheet on the board shows of it. */
export function SheetSection({ sheet, target, total, read }: Props) {
  const { can, making, starting } = sheet;
  const none = can?.way === 'none';
  const left = leftOut({ sheet, target, total });
  const said = showText(read);
  const isBusy = starting || making !== null;
  return (
    <section aria-label="Sheet" className="sheet-section">
      <div className="components-actions">
        <button
          type="button"
          disabled={!can || none}
          // Not `disabled` meanwhile: it would drop the focus to the page, where ⌫ is the board's.
          aria-disabled={isBusy || undefined}
          title={none ? NEEDS_STORYBOOK : undefined}
          onClick={() => !isBusy && sheet.show(target)}
        >
          Show on a sheet
        </button>
      </div>
      {none && can.why && <p className="components-note">{can.why}</p>}
      <p className="components-count" role="status">
        {making ? `Claude is making the ${making}…` : said}
      </p>
      {read && !read.waiting && <Failed failed={read.failed} />}
      {left > 0 && (
        <p className="components-note">
          A sheet has room for {target ? MAX_CELLS : MAX_EACH} examples. {left} more {left === 1 ? 'is' : 'are'} left
          out.
        </p>
      )}
    </section>
  );
}

/** The same, following what the sheet's page says. */
export function SheetOnBoard({ frameId, ...props }: Omit<Props, 'read'> & { frameId: string | null }) {
  const read = useSyncExternalStore(sheetReads.subscribe, () => (frameId === null ? null : sheetReads.of(frameId)));
  return <SheetSection {...props} read={read} />;
}
