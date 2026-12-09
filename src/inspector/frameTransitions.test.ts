// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { finishShieldTransitions } from './frameTransitions.ts';

interface FakeTransition {
  transitionProperty: string;
  finished: boolean;
  finish(): void;
}

const transition = (property: string): FakeTransition => ({
  transitionProperty: property,
  finished: false,
  finish() {
    this.finished = true;
  },
});

/** A frame whose page runs these transitions on it (a `transition: all … allow-discrete`). */
function frame(tag: string, running: unknown[] | (() => unknown[])): Element {
  const el = document.createElement(tag);
  document.body.append(el);
  Object.defineProperty(el, 'getAnimations', {
    configurable: true,
    value: typeof running === 'function' ? running : () => running,
  });
  return el;
}

describe('finishShieldTransitions', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('finishes the frames’ transitions of what the shield sets, so the change is there at once', () => {
    const pointer = transition('pointer-events');
    const touch = transition('touch-action');
    const other = transition('opacity');
    frame('iframe', [pointer, touch, other]);
    const inEmbed = transition('pointer-events');
    frame('embed', [inEmbed]);
    finishShieldTransitions(document);
    expect([pointer.finished, inEmbed.finished]).toEqual([true, true]);
    // The page's own transitions go on as they were.
    expect([touch.finished, other.finished]).toEqual([false, false]);
  });

  it('leaves alone what isn’t a frame, and what the page put in the way', () => {
    const onDiv = transition('pointer-events');
    const div = document.createElement('div');
    Object.defineProperty(div, 'getAnimations', { value: () => [onDiv] });
    document.body.append(div);
    frame('iframe', () => {
      throw new Error('the page replaced it');
    });
    frame('object', [
      null,
      { transitionProperty: 'pointer-events' },
      {
        transitionProperty: 'pointer-events',
        finish: () => {
          throw new Error('nor this');
        },
      },
    ]);
    expect(() => finishShieldTransitions(document)).not.toThrow();
    expect(onDiv.finished).toBe(false);
  });

  it('reaches the frames in a component’s own tree', () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'open' });
    document.body.append(host);
    const pointer = transition('pointer-events');
    const el = document.createElement('iframe');
    Object.defineProperty(el, 'getAnimations', { value: () => [pointer] });
    root.append(el);
    finishShieldTransitions(root);
    expect(pointer.finished).toBe(true);
  });
});
