// The state of the Components view: the list, its search, the component whose page is open. Asked as the view shows, and
// again as the project's code changes, what was there standing until the answer comes. None of it is saved.

import { type MutableRefObject, useEffect, useRef, useState } from 'react';
import type { ComponentDetail, ComponentList } from '../shared/components.ts';
import { askComponent, askComponents } from './componentsAsk.ts';
import { useServerEvent } from './serverEvents.ts';

export interface ComponentsApi {
  /** The canvas reads the project's code, so there is a view. */
  on: boolean;
  list: ComponentList | null;
  /** The server couldn't say. */
  failed: boolean;
  query: string;
  search: (query: string) => void;
  /** The component whose page is shown, once it has been read. */
  open: ComponentDetail | null;
  /** A page is wanted, read or not yet. */
  openId: string | null;
  loading: boolean;
  /** The name of one that went from the code while its page was open. */
  gone: string | null;
  show: (id: string) => void;
  back: () => void;
  /** Where the list was scrolled to, and the row last opened. */
  scroll: MutableRefObject<number>;
  last: string | null;
}

const nameIn = (id: string) => id.slice(id.lastIndexOf('#') + 1);

export function useComponents(on: boolean, showing: boolean, reveal: () => void): ComponentsApi {
  const [changes, setChanges] = useState(0);
  const changed = () => setChanges((n) => n + 1);
  useServerEvent('code-changed', changed);
  useServerEvent('board-now', changed);
  const [query, search] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const [gone, setGone] = useState<string | null>(null);
  const scroll = useRef(0);
  const [list, setList] = useState<ComponentList | null>(null);
  const [detail, setDetail] = useState<ComponentDetail | null>(null);
  const [failed, setFailed] = useState(false);
  const wanted = on && showing;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` says the code has changed since it was asked
  useEffect(() => {
    if (!wanted) return;
    let here = true;
    void askComponents().then((said) => {
      if (!here) return;
      setFailed(said === null);
      if (said) setList(said);
    });
    return () => {
      here = false;
    };
  }, [wanted, changes]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `changes` says the code has changed since it was asked
  useEffect(() => {
    if (!wanted || openId === null) return;
    let here = true;
    void askComponent(openId).then((said) => {
      if (!here) return;
      if (said === 'gone') {
        setGone(nameIn(openId));
        setOpenId(null);
      } else {
        setFailed(said === null);
        if (said) setDetail(said);
      }
    });
    return () => {
      here = false;
    };
  }, [wanted, openId, changes]);

  const open = openId !== null && detail?.id === openId ? detail : null;
  return {
    on,
    list,
    failed,
    query,
    search,
    open,
    openId,
    loading: openId !== null && !open,
    gone,
    show: (id) => {
      setOpenId(id);
      setLast(id);
      setGone(null);
      reveal();
    },
    back: () => setOpenId(null),
    scroll,
    last,
  };
}
