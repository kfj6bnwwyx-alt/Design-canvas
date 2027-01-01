// The part of the JSX adapter that runs in the page, where React draws it: it answers what the canvas asks of a
// component (src/shared/componentsAsked.ts) from React's own record of what is on the page, which it only reads. It
// gives no component a prop, puts nothing on the page, and hears no render: until it's asked, all it does is keep which
// function is which component. Plain JavaScript, as it is served as it is written (../vite.ts). React 17 and later.

const ASKED = 'canvas-components-asked';
const MOST_LOOKED = 200_000;
/** What React keeps on the element, document or shadow root it draws into, with letters of its own after. */
const CONTAINER = '__reactContainer$';

/** What each component goes by, as `src/Card.tsx#Card`. */
const names = new WeakMap();
const known = new Set();

/** Say which of a file's values are its components. Said again after a change: what was drawn before it still counts. */
export function register(file, components) {
  for (const [name, value] of Object.entries(components)) {
    if (value === null || (typeof value !== 'function' && typeof value !== 'object')) continue;
    const key = `${file}#${name}`;
    known.add(key);
    names.set(value, (names.get(value) ?? new Set()).add(key));
  }
}

/** Every node React may draw into: the document, its elements, and those in open shadow roots. */
function* placesIn(root) {
  yield root;
  for (const el of root.querySelectorAll('*')) {
    yield el;
    if (el.shadowRoot) yield* placesIn(el.shadowRoot);
  }
}

/** What is drawn now into a node, or nothing for one React doesn't draw into. */
function drawnInto(node) {
  const key = Object.keys(node).find((k) => k.startsWith(CONTAINER));
  return key && node[key]?.stateNode?.current;
}

/** What is under one, in the order it's drawn, and not in those that `into` keeps out of. */
function* under(top, left, into = () => true) {
  const waiting = [top.child];
  while (waiting.length) {
    const fiber = waiting.pop();
    if (!fiber) continue;
    if (left.looked-- <= 0) {
      left.more = true;
      return;
    }
    yield fiber;
    waiting.push(fiber.sibling);
    if (into(fiber)) waiting.push(fiber.child);
  }
}

const isElement = (fiber) => typeof fiber.type === 'string';
const isText = (fiber) => fiber.type === null && fiber.stateNode?.nodeType === 3;
/** Sent by a server and not yet taken over, so what is in it isn't known. */
const isWaiting = (fiber) => typeof fiber.elementType === 'symbol' && !!fiber.memoizedState?.dehydrated;

const namesOf = (fiber) => [names.get(fiber.elementType), names.get(fiber.type)].filter((n) => !!n);

function outermostOf(fiber, left) {
  const nodes = [];
  for (const in1 of under(fiber, left, (f) => !isElement(f))) {
    if (isElement(in1) || isText(in1)) nodes.push(in1.stateNode);
  }
  return nodes;
}

/** Every instance of one component, or null where that can't be told. */
function find(key) {
  if (!known.has(key)) return null;
  const roots = Array.from(placesIn(document), drawnInto).filter((root) => !!root);
  if (!roots.length) return null;
  const left = { looked: MOST_LOOKED, more: false };
  const instances = [];
  let unsure = false;
  for (const root of roots) {
    for (const fiber of under(root, left)) {
      if (isWaiting(fiber)) left.more = true;
      const called = namesOf(fiber).find((n) => n.has(key));
      if (!called) continue;
      unsure ||= called.size > 1;
      instances.push(outermostOf(fiber, left));
    }
  }
  return { instances, more: left.more, unsure };
}

function answer({ detail }) {
  if (typeof detail?.answer !== 'function') return;
  let found = null;
  try {
    found = find(`${detail.file}#${detail.name}`);
  } catch {
    // A React that keeps its record another way: not known, and nothing of the app's to hear of.
  }
  detail.answer(found);
}

// A worker may load a component's file too, and has no page.
if (typeof document !== 'undefined') document.addEventListener(ASKED, answer);
