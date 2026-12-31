import type { View } from '../model/viewport.ts';

/**
 * The camera's view, held apart from React's state. It changes every frame of a pan, and only what's drawn on the stage
 * follows it (`useView`), so the rest of the shell doesn't render along with it.
 */
export class ViewStore {
  private readonly listeners = new Set<() => void>();

  constructor(private view: View) {}

  get = (): View => this.view;

  set = (update: View | ((v: View) => View)): void => {
    const next = typeof update === 'function' ? update(this.view) : update;
    if (next === this.view) return;
    this.view = next;
    for (const listener of this.listeners) listener();
  };

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
}
