// Watching a document for changes, this page's or that of a frame inside it, without leaving a mark on the frame's. What
// an observer tells is made of the window its callback belongs to, and so is whatever is first read from it: an element
// of the frame nobody had touched yet would be one of this window's for good, the frame's own `el instanceof
// HTMLElement` false ever after, and one of the frame's own observers would be given the same records. So the callback
// has to be the frame's. A function can't be made there without `eval`, which a page's policy may forbid, but the
// browser's own `push` of its arrays is one: told of records, it puts them on the observer, where they're heard.

type Heard = (records: MutationRecord[]) => void;

/** An observer for `doc`, or null where its window has none (it is going away). */
export function observerFor(doc: Document, heard: Heard): MutationObserver | null {
  const win = doc.defaultView;
  if (!win?.MutationObserver) return null;
  if (doc === document) return new win.MutationObserver(heard);
  const observer = new win.MutationObserver(win.Array.prototype.push as unknown as MutationCallback);
  // As `push` is called: the observer is `this`, given the records and itself.
  Object.defineProperties(observer, {
    length: { get: () => 0, set: () => {} },
    0: { set: heard },
    1: { set: () => {} },
  });
  return observer;
}
