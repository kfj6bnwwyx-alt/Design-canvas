/**
 * A preview shows at once. A transition a write of one starts, on the element or anywhere it reaches, is ended: left to
 * run, what is measured next is a colour or a size on the way there, which the panel would take for the value.
 */
export function atOnce<T>(animations: () => Animation[] | undefined, write: () => T): T {
  const before = new Set(animations());
  const out = write();
  for (const a of animations() ?? []) if ('transitionProperty' in a && !before.has(a)) a.cancel();
  return out;
}
