// @vitest-environment happy-dom
// What's typed in the box at what's selected outlives the box: one that fails is drawn afresh.
import { act, createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { AskBar } from './AskBar.tsx';
import { render } from './testRender.ts';

const box = { x: 0, y: 0, width: 200, height: 100 };
const bar = () =>
  createElement(AskBar, {
    target: { page: '/', device: 'Mobile', name: 'Mobile /' },
    box,
    iconBox: box,
    pointerOn: true,
    view: { x: 0, y: 0, z: 1 },
    stage: document.body,
    unavailable: null,
    focusSignal: 0,
    choosesRun: false,
    onAsk: async () => true,
  } as unknown as Parameters<typeof AskBar>[0]);

const open = (host: HTMLElement) => act(() => host.querySelector<HTMLButtonElement>('.ask-icon')?.click());
const field = (host: HTMLElement) => host.querySelector('textarea') as HTMLTextAreaElement;

describe('the text typed in the box for asking', () => {
  it('is there when the box is drawn afresh', () => {
    const first = render(bar());
    open(first.host);
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(field(first.host), 'roomier');
      field(first.host).dispatchEvent(new Event('input', { bubbles: true }));
    });
    first.unmount();
    const again = render(bar());
    open(again.host);
    expect(field(again.host).value).toBe('roomier');
    again.unmount();
  });
});
