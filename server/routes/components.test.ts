import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import type { RouteOptions } from '../routes.ts';
import { componentRoutes } from './components.ts';

it('names no folder of the machine when the source could not be read', async () => {
  const components = { owner: () => Promise.reject(new Error("ENOENT: '/somewhere/private/project'")) };
  const [route] = componentRoutes({ components } as unknown as RouteOptions);
  const server = http.createServer((req, res) => void route.handle(req, res));
  await new Promise<void>((done) => server.listen(0, done));
  const own = `http://localhost:${(server.address() as AddressInfo).port}`;
  const res = await fetch(`${own}/__canvas/api/components/owner`, {
    method: 'POST',
    headers: { origin: own },
    body: '{}',
  });
  expect(res.status).toBe(500);
  expect(await res.text()).not.toContain('private');
  server.close();
});
