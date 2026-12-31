import { fail } from '../http.ts';
import { MCP_PATH } from '../mcp.ts';
import type { RouteOptions } from '../routes.ts';
import type { Route } from './route.ts';

/** MCP, which does its own checks: its clients aren't pages, and it refuses any request a page could send. */
export function mcpRoutes(o: RouteOptions): Route[] {
  return [
    {
      path: MCP_PATH,
      matches: (path) => path === MCP_PATH,
      othersMayAct: 'an MCP client sends no Origin, which no page can leave out of a POST; a run also shows its token',
      handle: (req, res) => o.mcp(req, res).catch((err: Error) => fail(res, err)),
    },
  ];
}
