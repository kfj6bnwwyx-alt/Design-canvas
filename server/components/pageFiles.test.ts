import { describe, expect, it } from 'vitest';
import { entryScripts, frameworkRoutes, mountsIn, renderedIn, routedIn } from './pageFiles.ts';

describe('routedIn: what a routing file shows at an address', () => {
  it('takes a route element that is one tag', () => {
    const text = '<Route path="/" element={<Home />} />\n<Route element={<Settings tab="a" />} />';
    expect(routedIn(text).names).toEqual(['Home', 'Settings']);
    expect(routedIn("createBrowserRouter([{ element: <UI.Page a={{ b: '>' }} /> }])").names).toEqual(['UI.Page']);
  });

  it('says that any of what a route shows together may be the page', () => {
    const text = '<Route element={<Suspense fallback={<Spinner />}><Home /></Suspense>} />';
    expect(routedIn(text)).toEqual({
      names: [],
      specifiers: [],
      maybe: { names: ['Suspense', 'Spinner', 'Home'], specifiers: [] },
      around: { names: ['Suspense'], specifiers: [] },
    });
    expect(routedIn('<Route path="/a" element={ok ? <A /> : <B />} />').maybe?.names).toEqual(['A', 'B']);
    expect(routedIn('<PrivateRoute path="/a" element={<A />} />').maybe?.names).toEqual(['A']);
  });

  it('says that what has other routes inside it may be a page', () => {
    const tags =
      '<Route element={<Layout />}><Route path="/a" element={<A />} /></Route><Route path="/b" element={<B />} />';
    expect(routedIn(tags)).toMatchObject({ names: ['A', 'B'], maybe: { names: ['Layout'], specifiers: [] } });
    const objects = 'useRoutes([{ element: <Layout />, children: [{ index: true, element: <A /> }] }]);';
    expect(routedIn(objects)).toMatchObject({ names: ['A'], maybe: { names: ['Layout'], specifiers: [] } });
  });

  const around = (text: string) => routedIn(text).around?.names ?? [];
  const route = (element: string) => `<Route path="/" element={${element}} />`;

  it('says what goes around a route’s component: each tag that holds the next and nothing else', () => {
    expect(around(route('<RequireAuth><Home /></RequireAuth>'))).toEqual(['RequireAuth']);
    expect(around(route('(\n <A to={1}>\n <B>\n <C />\n </B>\n </A>\n )'))).toEqual(['A', 'B']);
    expect(around("createBrowserRouter([{ path: '/', element: <Guard><Home /></Guard> }])")).toEqual(['Guard']);
  });

  it('says nothing goes around where what is shown could be either', () => {
    for (const element of [
      '<A><B /><C /></A>',
      '<A><div><B /></div></A>',
      '<A>text<B /></A>',
      '<A><B /></A> && <C />',
      'ok ? <A /> : <B />',
      '<A><B>hi</B></A>',
    ]) {
      expect(around(route(element))).toEqual([]);
    }
    // Another's tag, and an object that is only maybe a route: what they do with it isn't known.
    expect(around('<PrivateRoute path="/" element={<A><B /></A>} />')).toEqual([]);
    expect(around('createRouter(); call({ element: <A><B /></A> });')).toEqual([]);
  });

  it('says that what holds other routes goes around them', () => {
    const tags = '<Route element={<Guard><Layout /></Guard>}><Route path="/a" element={<A />} /></Route>';
    expect(around(tags)).toEqual(['Guard', 'Layout']);
    expect(around('useRoutes([{ element: <Layout />, children: [{ index: true, element: <A /> }] }]);')).toEqual([
      'Layout',
    ]);
    const vue = "const routes = [{ component: () => import('./Shell.vue'), children: [] }];";
    expect(routedIn(vue).around).toEqual({ names: [], specifiers: ['./Shell.vue'] });
    const either = '<Route element={ok ? <A /> : <B />}><Route path="/a" element={<C />} /></Route>';
    expect(around(either)).toEqual([]);
  });

  it('takes component= from a route only', () => {
    const text = '<><Box component={Card} /><Route path="/" component={Home} /></>; call(1, { component: Pill });';
    expect(routedIn(text)).toMatchObject({ names: ['Home'], maybe: { names: ['Pill'], specifiers: [] } });
  });

  it('says when it cannot read what a route shows, and not for markup written there', () => {
    expect(routedIn('<Route path="/a" element={pages.a} />').unread).toBe(true);
    expect(routedIn('<Route path="/a" element={<p>hi</p>} />')).toEqual({ names: [], specifiers: [] });
  });

  it('gives the address of a route whose path is whole', () => {
    const text =
      "createBrowserRouter([{ path: '/orders/:id', element: <Order /> }, { path: 'late', element: <Late /> }]);";
    expect(routedIn(text).addresses).toEqual({ Order: '/orders/:id' });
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

describe("frameworkRoutes: React Router's routes.ts", () => {
  it('takes the files it names, and what goes round others as what may be a page', () => {
    const text = [
      "export default [index('routes/home.tsx'), route('about', './routes/about.tsx'),",
      "  layout('routes/shell.tsx', [route('inside', 'routes/inside.tsx')]),",
      "  route('team', 'routes/team.tsx', { id: 'team' }, [index('routes/members.tsx')]),",
      '];',
    ].join('\n');
    expect(frameworkRoutes(text)).toEqual({
      names: [],
      specifiers: ['./routes/home.tsx', './routes/about.tsx', './routes/inside.tsx', './routes/members.tsx'],
      maybe: { names: [], specifiers: ['./routes/shell.tsx', './routes/team.tsx'] },
      around: { names: [], specifiers: ['./routes/shell.tsx', './routes/team.tsx'] },
      addresses: { './routes/home.tsx': '/', './routes/about.tsx': '/about' },
    });
  });
});

describe('the entry', () => {
  it('knows a file that puts something on the page itself', () => {
    expect(mountsIn('createRoot(x).render(<App />)')).toBe(true);
    expect(mountsIn('chart.mount(x); wrapper.render();')).toBe(false);
  });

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
