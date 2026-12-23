// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onceAtRest } from './atRest.ts';

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

const transition = (finished: Promise<unknown>) => ({ transitionProperty: 'color', finished }) as unknown as Animation;

describe('onceAtRest', () => {
  it('waits for the transitions of the element and its ancestors, not for other animations', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div><button></button></div>';
    const button = document.querySelector('button') as HTMLElement;
    let done = () => {};
    const parents = new Promise<void>((resolve) => {
      done = resolve;
    });
    button.getAnimations = () => [{ finished: new Promise(() => {}) } as unknown as Animation];
    (button.parentElement as HTMLElement).getAnimations = () => [transition(parents)];
    const run = vi.fn();
    onceAtRest(button, run);
    await vi.advanceTimersByTimeAsync(0);
    expect(run).not.toHaveBeenCalled();
    done();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('still runs when a transition is cancelled', async () => {
    vi.useFakeTimers();
    const el = document.createElement('p');
    el.getAnimations = () => [transition(Promise.reject(new Error('cancelled')))];
    const run = vi.fn();
    onceAtRest(el, run);
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);
  });
});
