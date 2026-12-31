import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { COMMAND_SCOPE } from '../../src/shared/claude.ts';
import { grantFor, RunGrants } from './runGrants.ts';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-grants-'));
  await fs.mkdir(path.join(root, 'src'));
});
afterEach(() => fs.rm(root, { recursive: true, force: true }));

const grant = (tool: string, file: string) => grantFor(tool, { file_path: file }, root);

describe('grantFor', () => {
  it('covers the same tool in the same folder', () => {
    const one = grant('Edit', 'src/Card.tsx');
    expect(one?.scope).toBe('Edit on files in src');
    expect(grant('Edit', 'src/Button.tsx')?.key).toBe(one?.key);
    expect(grant('Edit', path.join(root, 'src/Button.tsx'))?.key).toBe(one?.key);
  });

  it('keeps tools and folders apart', () => {
    const key = grant('Edit', 'src/Card.tsx')?.key;
    expect(grant('Write', 'src/Card.tsx')?.key).not.toBe(key);
    expect(grant('Edit', 'src/ui/Card.tsx')?.key).not.toBe(key);
    expect(grant('Edit', 'README.md')?.scope).toBe('Edit on files in the project’s top folder');
  });

  it('is nothing for what is not a plain change to a project file', () => {
    expect(grantFor('Bash', { command: 'ls' }, root)).toBeNull();
    expect(grantFor('WebFetch', { url: 'https://example.com' }, root)).toBeNull();
    expect(grantFor('Edit', {}, root)).toBeNull();
    expect(grant('Edit', '../outside.ts')).toBeNull();
    expect(grant('Edit', '/etc/hosts')).toBeNull();
  });

  it('never covers hidden files, dependencies or files that run', () => {
    for (const file of [
      '.env',
      '.github/workflows/ci.yml',
      '.canvas/board.json',
      'node_modules/x/index.js',
      'package.json',
      'src/package.json',
      'pnpm-lock.yaml',
      'yarn.lock',
      'Dockerfile',
      'scripts/deploy.sh',
      'vite.config.ts',
      'tsconfig.app.json',
    ]) {
      expect(grant('Edit', file), file).toBeNull();
    }
  });

  it('is never for a move, a delete or several files, wherever they go', () => {
    const listed = (...changes: object[]) => grantFor('Edit', { changes }, root);
    const edit = { kind: 'edit', path: 'src/a.ts' };
    expect(listed(edit)?.key).toBe(grant('Edit', 'src/a.ts')?.key);
    expect(listed({ ...edit, kind: 'move', to: 'src/b.ts' })).toBeNull();
    expect(listed({ ...edit, kind: 'move', to: 'vite.config.ts' })).toBeNull();
    expect(listed({ ...edit, kind: 'delete' })).toBeNull();
    expect(listed(edit, { kind: 'edit', path: 'src/b.ts' })).toBeNull();
    expect(grantFor('Edit', { file_path: 'src/a.ts', move_path: 'package.json' }, root)).toBeNull();
    expect(grantFor('Bash', { command: 'ls', changes: [edit] }, root, true)).toBeNull();
  });

  it('never covers a file that is another too, or a dependency in another case', async () => {
    await fs.writeFile(path.join(root, 'package.json'), '{}');
    await fs.link(path.join(root, 'package.json'), path.join(root, 'src/data.ts'));
    expect(grant('Edit', 'src/data.ts')).toBeNull();
    expect(grant('Edit', 'Node_Modules/x/index.js')).toBeNull();
  });

  it('never goes by way of a link', async () => {
    const outside = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-grants-out-'));
    await fs.symlink(outside, path.join(root, 'src', 'out'));
    await fs.symlink(path.join(outside, 'x.ts'), path.join(root, 'src', 'x.ts'));
    expect(grant('Edit', 'src/out/y.ts')).toBeNull();
    expect(grant('Edit', 'src/x.ts')).toBeNull();
    await fs.rm(outside, { recursive: true, force: true });
  });
});

describe('RunGrants', () => {
  it('covers what was kept, until it is cleared', () => {
    const grants = new RunGrants();
    const g = grant('Edit', 'src/Card.tsx');
    if (!g) throw new Error('expected a grant');
    expect(grants.covers(g)).toBe(false);
    grants.keep(g);
    expect(grants.covers(grant('Edit', 'src/Other.tsx'))).toBe(true);
    expect(grants.covers(grant('Write', 'src/Other.tsx'))).toBe(false);
    expect(grants.covers(null)).toBe(false);
    grants.clear();
    expect(grants.covers(g)).toBe(false);
  });
});

describe('grantFor for commands', () => {
  const command = (input: Record<string, unknown>, sandboxed = true) => grantFor('Bash', input, root, sandboxed);

  it('is every command, but only where commands run in a sandbox', () => {
    expect(command({ command: 'ls' })?.scope).toBe(COMMAND_SCOPE);
    expect(command({ command: 'ls' })?.key).toBe(command({ command: 'grep x y' })?.key);
    expect(command({ command: 'ls' }, false)).toBeNull();
    expect(grantFor('Bash', { command: 'ls' }, root)).toBeNull();
  });

  it('is nothing for a request that is not a plain command', () => {
    expect(command({})).toBeNull();
    expect(command({ command: 'curl x', dangerouslyDisableSandbox: true })).toBeNull();
    expect(command({ command: 'curl x', url: 'https://example.com' })).toBeNull();
    expect(command({ command: 'curl x', host: 'example.com' })).toBeNull();
  });

  it('is nothing for the network, a fetch, a search or a tool it does not know', () => {
    for (const tool of ['SandboxNetworkAccess', 'WebFetch', 'WebSearch', 'mcp__x__run', 'bash', 'Unknown']) {
      expect(grantFor(tool, { command: 'ls', host: 'x.dev', url: 'https://x.dev' }, root, true)).toBeNull();
      expect(grantFor(tool, { command: 'ls' }, root, true)).toBeNull();
    }
  });

  it('never covers a file change with a command grant, nor a command with a file grant', () => {
    const cmd = command({ command: 'ls' });
    const file = grant('Edit', 'src/Card.tsx');
    if (!cmd || !file) throw new Error('expected grants');
    const grants = new RunGrants();
    grants.keep(cmd);
    expect(grants.covers(file)).toBe(false);
    grants.clear();
    grants.keep(file);
    expect(grants.covers(cmd)).toBe(false);
  });
});
