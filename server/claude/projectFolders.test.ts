import { afterEach, expect, it } from 'vitest';
import { cpuNow } from '../../scripts/cpuTime.ts';
import { removeProject, writeProject } from '../components/project.testing.ts';
import { keptPatterns } from './keptPatterns.ts';
import { gitHooks } from './projectFolders.ts';

const made: string[] = [];
afterEach(async () => {
  await Promise.all(made.splice(0).map(removeProject));
});
async function withConfig(text: string): Promise<string> {
  const root = await writeProject({ '.git/config': text });
  made.push(root);
  return root;
}

it('finds the folder git runs hooks from, quoted or not, the last one named', async () => {
  expect(gitHooks(await withConfig('[core]\n\tbare = false\n\thooksPath = .githooks\n'))).toEqual(['.githooks']);
  expect(gitHooks(await withConfig('[core]\r\n  HOOKSPATH="tools/hooks"\r\n'))).toEqual(['tools/hooks']);
  expect(gitHooks(await withConfig('[core]\nhooksPath=a\nhooksPath=b\n'))).toEqual(['b']);
  expect(gitHooks(await withConfig('[core]\nhooksPath = ".githooks" # ours\n'))).toEqual(['.githooks']);
  expect(gitHooks(await withConfig('[core]\nhooksPath = .githooks ; ours\n'))).toEqual(['.githooks']);
});

it('takes none that is outside the project, holds a pattern or is not there', async () => {
  for (const value of ['../hooks', '/etc/hooks', 'a*', ''])
    expect(gitHooks(await withConfig(`[core]\nhooksPath = ${value}\n`))).toEqual([]);
  expect(gitHooks(await withConfig('[core]\nbare = false\n'))).toEqual([]);
});

it('goes over a config made to be slow once', async () => {
  const started = cpuNow();
  for (const text of ['\n'.repeat(400_000), `hookspath = a${' '.repeat(400_000)}b`, ' '.repeat(400_000)])
    expect(gitHooks(await withConfig(text))).toEqual([]);
  expect(cpuNow() - started).toBeLessThan(1500);
});

it('goes over a package.json made to be slow once', async () => {
  const root = await writeProject({
    'package.json': `"${'-'.repeat(400_000)}`,
    'pnpm-workspace.yaml': 'a/'.repeat(200_000),
  });
  made.push(root);
  const started = cpuNow();
  keptPatterns(root);
  expect(cpuNow() - started).toBeLessThan(1500);
});

it('keeps a workspace folder that comes after a script full of others', async () => {
  const lint = ['src', 'test', 'lib', 'e2e', 'docs', 'tools', 'more'];
  const root = await writeProject({
    'package.json': JSON.stringify({
      scripts: { lint: lint.map((d) => `${d}/*`).join(' ') },
      workspaces: ['libs/ui/*'],
    }),
    ...Object.fromEntries(lint.map((d) => [`${d}/a.ts`, ''])),
    'libs/ui/button/package.json': '{}',
  });
  made.push(root);
  expect(keptPatterns(root).join('\n')).toContain('libs/ui/');
});
