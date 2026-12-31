// What a component sheet's page has to show (SPEC.md "The component sheet"): each of its cells says when it is drawn,
// and why it failed or shows nothing. A cell is counted as showing only when it has said so and something in it is
// measured to show. Everything the page says is untrusted, and is cut.

import { isSheetRead, MAX_CELL_NAME, MAX_FAILED, MAX_WHY, type SheetRead, sheetAt } from '../shared/componentSheet.ts';
import type { InspectorMessage } from '../shared/protocol.ts';

const CELL = '[data-canvas-cell]';
const SAYS = ['data-canvas-cell', 'data-canvas-cell-ready', 'data-canvas-cell-error', 'data-canvas-cell-empty'];
const LOOK_MS = 300;
/** How long a page may have no cell before it is taken for one that didn't open. */
const NOTHING_MS = 8000;
/** A look may take a tenth of the time at most. */
const COST_FACTOR = 10;

const ITSELF = /^(img|svg|canvas|video|input|textarea|select|button|progress|meter|iframe|hr)$/;
const isClear = (color: string): boolean => color === 'transparent' || /^rgba\(.*, 0\)$|\/ 0\)$/.test(color);
const hasText = (el: Element): boolean =>
  [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && !!node.nodeValue?.trim());

/** Whether an element puts anything on the page itself, rather than only taking up room. */
function paints(el: Element): boolean {
  if (ITSELF.test(el.localName) || hasText(el)) return true;
  const look = getComputedStyle(el);
  if (!isClear(look.backgroundColor) || look.backgroundImage !== 'none' || look.boxShadow !== 'none') return true;
  return (['Top', 'Right', 'Bottom', 'Left'] as const).some(
    (side) => parseFloat(look[`border${side}Width`]) > 0 && !isClear(look[`border${side}Color`]),
  );
}

function isIn(el: Element, box: DOMRect): boolean {
  const own = el.getBoundingClientRect();
  const wide = Math.min(own.right, box.right) - Math.max(own.left, box.left);
  const tall = Math.min(own.bottom, box.bottom) - Math.max(own.top, box.top);
  return wide >= 1 && tall >= 1;
}

/** Whether anything in a cell shows inside its box, which cuts off the rest. */
function showsIn(cell: Element): boolean {
  const box = cell.getBoundingClientRect();
  if (box.width < 1 || box.height < 1) return false;
  const seen = { opacityProperty: true, visibilityProperty: true };
  return (
    hasText(cell) ||
    [...cell.querySelectorAll('*')].some((el) => isIn(el, box) && el.checkVisibility(seen) && paints(el))
  );
}

/** Why a cell doesn't show; '' when it does, and null while it hasn't said. */
function whyNot(cell: Element, shows: (cell: Element) => boolean): string | null {
  const error = cell.getAttribute('data-canvas-cell-error');
  if (error !== null) return error || 'It failed.';
  if (!cell.hasAttribute('data-canvas-cell-ready')) return null;
  return cell.getAttribute('data-canvas-cell-empty') || (shows(cell) ? '' : 'Nothing of it shows.');
}

export function readSheet(doc: Document, shows = showsIn): SheetRead {
  const read: SheetRead = { cells: 0, shown: 0, waiting: 0, failed: [] };
  for (const cell of doc.querySelectorAll(CELL)) {
    const why = whyNot(cell, shows);
    read.cells++;
    if (why === null) read.waiting++;
    else if (why === '') read.shown++;
    else if (read.failed.length < MAX_FAILED) {
      const name = (cell.getAttribute('data-canvas-cell') ?? '').slice(0, MAX_CELL_NAME);
      read.failed.push({ cell: name, why: why.slice(0, MAX_WHY) });
    }
  }
  return read;
}

/** Tells the board of a sheet's cells, as they come and change. On any other page it does nothing. */
export class SheetCells {
  private readonly watching: MutationObserver | null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private giveUp: ReturnType<typeof setTimeout> | undefined;
  /** Its script should have run by now: a page with no cell is one that didn't open. */
  private isLate = false;
  private told = '';
  private cost = 0;

  constructor(
    private readonly send: (msg: InspectorMessage) => void,
    path = location.pathname,
    private readonly shows: (cell: Element) => boolean = showsIn,
  ) {
    const isSheet = sheetAt(path) !== null;
    this.watching = isSheet ? new MutationObserver(() => this.lookLater()) : null;
    this.watching?.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: SAYS });
    if (!isSheet) return;
    this.lookLater();
    this.giveUp = setTimeout(() => {
      this.isLate = true;
      this.look();
    }, NOTHING_MS);
  }

  stop(): void {
    this.watching?.disconnect();
    clearTimeout(this.timer);
    clearTimeout(this.giveUp);
  }

  private lookLater(): void {
    this.timer ??= setTimeout(() => this.look(), Math.max(LOOK_MS, this.cost * COST_FACTOR));
  }

  private look(): void {
    this.timer = undefined;
    const from = performance.now();
    const sheet = readSheet(document, this.shows);
    this.cost = performance.now() - from;
    const told = JSON.stringify(sheet);
    if ((!sheet.cells && !this.isLate) || told === this.told || !isSheetRead(sheet)) return;
    this.told = told;
    this.send({ type: 'sheet-cells', sheet });
  }
}
