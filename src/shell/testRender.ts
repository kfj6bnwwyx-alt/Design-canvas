// Rendering in a unit test (under happy-dom). Tests are .ts, so they build elements with createElement.
import { act, createElement, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export function render(node: ReactNode) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  return {
    host,
    rerender: (next: ReactNode) => act(() => root.render(next)),
    unmount: () => {
      act(() => root.unmount());
      host.remove();
    },
  };
}

function HookHost<T>({ useIt, result }: { useIt: () => T; result: { current: T } }) {
  result.current = useIt();
  return null;
}

/** A hook in a component of its own: `current` is what it returned last, and `rerender` renders it again. */
export function renderHook<T>(useIt: () => T) {
  const result = { current: undefined as T };
  const element = () => createElement(HookHost<T>, { useIt, result });
  const view = render(element());
  return { result, rerender: () => view.rerender(element()), unmount: view.unmount };
}

/** Type into a controlled input: React hears a value only when it was set past its own setter. */
export function type(input: HTMLInputElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
