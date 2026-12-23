// The pointer is on an element when it is picked, so what's measured then is its hover state. Once the pointer has left
// it, the page goes back to how it rests, often through a transition: this waits for that before it's measured again.

/** The CSS transitions running on the element or its ancestors, whose values it may inherit. */
function transitionsOn(el: Element): Animation[] {
  const running: Animation[] = [];
  for (let node: Element | null = el; node; node = node.parentElement) {
    for (const animation of node.getAnimations?.() ?? [])
      if ('transitionProperty' in animation) running.push(animation);
  }
  return running;
}

/**
 * Call `run` once the page has taken the pointer as gone and no transition is left on `el`. A tick goes first: the
 * event that says the pointer left comes before the styles it changes have started to move.
 */
export function onceAtRest(el: Element, run: () => void): void {
  setTimeout(() => {
    void Promise.allSettled(transitionsOn(el).map((a) => a.finished)).then(run);
  }, 0);
}
