import { describe, expect, it } from 'vitest';
import { cantRun } from './cantRun.ts';

const isThere = (name: string) => name === 'src/a.ts' || name === 'src';
const why = (command: string) => cantRun(command, isThere);

describe('cantRun', () => {
  it.each([
    ...['npm install recharts', 'npm i', 'npm ci', 'CI=1 npm ci', 'cd app && npm install x', 'npm un x'],
    ...['npm --prefix a install', 'npm -w a install x', 'pnpm -F a add x', 'pnpm install', 'yarn', 'yarn add x'],
    ...['yarn --frozen-lockfile', 'yarn workspace a add x', 'bun add x', 'bun install', 'bun remove x'],
    ...['npm pkg set scripts.dev=x', 'npm audit fix', 'npm version patch', 'npm uninstall x; npm test'],
    ...['npx storybook init', 'npx --yes storybook@latest init', 'pnpm dlx storybook init', '"npm" install x'],
    ...['npm clean-install', 'npm it', 'npm prune', 'npm --loglevel silent i x', 'npm --registry u i x', 'sudo npm i'],
    ...['time env A=b npm ci', 'yarn global add x', 'bun a x'],
    ...['npm test\nnpm install x', 'echo a | npm install x'],
  ])('knows no package can be changed by %s', (command) => {
    expect(why(command)).toBe('packages');
  });

  it.each([
    ...['git config user.name x', 'git config --unset a.b', 'git config set a.b c', 'git remote add o x'],
    ...[
      'git checkout other',
      'git checkout -b new',
      'git checkout -',
      'git switch other',
      'git stash',
      'git stash pop',
    ],
    ...['git pull', 'git merge other', 'git -C sub pull', 'git add . && git rebase main', 'git -c a=b pull'],
  ])('knows neither branch nor settings can be changed by %s', (command) => {
    expect(why(command)).toBe('git');
  });

  it.each([
    ...['git commit -m "npm install docs"', 'echo "npm install x"', "git commit -m 'x && npm install y'"],
    ...['git checkout -- src/a.ts', 'git checkout src/a.ts', 'git checkout .', 'git checkout HEAD src/a.ts'],
    ...['git config --get user.name', 'git config user.name', 'git config --list', 'git config get a.b'],
    ...['git checkout deleted.ts', 'git merge --abort', 'git rebase --abort', 'git config -f .foo.ini a.b c'],
    ...['sudo ls', 'time npm test', 'yarn global list', 'git config --file=x a.b c'],
    ...['git stash list', 'git merge-base a b', 'git status', 'git remote -v', 'git log --merge'],
    ...['npm run install', 'npm test', 'npm ls', 'npm install --help', 'npm install --dry-run x', 'npm version'],
    ...['yarn build', 'yarn --version', 'yarn workspace a build', 'pnpm -r build', 'pnpm --filter add build'],
    ...['bun test', 'bun run add', 'npx vitest run', 'npx shadcn add button', 'prettier --write .', 'eslint --fix .'],
  ])('asks as ever about %s', (command) => {
    expect(why(command)).toBeNull();
  });

  it.each([
    'cat > README.md <<EOF\nnpm install\nEOF',
    'echo "npm install x',
    'echo $(npm install x)',
    '# npm install x',
    '',
  ])('takes what only a shell could read for no such command: %s', (command) => {
    expect(why(command)).toBeNull();
  });
});
