// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { describe, expect, it } from 'vitest';
import type { ComponentDetail, ComponentList as List } from '../shared/components.ts';
import { ComponentPage } from './ComponentPage.tsx';
import { ComponentList } from './ComponentsView.tsx';
import { render } from './testRender.ts';

const detail: ComponentDetail = {
  id: 'src/ui/Button.tsx#Button',
  name: 'Button',
  file: 'src/ui/Button.tsx',
  line: 3,
  end: 9,
  page: false,
  maybePage: false,
  uses: ['src/pages/Orders.tsx', 'src/pages/Home.tsx'],
  about: null,
  parts: [
    { name: 'variant', kind: 'variant', values: ['primary', 'ghost'], used: [], inCode: 0, unset: 3 },
    { name: 'disabled', kind: 'state', used: [{ value: 'true', count: 2 }], inCode: 0, unset: 1 },
  ],
  unread: true,
  partial: false,
  countable: 'yes',
  tokens: ['--accent', '--unknown'],
  usedIn: [
    { file: 'src/pages/Orders.tsx', count: 3, route: '/orders' },
    { file: 'src/ui/Card.tsx', count: 0 },
  ],
};

function page(more: Partial<Parameters<typeof ComponentPage>[0]> = {}) {
  const went: string[] = [];
  const view = render(
    createElement(ComponentPage, {
      detail,
      canAsk: true,
      onBoard: {
        onEdit: null,
        text: '9 on 4 screens',
        outlined: false,
        canOutline: true,
        onOutline: () => went.push('outline'),
        onGo: () => went.push('go'),
      },
      tokens: new Set(['--accent']),
      screenOf: (route) => (route === '/orders' ? 'f1' : null),
      onBack: () => went.push('back'),
      onScreen: (id) => went.push(id),
      onToken: (name) => went.push(name),
      onDescribe: () => went.push('describe'),
      ...more,
    }),
  );
  const press = (label: string) => {
    const button = [...view.host.querySelectorAll('button')].find((b) => b.textContent?.includes(label));
    act(() => button?.click());
    return !!button;
  };
  return { ...view, went, press };
}

describe('ComponentPage', () => {
  it('says each part with a state as on or off, and what could not be read', () => {
    const { host, unmount } = page();
    const said = host.textContent ?? '';
    expect(said).toContain('primary, ghost');
    expect(said).toContain('on or off');
    expect(said).toContain('See the file');
    expect(said).toContain('Used in 2 files');
    expect(said).not.toContain('Slots');
    unmount();
  });

  it('goes to a page on the board and a token the page declares; other files are text', () => {
    const { went, press, unmount, host } = page();
    expect(press('src/pages/Orders.tsx')).toBe(true);
    expect(press('--accent')).toBe(true);
    expect(press('--unknown')).toBe(false);
    expect(press('src/ui/Card.tsx')).toBe(false);
    expect(host.textContent).toContain('×3');
    expect(press('Ask Claude to describe it')).toBe(true);
    expect(went).toEqual(['f1', '--accent', 'describe']);
    unmount();
  });

  it('says where it is on the board, with a button to outline them and one to go to one', () => {
    const { went, press, unmount, host } = page();
    expect(host.textContent).toContain('9 on 4 screens');
    expect([press('Outline them'), press('Go to one')]).toEqual([true, true]);
    expect(went).toEqual(['outline', 'go']);
    unmount();
  });

  it('shows a description instead of asking for one, and takes the focus on its way back', () => {
    const { host, press, unmount } = page({ detail: { ...detail, about: 'The main action.' } });
    expect(host.textContent).toContain('The main action.');
    expect(press('Ask Claude')).toBe(false);
    expect((document.activeElement as HTMLElement).getAttribute('aria-label')).toBe('Back to the components');
    unmount();
  });
});

describe('ComponentList', () => {
  const list: List = {
    components: [{ id: 'a#A', name: 'A', file: 'a.tsx', uses: 1 }],
    complete: false,
    more: 0,
  };
  const shown = (over: Partial<Parameters<typeof ComponentList>[0]>) => {
    const view = render(
      createElement(ComponentList, {
        list,
        failed: false,
        query: '',
        gone: null,
        scroll: { current: 0 },
        last: null,
        onSearch: () => {},
        onShow: () => {},
        ...over,
      }),
    );
    const said = view.host.textContent ?? '';
    view.unmount();
    return said;
  };

  it('says how many files use each, and in one line that not all was read', () => {
    expect(shown({})).toContain('Used in at least 1 file');
    expect(shown({ list: { ...list, complete: true } })).toContain('Used in 1 file');
    expect(shown({})).toContain('Not all of the project’s code could be read');
  });

  it('says none was found, none matches, or the one that went', () => {
    expect(shown({ list: { components: [], complete: true, more: 0 } })).toContain('No components found');
    expect(shown({ query: 'zz' })).toContain('No components match');
    expect(shown({ gone: 'Card' })).toContain('Card is no longer in the project’s code');
  });
});
