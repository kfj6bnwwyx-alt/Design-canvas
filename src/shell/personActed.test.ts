// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { handleInspectorMessage, type MessageContext } from './inspectorMessages.ts';

it('a key in a page ends what Claude is doing for undo, only when focus is in that screen', () => {
  const personActed = vi.fn();
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const ctx = { boards: { board: null }, inspectors: { iframe: () => iframe }, personActed };
  const say = (type: 'keyed' | 'pressed') =>
    handleInspectorMessage('f1', { type }, 'http://localhost:4420', ctx as unknown as MessageContext);
  say('keyed');
  // Nor a press, with the pointer nowhere near.
  say('pressed');
  expect(personActed).not.toHaveBeenCalled();
  iframe.focus();
  say('keyed');
  expect(personActed).toHaveBeenCalledOnce();
  iframe.remove();
});
