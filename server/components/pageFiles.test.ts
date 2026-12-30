import { describe, expect, it } from 'vitest';
import { entryScripts, renderedIn, routedIn } from './pageFiles.ts';

describe('routedIn: what a routing file shows at an address', () => {
  it('takes a route element that is one tag', () => {
    const text = '<Route path="/" element={<Home />} />\n<Route element={<Settings tab="a" />} />';
    expect(routedIn(text).names).toEqual(['Home', 'Settings']);
    expect(routedIn("createBrowserRouter([{ element: <UI.Page a={{ b: '>' }} /> }])").names).toEqual(['UI.Page']);
  });

  it('takes no wrapper, and nothing from inside one', () => {
    const text = '<Route element={<Suspense fallback={<Spinner />}><Home /></Suspense>} />';
    expect(routedIn(text).names).toEqual([]);
  });

  it('takes Component and component, lazily loaded or not', () => {
    const text = "createBrowserRouter([{ Component: Home }, { lazy: () => import('./Late') }]);";
    expect(routedIn(text)).toEqual({ names: ['Home'], specifiers: ['./Late'] });
    const vue = "const routes = [{ component: About }, { component: () => import('./views/X.vue') }];";
    expect(routedIn(vue)).toEqual({ names: ['About'], specifiers: ['./views/X.vue'] });
  });

  it('takes nothing from a file with no router in it', () => {
    expect(routedIn('export const doc = { component: Card, element: <Icon /> };')).toEqual({
      names: [],
      specifiers: [],
    });
  });
});

describe('the entry', () => {
  it('reads the module scripts of index.html', () => {
    const html =
      '<script type="module" src="/src/main.tsx"></script><script src="/old.js"></script><script src="./b.ts" type="module"></script>';
    expect(entryScripts(html)).toEqual(['/src/main.tsx', './b.ts']);
  });

  it('reads what it renders', () => {
    expect(renderedIn('createRoot(x).render(<StrictMode><App /></StrictMode>)')).toEqual(['StrictMode', 'App']);
    expect(renderedIn('createApp(App).mount("#app")')).toEqual(['App']);
    expect(renderedIn('mount(App, { target })')).toEqual(['App']);
  });
});
