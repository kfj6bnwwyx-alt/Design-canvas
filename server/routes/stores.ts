import { fail, json } from '../http.ts';
import { MCP_PATH } from '../mcp.ts';
import type { RouteOptions } from '../routes.ts';
import { api, type Route } from './route.ts';

/** Handlers that do their own routing and checks: MCP, comments and edits. */
export function storeRoutes(o: RouteOptions): Route[] {
  return [
    {
      matches: (path) => path === MCP_PATH,
      handle: (req, res) => o.mcp(req, res).catch((err: Error) => fail(res, err)),
    },
    {
      matches: (path) => path.startsWith(api('comments')),
      handle: (req, res) => o.comments(req, res).catch((err: Error) => json(res, { error: err.message }, 400)),
    },
    {
      matches: (_path, url) => url.startsWith(api('edits')),
      handle: (req, res) => o.edits(req, res).catch((err: Error) => json(res, { error: err.message }, 400)),
    },
  ];
}
