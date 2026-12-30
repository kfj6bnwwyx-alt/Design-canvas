// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ActivityEvent } from '../shared/activity.ts';
import { draftPage } from '../shared/drafts.ts';
import { ActivityList } from './ActivityList.tsx';
import { PageNameContext, pageName } from './pageName.ts';
import { render } from './testRender.ts';
import type { ActivityViewApi } from './useActivityView.ts';

const event: ActivityEvent = {
  at: new Date(Date.UTC(2026, 0, 1, 12)).toISOString(),
  who: { kind: 'person', name: 'A' },
  event: 'sent',
  page: '/a',
  selector: 'h1',
  text: '',
  changes: '',
};

const api = (over: Partial<ActivityViewApi> = {}): ActivityViewApi => ({
  open: true,
  setOpen: () => {},
  shown: [event],
  unseen: 0,
  isCleared: false,
  clear: () => {},
  showEarlier: () => {},
  ...over,
});

const list = (page: string, over?: Partial<ActivityViewApi>) => createElement(ActivityList, { view: api(over), page });

let done = () => {};
afterEach(() => done());

function show(page: string, over?: Partial<ActivityViewApi>) {
  const view = render(list(page, over));
  done = view.unmount;
  return view;
}

const tabs = (host: Element) => [...host.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
const thisPage = (host: Element) => tabs(host)[1];
const press = (button: HTMLButtonElement) => act(() => button.click());
const hint = (host: Element) => host.querySelector('.activity-empty')?.textContent;

describe('ActivityList', () => {
  it('the tabs are fixed words, whatever the page', () => {
    const view = show(draftPage('order-placed'));
    expect(tabs(view.host).map((t) => t.textContent)).toEqual(['All pages', 'This page']);
    expect(thisPage(view.host).title).toBe('Draft · order-placed');
  });

  it('with nothing listed there are no tabs', () => {
    const view = show('/a', { shown: [] });
    expect(view.host.querySelector('[role="radiogroup"]')).toBeNull();
    expect(hint(view.host)).toBe('Nothing yet: sending an edit starts the log.');
  });

  it('a page with no events says so while others have some', () => {
    const view = show('/b');
    press(thisPage(view.host));
    expect(view.host.querySelector('li')).toBeNull();
    expect(hint(view.host)).toBe('Nothing on this page yet.');
    expect(tabs(view.host)).toHaveLength(2);
  });

  it('the choice is kept while the list is empty', () => {
    const view = show('/a');
    press(thisPage(view.host));
    view.rerender(list('/a', { shown: [] }));
    view.rerender(list('/a'));
    expect(thisPage(view.host).getAttribute('aria-checked')).toBe('true');
  });

  it('an emptied list goes by the whole log', () => {
    const view = show('/a');
    press(thisPage(view.host));
    view.rerender(list('/a', { shown: [], isCleared: true }));
    expect(hint(view.host)).toBe('Nothing since you cleared it.');
  });

  it('a row on a draft says its name, never its address', () => {
    const path = draftPage('order-placed');
    const drafted = { shown: [{ ...event, page: path }] };
    const where = (host: Element) => host.querySelector('.activity-where')?.textContent;
    const view = show('/a', drafted);
    expect(where(view.host)).toBe('h1 · Draft · order-placed');
    expect(view.host.querySelector('li')?.outerHTML).not.toContain(path);
    const nameOf = (page: string) => pageName(page, [{ path, name: 'Order placed' }]);
    view.rerender(createElement(PageNameContext.Provider, { value: nameOf }, list('/a', drafted)));
    expect(where(view.host)).toBe('h1 · Draft · Order placed');
    expect(view.host.querySelector('li')?.outerHTML).not.toContain(path);
  });
});
