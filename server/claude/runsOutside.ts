// What in a project runs, or is obeyed, outside the sandbox a run's commands are kept in: an install, a build, a hook, a
// tool's config, an agent's own settings. One list for all that go by it: which file a yes for the run never covers
// (runGrants.ts), what a sandboxed command can't write (keptPatterns.ts for Claude on a Mac, keptPaths.ts elsewhere),
// and which commands always ask. The project's own source isn't in it, though a dev server runs that too: changing it is
// what a run is for, so the card says so instead (cardNotes.ts). In a name `*` is any run of characters and `?` is one,
// for `matchesName` and for Claude Code's sandbox alike, and case doesn't count.

import { matchesName, wordsOf } from './denyPatterns.ts';

/** Names a build may write in its own folder too (`dist/package.json`), so not closed everywhere. */
export const BUILDS_WRITE = [
  ...['package.json', 'tsconfig*.json'],
  ...['*.config.?s', '*.config.?js', '*.config.?ts', '*.config.json'],
];

/** What an agent is told, or is given to run. */
export const TELLS_AGENTS = [
  ...['.mcp.json', 'claude.md', 'claude.local.md', 'agents.md', 'agents.override.md', 'gemini.md'],
  ...['.windsurfrules', '.cursorrules', '.clinerules'],
];

export const SCRIPTS = ['sh', 'bash', 'zsh', 'fish', 'ps1', 'bat', 'cmd', 'command'].map((ext) => `*.${ext}`);

/** The other names, in any folder. A lock file is by its whole name, since git makes and drops `index.lock` and its like. */
export const NAMES = [
  ...TELLS_AGENTS,
  // `.npmrc`, `.envrc`, `.eslintrc.cjs`, `.yarnrc.yml` and their like, and what a tool puts in its environment.
  ...['.*rc', '.*rc.*', '.env', '.env.*'],
  ...['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'yarn.lock'],
  ...['bun.lock', 'bun.lockb', 'bunfig.toml', 'deno.lock', 'deno.json', 'deno.jsonc', '.pnpmfile.cjs', '.pnp.*'],
  ...['dockerfile', 'dockerfile.*', 'docker-compose*.y*ml', 'compose*.y*ml', 'makefile', 'justfile', 'procfile'],
  ...['turbo.json', 'nx.json', 'project.json', 'angular.json', 'nodemon.json', 'wrangler.toml', 'wrangler.json*'],
  ...['netlify.toml', 'vercel.json', 'firebase.json', 'mise.toml', '.mise.toml', '.tool-versions', '.node-version'],
  ...[
    '.gitmodules',
    '.gitlab-ci.yml',
    '.pre-commit-config.yaml',
    'lefthook*.y*ml',
    '.lefthook*.y*ml',
    'lefthook*.toml',
    'lefthook*.json',
  ],
  ...['*.conf.?s', '*.conf.?js', 'vitest.workspace.*', 'config-overrides.js', 'gatsby-*.*s'],
  ...['gulpfile.*', 'gruntfile.*', ...SCRIPTS],
];

/** Folders of the project's own whose files are run or obeyed, those most projects have first. */
export const FOLDERS = [
  ...['.canvas', '.claude', '.codex', '.agents', '.vscode', '.husky', '.githooks', '.storybook', '.cursor', '.yarn'],
  ...['.github', '.devin', '.gemini', '.windsurf', '.zed', '.idea', '.circleci', '.devcontainer'],
];

/** What in `.git` names a command to run, or says where to look for one. The rest is left, so a commit still works. */
export const GIT = ['hooks', 'config', 'config.worktree', 'commondir', 'info', 'modules', 'worktrees'];

/** Where Node loads compiled code back from, inside a package folder: a config as it was last compiled, by its name. */
export const COMPILED = ['.cache/jiti', '.cache/@babel'];

export const isPattern = (name: string) => /[*?[\]]/.test(name);

/** Whether a file of this name is run, or tells something what to run, outside the sandbox. */
export const runsOutside = (name: string): boolean =>
  [...BUILDS_WRITE, ...NAMES].some((glob) => matchesName(glob, name));

const CLOSED = new Set([...FOLDERS, '.git', 'node_modules']);

const isDraftPage = (word: string) => /(?:^|\/)\.canvas\/drafts\/[^/]+\.html$/.test(word);

function isNamed(word: string): boolean {
  if (isDraftPage(word)) return false;
  const parts = word.toLowerCase().split('/').filter(Boolean);
  return parts.some((p) => CLOSED.has(p)) || runsOutside(parts.at(-1) ?? '');
}

const INSTALLS = /\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|ci|add|remove|rm|uninstall|update|up|upgrade|link|rebuild)\b/;

/** How a command changes the packages, or null: that names no file, and writes code that everything runs. */
export const installs = (command: string): string | null => INSTALLS.exec(command)?.[0] ?? null;

/**
 * What a command's text names that runs outside the sandbox, or null. A look at its words and no
 * reading of the shell: a name put together as it runs, matched by a pattern or written in a script it calls isn't seen,
 * and there only the sandbox refuses the write. A name that's only read counts too.
 */
export const namesWhatRuns = (command: string): string | null => wordsOf(command).find(isNamed) ?? null;
