import { fail } from '../http.ts';
import { MCP_PATH } from '../mcp.ts';
import type { RouteOptions } from '../routes.ts';
import type { Route } from './route.ts';

/** MCP, which does its own checks: its clients aren't pages. */
export function mcpRoutes(o: RouteOptions): Route[] {
  return [
    {
      matches: (path) => path === MCP_PATH,
      handle: (req, res) => o.mcp(req, res).catch((err: Error) => fail(res, err)),
    },
  ];
}
