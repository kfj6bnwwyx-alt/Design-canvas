import { describe, expect, it } from 'vitest';
import { hasBase, routerMode, routesInSource } from './routerSource.ts';
import { joinPath, pagesOf } from './routeTree.ts';

const pages = (src: string) => pagesOf(routesInSource(src));

describe('pagesOf', () => {
  it('joins nested paths, takes index routes as their parent, and leaves param routes out', () => {
    const leaf = (path: string | null, extra = {}) => ({
      path,
      children: [],
      ...extra,
    });
    expect(
      pagesOf([
        {
          path: '/',
          children: [
            leaf(null, { index: true }),
            leaf('orders'),
            leaf('orders/:id'),
            {
              path: 'settings',
              children: [leaf(null, { index: true }), leaf('profile')],
            },
            { path: 'admin', children: [leaf('users')] },
            { path: null, children: [leaf('about')] },
            leaf('*'),
            leaf('old', { unknown: true }),
          ],
        },
      ]),
    ).toEqual(['/', '/orders', '/settings', '/settings/profile', '/admin/users', '/about']);
  });

  it('joins absolute and doubled slashes', () => {
    expect(joinPath('/a', 'b/')).toBe('/a/b');
    expect(joinPath('/a', '/b')).toBe('/b');
    expect(joinPath('', 'x')).toBe('/x');
  });
});

describe('React Router objects', () => {
  it('reads createBrowserRouter with nested children and an index route', () => {
    const src = `
      const router = createBrowserRouter([
        { path: '/', element: <Layout />, children: [
          { index: true, element: <Home /> },
          { path: 'orders', element: <Orders />, loader: async () => fetch('/x, y') },
          { path: 'orders/:id', element: <Order /> },
          { path: 'account', children: [{ path: 'billing', element: <Billing /> }, { index: true, element: <A /> }] },
          { path: '*', element: <NotFound /> },
        ]},
      ]);`;
    expect(pages(src)).toEqual(['/', '/orders', '/account', '/account/billing']);
  });

  it('follows a variable the router is made from, and takes the objects of a `routes` array', () => {
    expect(pages(`const pages = [{ path: '/a' }]; const r = createHashRouter(pages, { basename: '/x' });`)).toEqual([
      '/a',
    ]);
    expect(pages(`export const routes: RouteObject[] = [{ path: '/b' }, { path: 'c' }];`)).toEqual(['/b', '/c']);
  });

  it('leaves out a path computed in code, a redirect, and a route with a spread', () => {
    const src = `createBrowserRouter([{ path: BASE }, { path: '/gone', redirect: '/x' }, { ...shared, path: '/s' }, { path: \`/t/\${x}\` }, { path: '/ok' }])`;
    expect(pages(src)).toEqual(['/ok']);
  });

  it('does not take a name like childRoutes for a whole tree', () => {
    expect(pages(`const childRoutes = [{ path: 'x' }];`)).toEqual([]);
  });
});

describe('React Router elements', () => {
  it('reads nested Route elements', () => {
    const src = `
      <Routes>
        <Route path="/" element={<Layout title="a > b" />}>
          <Route index element={<Home />} />
          <Route path="orders" element={<Orders />} />
          <Route path={'about'} element={<About />} />
          <Route path="orders/:id" element={<Order />} />
          <Route path="team">
            <Route path="alice" element={<A />} />
          </Route>
          <Route path="old" element={<Navigate to="/orders" replace />} />
          <Route path={dynamicPath} element={<X />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>`;
    expect(pages(src)).toEqual(['/', '/orders', '/about', '/team/alice']);
  });

  it('reads a Route that has no attributes worth reading without throwing', () => {
    expect(pages('<Route /><Route')).toEqual([]);
  });
});

describe('React Router framework routes.ts', () => {
  it('reads route, index, layout and prefix calls', () => {
    const src = `
      import { type RouteConfig, route, index, layout, prefix } from '@react-router/dev/routes';
      export default [
        index('routes/home.tsx'),
        route('about', 'routes/about.tsx'),
        route('orders/:id', 'routes/order.tsx'),
        layout('routes/shell.tsx', [route('reports', 'routes/reports.tsx')]),
        ...prefix('docs', [index('routes/docs.tsx'), route('intro', 'routes/intro.tsx')]),
        ...flatRoutes(),
        route('team', 'routes/team.tsx', [route('bob', 'routes/bob.tsx')]),
      ] satisfies RouteConfig;`;
    expect(pages(src)).toEqual(['/', '/about', '/reports', '/docs', '/docs/intro', '/team/bob']);
  });
});

describe('Vue Router', () => {
  it('reads routes with children, an empty-path child as the index, and leaves redirects and catch-alls', () => {
    const src = `
      const router = createRouter({
        history: createWebHistory(import.meta.env.BASE_URL),
        routes: [
          { path: '/', name: 'home', component: HomeView },
          { path: '/about', component: () => import('../views/About.vue') },
          { path: '/old', redirect: '/about' },
          { path: '/users/:id', component: User },
          { path: '/team', component: Team, children: [{ path: '', component: Intro }, { path: 'lead', component: Lead }] },
          { path: '/:pathMatch(.*)*', component: NotFound },
        ],
      });`;
    expect(pages(src)).toEqual(['/', '/about', '/team', '/team/lead']);
  });
});

describe('routerMode and hasBase', () => {
  it('tells a hash router from a path router, and both', () => {
    expect(routerMode(['createHashRouter([])'])).toBe('hash');
    expect(routerMode(['<HashRouter>'])).toBe('hash');
    expect(routerMode(['createWebHashHistory()'])).toBe('hash');
    expect(routerMode(['createBrowserRouter([])'])).toBe('history');
    expect(routerMode(['const routes = []'])).toBe('history');
    expect(routerMode(['createHashRouter(a)', 'createBrowserRouter(b)'])).toBe('mixed');
  });

  it('sees a base path', () => {
    expect(hasBase('createBrowserRouter(r, { basename: "/app" })')).toBe(true);
    expect(hasBase('<BrowserRouter basename="/app">')).toBe(true);
    expect(hasBase("createWebHistory('/app/')")).toBe(true);
    expect(hasBase('createWebHistory()')).toBe(false);
    expect(hasBase('createWebHistory(import.meta.env.BASE_URL)')).toBe(false);
  });
});
