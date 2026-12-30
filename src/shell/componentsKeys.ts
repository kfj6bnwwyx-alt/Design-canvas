// The keys of the Components view: ⌫ deletes nothing on the board from there, and Esc goes back a step.

import type { KeyboardEvent } from 'react';
import type { ComponentsApi } from './useComponents.ts';

export function componentsKeys(components: Pick<ComponentsApi, 'openId' | 'back'>, close: () => void) {
  return (e: KeyboardEvent): void => {
    const typing = e.target instanceof HTMLInputElement;
    if ((e.key === 'Delete' || e.key === 'Backspace') && !typing) e.stopPropagation();
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    e.preventDefault();
    if (components.openId !== null) components.back();
    else close();
  };
}
