import { isObject } from '../../../src/shared/guards.ts';
import { KEPT_FROM_LOOKING } from '../../claude/lookOnly.ts';
import { SECRET_FILES } from '../../claude/secretFiles.ts';

/** What makes Codex's app server safe to start on someone's project, as `-c` settings on its command line. */
const toml = (v: string) => JSON.stringify(v);

const setting = (key: string, value: string) => ['-c', `${key}=${value}`];

/** Things in the person's own Codex that a run has no use for, and that a page's text shouldn't be able to reach. */
const FEATURES_OFF = [
  'apps',
  'plugins',
  'hooks',
  'computer_use',
  'browser_use',
  'browser_use_external',
  'in_app_browser',
  'multi_agent',
  'multi_agent_v2',
  'collab',
  'image_generation',
];

/**
 * The sandbox's rules: everything needed to run, the project to write in, and not its secrets. Home isn't in there, so
 * `~/.ssh` and Codex's own sign-in are out of reach too. There's no network, even after a yes. A run that only looks may
 * write nowhere.
 */
function filesystem(look: boolean): string {
  const kept = look ? [...SECRET_FILES, ...KEPT_FROM_LOOKING] : SECRET_FILES;
  const denied = kept.map((f) => `${toml(`**/${f}`)}="deny"`).join(',');
  return `{":minimal"="read",":workspace_roots"={"."="${look ? 'read' : 'write'}",${denied}}}`;
}

export function codexFlags(look = false): string[] {
  return [
    ...FEATURES_OFF.flatMap((f) => setting(`features.${f}`, 'false')),
    // Its own web search reaches out from outside the sandbox, with whatever a page's text could get into a query.
    ...setting('web_search', toml('disabled')),
    ...setting('default_permissions', toml('canvas')),
    ...setting('permissions.canvas.filesystem', filesystem(look)),
    // Commands get a bare environment: Codex's sign-in, and any token in the person's shell, stay with Codex.
    ...setting('shell_environment_policy.inherit', toml('core')),
    // AGENTS.md comes with a clone, so it isn't loaded as instructions. The prompt says to read it, as material.
    ...setting('project_doc_max_bytes', '0'),
  ];
}

/**
 * The MCP servers for a thread: the canvas, without asking for each of its tools, and the person's own turned off. A
 * thread's settings replace the table from the command line, so they go in together here.
 */
export function threadServers(config: unknown, mcpUrl: string) {
  const servers = isObject(config) && isObject(config.mcp_servers) ? Object.keys(config.mcp_servers) : [];
  const off = servers.filter((s) => s !== 'canvas').map((s) => [s, { enabled: false }]);
  return {
    ...Object.fromEntries(off),
    canvas: { url: mcpUrl, required: true, default_tools_approval_mode: 'approve', tool_timeout_sec: 600 },
  };
}
