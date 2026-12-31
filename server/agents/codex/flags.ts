import path from 'node:path';
import { DRAFT_FOLDER } from '../../../src/shared/drafts.ts';
import { isObject } from '../../../src/shared/guards.ts';
import { SECRET_FILES } from '../../claude/command.ts';
import { matchesName } from '../../claude/denyPatterns.ts';
import { keptFiles, keptFolders } from '../../claude/runsOutside.ts';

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
 * `~/.ssh` and Codex's own sign-in are out of reach too. There's no network, even after a yes.
 *
 * What would run outside the sandbox can be read and not written (runsOutside.ts). Codex takes only whole paths for
 * that, so it's what is there as the run starts, and on a Mac the usual names that aren't.
 */
function filesystem(root: string): string {
  const isSecret = (file: string) => SECRET_FILES.some((f) => matchesName(f, path.basename(file)));
  const { closed, packages } = keptFolders(root);
  const folders = [...closed.filter((folder) => !ITS_OWN.has(folder)), ...packages.slice(0, MAX_PACKAGES)];
  const files = keptFiles(root).filter((file) => !isSecret(file));
  const caches = packages.slice(0, MAX_PACKAGES).flatMap((folder) => CACHES.map((cache) => `${folder}/${cache}`));
  const rules: Record<string, 'read' | 'write' | 'deny'> = { '.': 'write' };
  for (const at of [...folders, ...files].slice(0, MAX_READ_ONLY)) rules[at] = 'read';
  for (const at of [DRAFT_FOLDER, ...caches]) rules[at] = 'write';
  for (const file of SECRET_FILES) rules[`**/${file}`] = 'deny';
  const inside = Object.entries(rules).map(([at, access]) => `${toml(at)}=${toml(access)}`);
  return `{":minimal"="read",":workspace_roots"={${inside.join(',')}}}`;
}

/** Where tools keep what they work out, inside `node_modules`: a test run can't do without. */
const CACHES = ['.vite', '.vite-temp', '.vitest', '.cache', '.tmp'];

/** Folders Codex's sandbox never lets a command write, and `.git` with them. */
const ITS_OWN = new Set(['.codex', '.agents']);

/**
 * What each rule costs grows with how many there are: measured on a Mac, 50 add a third of a second to every command and
 * 100 two seconds. Folders come first, then files from the top of the project down.
 */
const MAX_READ_ONLY = 50;
const MAX_PACKAGES = 3;

export function codexFlags(root: string): string[] {
  return [
    ...FEATURES_OFF.flatMap((f) => setting(`features.${f}`, 'false')),
    // Its own web search reaches out from outside the sandbox, with whatever a page's text could get into a query.
    ...setting('web_search', toml('disabled')),
    ...setting('default_permissions', toml('canvas')),
    ...setting('permissions.canvas.filesystem', filesystem(root)),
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
