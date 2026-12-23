import { describe, expect, it } from 'vitest';
import { MAX_MODULES } from '../shared/moduleList.ts';
import { ModuleList } from './pageModules.ts';

const APP = 'http://localhost:4401';
const entry = (path: string, initiatorType = 'script') => ({ name: new URL(path, APP).href, initiatorType });

describe('ModuleList', () => {
  it('lists what a Vite page loaded from its own origin, with no query', () => {
    const list = new ModuleList(APP);
    list.add([entry('/src/App.tsx?t=17')]);
    expect(list.list).toBeNull();
    expect(list.add([entry('/@vite/client'), entry('https://cdn.example/x.js'), entry('/src/a%20b.ts')])).toBe(true);
    expect(list.list).toEqual(['/src/App.tsx', '/@vite/client', '/src/a b.ts']);
    expect(list.add([entry('/src/App.tsx?t=18')])).toBe(false);
  });

  it('is no list once a worker or a frame loads code of its own, or it is too long', () => {
    for (const extra of [
      [entry('/src/w.ts?worker_file&type=module', 'other')],
      [entry('/inner.html', 'iframe')],
      Array.from({ length: MAX_MODULES }, (_, i) => entry(`/src/m${i}.ts`)),
    ]) {
      const list = new ModuleList(APP);
      list.add([entry('/@vite/client')]);
      expect(list.list).not.toBeNull();
      expect(list.add(extra)).toBe(true);
      expect(list.list).toBeNull();
    }
  });
});
