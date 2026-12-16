// What utility classes do on this page, asked of it without touching it: each class goes on a box of the inspector's own
// that is outside the page's layout (fixed, off screen, no size, hidden) and under the root, so the page's stylesheets
// reach it and nothing it lays out moves. All the boxes go in under one container, in one insertion, and come out in the
// same task, so the page's observers hear two changes however many classes are asked, and the element is named
// `canvas-inspector-…` so the inspector's own watchers (pageStir.ts, snapshots) leave it out.

import { isProbeAsk, MAX_PROBE, type ProbeAnswer, type ProbeAsk } from '../shared/classProbe.ts';

const TAG = 'canvas-inspector-probe';
const CONTAINER_STYLE =
  'position:fixed;left:-99999px;top:-99999px;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict;';

/** A box with no class, and one for each ask: what a property comes to by default, and with the class. */
function boxes(doc: Document, asks: ProbeAsk[]) {
  const container = doc.createElement(TAG);
  container.setAttribute('style', CONTAINER_STYLE);
  container.setAttribute('aria-hidden', 'true');
  const plain = doc.createElement('div');
  const probes = asks.map((ask) => {
    const box = doc.createElement('div');
    box.className = ask.cls;
    return box;
  });
  container.append(plain, ...probes);
  return { container, plain, probes };
}

/**
 * What each class does to the property it is asked about, in the order asked: the computed value, or null when it comes
 * to what a box with no class has (the class is no rule of this page). Asks past `MAX_PROBE` and any that isn't one
 * are left out of the answer.
 */
export function probeClasses(doc: Document, asked: readonly unknown[]): ProbeAnswer[] {
  const asks = asked.filter(isProbeAsk).slice(0, MAX_PROBE);
  if (!asks.length) return [];
  const { container, plain, probes } = boxes(doc, asks);
  doc.documentElement.append(container);
  try {
    const base = plain.ownerDocument.defaultView?.getComputedStyle(plain);
    const view = doc.defaultView;
    if (!view || !base) return asks.map((a) => ({ cls: a.cls, value: null }));
    return asks.map((ask, i) => {
      const value = view.getComputedStyle(probes[i]).getPropertyValue(ask.prop).trim();
      return { cls: ask.cls, value: value && value !== base.getPropertyValue(ask.prop).trim() ? value : null };
    });
  } finally {
    container.remove();
  }
}
