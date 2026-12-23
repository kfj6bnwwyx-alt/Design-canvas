// What Show similar hears beyond the page's own observer (redraw.ts), which watches the document only: changes inside
// open shadow roots, those there as it starts, those made later and those in what is added (shadowWatch.ts).

import { pageChanged } from './pageStir.ts';
import { ShadowWatch } from './shadowWatch.ts';

const EVERYTHING: MutationObserverInit = { subtree: true, childList: true, attributes: true, characterData: true };

/** Call `changed` when something changes in an open shadow root, until the function returned is called. */
export function watchShadowChanges(changed: () => void, doc: Document = document): () => void {
  const observer = new MutationObserver((records) => {
    roots.added(records);
    // The document's own changes are the redraw loop's to hear.
    if (pageChanged(records.filter((r) => r.target.getRootNode() !== doc))) changed();
  });
  const roots = new ShadowWatch(observer, EVERYTHING);
  // For the roots in what the page adds, declared in its markup.
  observer.observe(doc.documentElement, { subtree: true, childList: true });
  roots.start(doc);
  return () => {
    roots.stop();
    observer.disconnect();
  };
}
