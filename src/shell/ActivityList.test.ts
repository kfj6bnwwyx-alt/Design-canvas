// @vitest-environment happy-dom
import { act, createElement, useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ActivityEvent } from '../shared/activity.ts';
import { draftPage } from '../shared/drafts.ts';
import { ActivityButton, ActivityList } from './ActivityList.tsx';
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
  onlyPage: false,
  setOnlyPage: () => {},
  see: () => {},
  shown: [event],
  unseen: 0,
  isCleared: false,
  clear: () => {},
  showEarlier: () => {},
  ...over,
});

/** The list with the tab chosen kept, as the hook keeps it. */
function Kept({ page, over }: { page: string; over?: Partial<ActivityViewApi> }) {
  const [onlyPage, setOnlyPage] = useState(false);
  return createElement(ActivityList, { view: api({ ...over, onlyPage, setOnlyPage }), page });
}

const list = (page: string, over?: Partial<ActivityViewApi>) => createElement(Kept, { page, over });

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

  it('a row about no element starts with where, not with a dot', () => {
    const where = (over: Partial<ActivityEvent>) => {
      const view = show('/a', { shown: [{ ...event, selector: '', text: '', ...over }] });
      const said = view.host.querySelector('.activity-where')?.textContent;
      done();
      done = () => {};
      return said;
    };
    expect(where({})).toBe('/a');
    expect(where({ variant: 'Variant A' })).toBe('Variant A · /a');
  });
});

describe('ActivityButton', () => {
  function button(over: Partial<ActivityViewApi>, waiting = false) {
    const view = render(createElement(ActivityButton, { view: api(over), name: 'Claude', waiting }));
    done = view.unmount;
    return view.host.querySelector('button') as HTMLButtonElement;
  }
  const badge = (b: Element) => b.querySelector('.activity-new')?.textContent;

  it('is named Activity, and says whether it shows', () => {
    const shut = button({ open: false });
    expect(shut.getAttribute('aria-label')).toBe('Activity');
    expect(shut.getAttribute('aria-pressed')).toBe('false');
    expect(badge(shut)).toBeUndefined();
    done();
    expect(button({ open: true, unseen: 2 }).getAttribute('aria-pressed')).toBe('true');
  });

  it('counts what is new while the list is not shown', () => {
    const b = button({ open: false, unseen: 2 });
    expect(b.getAttribute('aria-label')).toBe('Activity, 2 new');
    expect(badge(b)).toBe('2');
  });

  it('past 99 the badge says 99+, and the name keeps the number', () => {
    const b = button({ open: false, unseen: 100 });
    expect(b.getAttribute('aria-label')).toBe('Activity, 100 new');
    expect(badge(b)).toBe('99+');
  });

  it('cannot cover a yes Claude waits for', () => {
    const b = button({ open: false }, true);
    expect(b.disabled).toBe(true);
    expect(b.title).toBe('Answer Claude first');
  });
});
