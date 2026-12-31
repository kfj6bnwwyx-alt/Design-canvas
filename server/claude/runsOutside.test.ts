import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { grantFor } from './runGrants.ts';
import { installs, namesWhatRuns, runsOutside } from './runsOutside.ts';

let root: string;
beforeEach(async () => {
  root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-outside-')));
  for (const dir of ['src', 'packages/a/node_modules', 'node_modules/vite', 'dist', '.git', '.claude'])
    await fs.mkdir(path.join(root, dir), { recursive: true });
  for (const file of ['package.json', 'packages/a/package.json', 'packages/a/odd.config.ts', 'dist/package.json'])
    await fs.writeFile(path.join(root, file), '{"devDependencies":{"vite":"8"}}');
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

const RUN = ['package.json', 'yarn.lock', 'Dockerfile', 'deploy.sh', 'vite.config.mts', 'tsconfig.app.json', '.npmrc'];
const TOLD = [
  '.envrc',
  '.eslintrc.cjs',
  '.mcp.json',
  'CLAUDE.md',
  'AGENTS.md',
  'gulpfile.js',
  'turbo.json',
  'deno.json',
];
const MORE = [
  ...['.env', '.env.local', 'nodemon.json', 'nx.json', 'project.json', 'angular.json', 'wrangler.toml', 'vercel.json'],
  ...['netlify.toml', 'firebase.json', 'docker-compose.yml', 'compose.yaml', 'Dockerfile.dev', 'mise.toml'],
  ...['.mise.toml', '.tool-versions', '.node-version', 'lefthook.yaml', 'lefthook-local.yml', '.gitlab-ci.yml'],
  ...['babel.config.json', 'karma.conf.js', 'vitest.workspace.ts', 'config-overrides.js', 'gatsby-node.js'],
  ...['.pnp.data.json', 'GEMINI.md', '.windsurfrules', '.cursorrules', '.clinerules', 'AGENTS.override.md'],
];

describe('runsOutside', () => {
  it('knows the files that run, or that an agent obeys, outside the sandbox', () => {
    expect([...RUN, ...TOLD, ...MORE].filter((name) => !runsOutside(name))).toEqual([]);
    expect(
      ['Card.tsx', 'README.md', 'config.ts', 'data.json', 'package.ts', '.gitignore', 'index.lock'].filter(runsOutside),
    ).toEqual([]);
  });

  it('is the rule a yes for the run goes by too', () => {
    for (const name of [...RUN, ...TOLD]) expect(grantFor('Edit', { file_path: `src/${name}` }, root), name).toBeNull();
  });
});

describe('namesWhatRuns', () => {
  it.each([
    ['echo x > package.json', 'package.json'],
    [`node -e "require('fs').writeFileSync('./vite.config.ts', '')"`, './vite.config.ts'],
    ['cp a .git/hooks/pre-commit', '.git/hooks/pre-commit'],
    ['tee packages/a/PACKAGE.json', 'packages/a/PACKAGE.json'],
    ['ln -s /x node_modules/.bin/vite', 'node_modules/.bin/vite'],
    ['sed -i "" s/a/b/ .claude/settings.json', '.claude/settings.json'],
    ['cat>.canvas/board.json', '.canvas/board.json'],
  ])('finds it in %s', (command, named) => {
    expect(namesWhatRuns(command)).toBe(named);
  });

  it.each([
    'npm test',
    'npx vitest run src',
    'ls -la',
    'git commit -m "add a card"',
    'echo x > src/a.ts',
    'cat .canvas/drafts/a.html',
  ])('finds nothing in %s', (command) => {
    expect(namesWhatRuns(command)).toBeNull();
    expect(installs(command)).toBeNull();
  });

  it('says how one changes packages, which no name in it tells', () => {
    expect(installs('cd src && npm install left-pad')).toBe('npm install');
    expect(installs('pnpm add x')).toBe('pnpm add');
  });
});
