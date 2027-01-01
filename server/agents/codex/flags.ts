import path from 'node:path';
import { DRAFT_FOLDER } from '../../../src/shared/drafts.ts';
import { isObject } from '../../../src/shared/guards.ts';
import { matchesName } from '../../claude/denyPatterns.ts';
import { type Kept, keptByPath } from '../../claude/keptPaths.ts';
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
 * write nowhere, the drafts and the caches included, and read less.
 *
 * What would run outside the sandbox can be read and not written (runsOutside.ts). Codex takes only whole paths for
 * that, so it's what is there as the run starts, and on a Mac the usual names that aren't.
 */
function filesystem(root: string, look: boolean): string {
  const rules: Rules = look ? { '.': 'read' } : { '.': 'write', ...insideProject(root) };
  for (const file of look ? [...SECRET_FILES, ...KEPT_FROM_LOOKING] : SECRET_FILES) rules[`**/${file}`] = 'deny';
  const inside = Object.entries(rules).map(([at, access]) => `${toml(at)}=${toml(access)}`);
  return `{":minimal"="read",":workspace_roots"={${inside.join(',')}}}`;
}

type Rules = Record<string, 'read' | 'write' | 'deny'>;

/** What a run that may change the project can only read in it, and what it may write inside that. */
function insideProject(root: string): Rules {
  const { closed, packages } = keptForCodex(root);
  const caches = packages.flatMap((folder) => CACHES.map((cache) => `${folder}/${cache}`));
  const rules: Rules = {};
  for (const at of closed) rules[at] = 'read';
  for (const at of [DRAFT_FOLDER, ...caches]) rules[at] = 'write';
  return rules;
}

/** Where tools keep what they work out, inside `node_modules`: a test run can't do without. */
const CACHES = ['.vite', '.vite-temp', '.vitest', '.cache', '.tmp'];

/** Folders Codex's sandbox never lets a command write, and `.git` with them. */
const ITS_OWN = new Set(['.codex', '.agents']);

const isSecret = (file: string) => SECRET_FILES.some((f) => matchesName(f, path.basename(file)));

/** What its commands can only read, and how much that runs is left open. */
export const keptForCodex = (root: string): Kept => keptByPath(root, (at) => ITS_OWN.has(at) || isSecret(at));

export function codexFlags(root: string, look = false): string[] {
  return [
    ...FEATURES_OFF.flatMap((f) => setting(`features.${f}`, 'false')),
    // Its own web search reaches out from outside the sandbox, with whatever a page's text could get into a query.
    ...setting('web_search', toml('disabled')),
    ...setting('default_permissions', toml('canvas')),
    ...setting('permissions.canvas.filesystem', filesystem(root, look)),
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
