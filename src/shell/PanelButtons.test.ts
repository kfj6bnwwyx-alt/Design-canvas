// @vitest-environment happy-dom
import { type ComponentProps, createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { PanelButtons } from './PanelButtons.tsx';
import { render } from './testRender.ts';
import type { PanelsApi } from './usePanels.ts';

const closed = { shown: { claude: true, right: false }, view: 'controls' } as PanelsApi;

describe('the button over the board for the threads', () => {
  it('writes a count past 99 as the tab does, and says the number', () => {
    const props = { panels: closed, hidden: false, waiting: 0, openThreads: 120 } as ComponentProps<
      typeof PanelButtons
    >;
    const view = render(createElement(PanelButtons, props));
    const button = view.host.querySelector('.panel-comments');
    expect(button?.textContent).toBe('99+');
    expect(button?.getAttribute('aria-label')).toBe('Comments, 120 open');
    view.unmount();
  });
});
