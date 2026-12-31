// The page of component sheets as Claude is given it to write (SPEC.md "The component sheet"): the canvas writes none of
// a project's source itself. Only the examples, `CELLS`, are about the project. The rest keeps each in its own box, and
// has the page say of each whether it shows (src/inspector/sheetCells.ts reads that).

import { ALL_PAGE, SHEET_FOLDER, SHEET_MARK } from '../../src/shared/componentSheet.ts';

/** The line of the script that the examples go in place of. */
export const CELLS_HERE = '  // The examples go here.';
export const STYLES_HERE = "// The app's own stylesheets go here, imported as its entry imports them.";

/** Every sheet's page is the same: the script goes by the name it is under. */
export const SHEET_PAGE = `<!-- ${SHEET_MARK}: this project's components, for development only. No build should take it. -->
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Component sheet</title>
  </head>
  <body>
    <div id="canvas-sheet"></div>
    <script
      type="module"
      src="./sheet.tsx"
      onerror="document.getElementById('canvas-sheet').textContent = 'This sheet does not open: its script, or a file it takes in, is gone or has an error.'"
    ></script>
  </body>
</html>
`;

export const SHEET_CODE = `// ${SHEET_MARK}: this project's components, for development only. No build should take it.
// Delete the folder ${SHEET_FOLDER} whenever you like: the canvas asks for them again when a sheet is wanted.
// @ts-nocheck
/* eslint-disable */
// biome-ignore-all lint: made for the canvas
import * as React from 'react';
import ReactDOM from 'react-dom';
import { createRoot } from 'react-dom/client';
${STYLES_HERE}

const CELLS = [
${CELLS_HERE}
];

// Nothing from here on is about this project.

const LAYOUT =
  '[data-canvas-sheet]{padding:24px;display:grid;gap:32px}' +
  '[data-canvas-all]{grid-template-columns:repeat(auto-fill,minmax(280px,1fr))}' +
  '[data-canvas-name]{font:600 14px/1.4 system-ui;margin:0_0_8px}' +
  '[data-canvas-said]{font:12px/1.4 system-ui;opacity:.7;max-width:480px;overflow-wrap:anywhere}' +
  '[data-canvas-rows]{display:grid;gap:16px;align-items:start;justify-content:start}' +
  '[data-canvas-all]_[data-canvas-rows]{justify-content:stretch}' +
  '[data-canvas-cell]{contain:paint;position:relative;box-sizing:border-box;padding:12px;min-height:48px}';

/** The name of the page this is on, which says what to show. */
const PAGE = location.pathname.split('/').pop().replace('.html', '') || '${ALL_PAGE}';
const isAll = PAGE === '${ALL_PAGE}';

/** The examples to show: one component's, or the one that stands for each. */
function examples() {
  if (!isAll) return CELLS.filter((cell) => cell.page === PAGE);
  const standing = new Map();
  for (const cell of CELLS) {
    const had = standing.get(cell.component);
    if (!had || (cell.each && !had.each)) standing.set(cell.component, cell);
  }
  return [...standing.values()].sort((a, b) => a.component.localeCompare(b.component));
}

/** What a component writes to the browser's storage stays in this page: the app has the same storage. */
function keepStorage() {
  const kept = new Map([localStorage, sessionStorage].map((storage) => [storage, new Map()]));
  const { getItem } = Storage.prototype;
  const put = (storage, key, value) => kept.get(storage)?.set(String(key), value);
  Storage.prototype.getItem = function (key) {
    const own = kept.get(this);
    return own?.has(String(key)) ? own.get(String(key)) : getItem.call(this, key);
  };
  Storage.prototype.setItem = function (key, value) {
    put(this, key, String(value));
  };
  Storage.prototype.removeItem = function (key) {
    put(this, key, null);
  };
  Storage.prototype.clear = function () {
    for (const key of [...Object.keys(this), ...(kept.get(this)?.keys() ?? [])]) put(this, key, null);
  };
}

/** A component that goes to another page as it opens would take the whole sheet with it. */
function keepPage() {
  history.pushState = history.replaceState = () => {};
  window.navigation?.addEventListener('navigate', (event) => {
    if (event.navigationType !== 'reload' && event.cancelable) event.preventDefault();
  });
}

/** Nothing takes the focus until someone presses something here; the cell that tried says so. */
function keepFocus() {
  let touched = false;
  const touch = (event) => {
    touched ||= event.isTrusted;
  };
  addEventListener('pointerdown', touch, true);
  addEventListener('keydown', touch, true);
  const tried = (el) => el.closest?.('[data-canvas-cell]')?.dispatchEvent(new Event('canvas-cell-focus'));
  const { focus } = HTMLElement.prototype;
  HTMLElement.prototype.focus = function (...how) {
    if (touched) focus.apply(this, how);
    else tried(this);
  };
  addEventListener(
    'focusin',
    ({ target }) => {
      if (touched || !target.closest?.('[data-canvas-cell]')) return;
      target.blur();
      tried(target);
    },
    true,
  );
}

const Box = React.createContext(null);
const { createPortal } = ReactDOM;

/** What is put at the end of the page goes in the cell it comes from. */
function InCell({ into, id, children }) {
  const box = React.useContext(Box);
  return createPortal(children, box && !box.contains(into) ? box : into, id);
}

let drewOutside = false;

/** What would be drawn over the whole page stays in its cell, or is kept from showing where the cell can't be told. */
function keepInCells(root) {
  ReactDOM.createPortal = (children, into, id) => React.createElement(InCell, { into, id }, children);
  HTMLDialogElement.prototype.showModal = function () {
    this.show();
  };
  HTMLElement.prototype.showPopover = function () {
    this.style.cssText += ';display:block';
  };
  HTMLElement.prototype.hidePopover = function () {
    this.style.setProperty('display', 'none');
  };
  const isOurs = (el) =>
    el === root || !(el instanceof HTMLElement) || /^(script|style|link|template|noscript|canvas-.*|vite-.*)$/.test(el.localName);
  const hide = (el) => {
    if (isOurs(el) || !el.checkVisibility({ visibilityProperty: true })) return;
    el.style.setProperty('display', 'none', 'important');
    drewOutside = true;
  };
  new MutationObserver((records) => {
    for (const record of records) record.addedNodes.forEach(hide);
  }).observe(document.body, { childList: true });
}

const isClear = (color) => color === 'transparent' || /^rgba\\(.*, 0\\)$|\\/ 0\\)$/.test(color);
const hasText = (el) => [...el.childNodes].some((node) => node.nodeType === 3 && node.data.trim() !== '');

/** Whether an element puts anything on the page itself. */
function paints(el) {
  if (/^(img|svg|canvas|video|input|textarea|select|button|progress|meter|iframe|hr)$/.test(el.localName)) return true;
  if (hasText(el)) return true;
  const look = getComputedStyle(el);
  if (!isClear(look.backgroundColor) || look.backgroundImage !== 'none' || look.boxShadow !== 'none') return true;
  return ['borderTop', 'borderRight', 'borderBottom', 'borderLeft'].some(
    (side) => parseFloat(look[side + 'Width']) > 0 && !isClear(look[side + 'Color']),
  );
}

function isIn(el, box) {
  const [a, b] = [el.getBoundingClientRect(), box.getBoundingClientRect()];
  const wide = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const tall = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  return wide >= 1 && tall >= 1;
}

const shows = (box) =>
  hasText(box) ||
  [...box.querySelectorAll('*')].some(
    (el) => isIn(el, box) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && paints(el),
  );

/** Room for what is placed over the page, or hangs below what opens it. */
function giveRoom(box) {
  const inside = [...box.querySelectorAll('*')].filter((el) => el.checkVisibility());
  const isOver = inside.some((el) => el.localName === 'dialog' || /^fix/.test(getComputedStyle(el).position));
  const top = box.getBoundingClientRect().top;
  const reach = Math.max(0, ...inside.map((el) => el.getBoundingClientRect().bottom - top + 12));
  const room = Math.min(640, isOver ? Math.max(480, reach) : reach);
  if (room > box.offsetHeight + 1) box.style.minHeight = room + 'px';
}

const EMPTY = 'It draws nothing as it opens here.';
const WAITING = 'It is still waiting for something, such as data.';
const OUTSIDE = 'It draws nothing in its cell. Something on this page drew outside every cell, and is kept from showing.';

/** Null while it isn't known, then whether it shows, looked at again for a while: some take their time. */
function useAnswer(box, isDrawn) {
  const [answer, setAnswer] = React.useState(null);
  React.useEffect(() => {
    if (!box) return;
    let looks = 0;
    const timer = setInterval(() => {
      looks++;
      if (!isDrawn) return looks >= 40 ? setAnswer(WAITING) : undefined;
      giveRoom(box);
      if (shows(box)) setAnswer('');
      else if (looks >= 12) setAnswer(drewOutside ? OUTSIDE : EMPTY);
      if (looks >= 60) clearInterval(timer);
    }, 250);
    return () => clearInterval(timer);
  }, [box, isDrawn]);
  return answer;
}

/** One that fails says why, and takes no other with it. */
class Boundary extends React.Component {
  state = { failed: false };
  componentDidCatch(error) {
    this.props.onFail(String(error?.message ?? error).slice(0, 200) || 'It failed.');
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

Boundary.getDerivedStateFromError = () => ({ failed: true });

function Drawn({ onDrawn, children }) {
  React.useEffect(onDrawn, []);
  return children;
}

function example(cell, onDrawn) {
  return React.lazy(async () => {
    const parts = await cell.load();
    const Example = () => cell.draw(parts);
    return {
      default: () => (
        <Drawn onDrawn={onDrawn}>
          <Example />
        </Drawn>
      ),
    };
  });
}

function Cell({ cell }) {
  const [box, setBox] = React.useState(null);
  const [error, setError] = React.useState(null);
  const [isDrawn, setDrawn] = React.useState(false);
  const [tookFocus, setTookFocus] = React.useState(false);
  const [Example] = React.useState(() => example(cell, () => setDrawn(true)));
  const answer = useAnswer(box, isDrawn);
  React.useEffect(() => {
    box?.addEventListener('canvas-cell-focus', () => setTookFocus(true));
  }, [box]);
  const why = error ?? (answer || null);
  // One that doesn't show may once its code is changed, which nothing would draw it again for.
  React.useEffect(() => {
    if (why === null) return;
    const again = () => location.reload();
    import.meta.hot?.on('vite:afterUpdate', again);
    return () => import.meta.hot?.off('vite:afterUpdate', again);
  }, [why === null]);
  const needs = [cell.needs ?? []].flat();
  const said = [
    why !== null && "Doesn't show here: " + why,
    needs.length > 0 && 'Shown inside ' + needs.join(', ') + '.',
    cell.unread && "Not all of its props could be read, so it's drawn with what is known.",
    tookFocus && 'It took the focus as it opened, and the page took it back.',
  ].filter(Boolean);
  return (
    <div>
      <div
        ref={setBox}
        style={cell.height ? { minHeight: cell.height } : undefined}
        data-canvas-cell={cell.name}
        data-canvas-cell-ready={error === null && answer !== null ? '' : undefined}
        data-canvas-cell-error={error ?? undefined}
        data-canvas-cell-empty={error === null && answer ? answer : undefined}
      >
        {box && (
          <Box.Provider value={box}>
            <Boundary onFail={setError}>
              <React.Suspense fallback={null}>
                <Example />
              </React.Suspense>
            </Boundary>
          </Box.Provider>
        )}
      </div>
      {said.map((line) => (
        <div key={line} data-canvas-said="">
          {line}
        </div>
      ))}
    </div>
  );
}

const Head = ({ text, at }) => (
  <div data-canvas-said="" style={at}>
    {text}
  </div>
);

/** One component: its variants down and its states across, or the one example of it. */
function Component({ name, cells, isOne }) {
  const rows = [...new Set(cells.map((cell) => cell.row))];
  const columns = [...new Set(cells.map((cell) => cell.column))];
  const isGrid = !isOne && (rows.length > 1 || columns.length > 1);
  const tracks = isGrid ? 'auto repeat(' + columns.length + ',fit-content(480px))' : 'minmax(0,1fr)';
  const at = (cell) => ({ gridRow: rows.indexOf(cell.row) + 2, gridColumn: columns.indexOf(cell.column) + 2 });
  return (
    <div>
      <div data-canvas-name="">{name}</div>
      <div data-canvas-rows="" style={{ gridTemplateColumns: tracks }}>
        {isGrid && columns.map((text, i) => <Head key={text} text={text} at={{ gridRow: 1, gridColumn: i + 2 }} />)}
        {isGrid && rows.map((text, i) => <Head key={text} text={text} at={{ gridRow: i + 2, gridColumn: 1 }} />)}
        {cells.map((cell) => (
          <div key={cell.name} style={isGrid ? at(cell) : undefined}>
            <Cell cell={cell} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Sheet() {
  const cells = examples();
  const names = [...new Set(cells.map((cell) => cell.component))];
  return (
    <div data-canvas-sheet="" data-canvas-all={isAll ? '' : undefined}>
      <style>{LAYOUT.replaceAll('_', ' ')}</style>
      {names.map((name) => (
        <Component key={name} name={name} cells={cells.filter((cell) => cell.component === name)} isOne={isAll} />
      ))}
    </div>
  );
}

// Run again in the same page, as when it's changed, it starts over: what it put in place is there once.
if (import.meta.env.DEV && window.canvasSheet) location.reload();
else if (import.meta.env.DEV) {
  window.canvasSheet = true;
  const root = document.getElementById('canvas-sheet');
  keepStorage();
  keepPage();
  keepFocus();
  keepInCells(root);
  createRoot(root).render(<Sheet />);
}
`;
