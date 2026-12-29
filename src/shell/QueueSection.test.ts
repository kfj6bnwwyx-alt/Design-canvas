// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Turn } from '../shared/claude.ts';
import { QueueSection } from './QueueSection.tsx';
import { render } from './testRender.ts';

const turn = (status: Turn['status']): Turn => ({ id: 't1', prompt: 'first', status, parts: [], editable: true });

/** A change still being typed as its request starts, so it's offered back. */
function late() {
  const onKeep = vi.fn();
  const panel = (turns: Turn[]) =>
    createElement(
      'aside',
      { className: 'claude-side' },
      createElement(QueueSection, { turns, onReword: async () => false, onRemove: () => {}, onKeep }),
      createElement('div', { className: 'claude-compose' }, createElement('textarea')),
    );
  const view = render(panel([turn('queued')]));
  const press = (label: string) => {
    const button = [...view.host.querySelectorAll('button')].find((b) => b.textContent?.startsWith(label));
    act(() => {
      button?.focus();
      button?.click();
    });
  };
  press('Edit');
  const box = view.host.querySelector<HTMLTextAreaElement>('.claude-queue textarea') as HTMLTextAreaElement;
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.call(box, 'second');
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });
  view.rerender(panel([turn('running')]));
  return { view, press, onKeep };
}

describe('the late note’s buttons', () => {
  for (const label of ['Discard my change', 'Move it to the message box'])
    it(`leave the focus in the message box after ${label}`, () => {
      const { view, press } = late();
      press(label);
      expect(view.host.querySelector('[role="alert"]')).toBeNull();
      expect(document.activeElement).toBe(view.host.querySelector('.claude-compose textarea'));
      view.unmount();
    });
});
