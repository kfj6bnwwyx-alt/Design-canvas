// Commands nobody is asked to allow in a run: the sandbox keeps `package.json`, `node_modules` and git's settings from a
// command (runsOutside.ts), and a yes can't lift it, so an install fails, and a change of branch may leave files behind. Read from the start of each
// command in a chain, so `git commit -m "npm install docs"` isn't taken for one. Whatever isn't certain is null, and asks
// as any command does.

export type CantRun = 'packages' | 'git';

/** One command of a chain, as its words. */
type Words = string[];

const isEnd = (ch: string) => ch === ';' || ch === '|' || ch === '&' || ch === '\n';

/** The state of reading one line of shell: the words so far, and the quote it is in. */
class Reader {
  readonly commands: Words[] = [[]];
  private word: string | null = null;
  private quote = '';

  take(ch: string): void {
    if (this.quote) this.inQuote(ch);
    else if (ch === '"' || ch === "'") {
      this.quote = ch;
      this.word ??= '';
    } else if (isEnd(ch)) {
      this.endWord();
      this.commands.push([]);
    } else if (/\s/.test(ch)) this.endWord();
    else this.word = (this.word ?? '') + ch;
  }

  private inQuote(ch: string) {
    if (ch === this.quote) this.quote = '';
    else this.word += ch;
  }

  private endWord() {
    if (this.word !== null) this.commands.at(-1)?.push(this.word);
    this.word = null;
  }

  /** Every command read, or null for a line that ends inside a quote. */
  end(): Words[] | null {
    this.endWord();
    return this.quote ? null : this.commands.filter((words) => words.length > 0);
  }
}

/** The commands of a chain; null for one with a part that only a shell could read. */
function commandsIn(line: string): Words[] | null {
  if (/<<|\$\(|`|\\|[(){}#]/.test(line)) return null;
  const reader = new Reader();
  for (const ch of line) reader.take(ch);
  return reader.end();
}

/** Options that take the next word as their value, so that it isn't taken for what the command is to do. */
const TAKES_VALUE: Record<string, string[]> = {
  npm: ['--prefix', '-w', '--workspace', '-C', '--loglevel', '--registry'],
  pnpm: ['-C', '--dir', '-F', '--filter'],
  yarn: ['--cwd'],
  bun: ['--cwd'],
  git: ['-C', '-c', '--git-dir', '--work-tree'],
};

/** What a tool is told to do, without the options before it. */
function told(tool: string, words: Words): Words {
  let i = 0;
  while (i < words.length && words[i].startsWith('-')) i += TAKES_VALUE[tool].includes(words[i]) ? 2 : 1;
  return words.slice(i);
}

const INSTALLS = new Set(
  [
    'install',
    'i',
    'in',
    'ci',
    'add',
    'remove',
    'rm',
    'r',
    'un',
    'uninstall',
    'unlink',
    'update',
    'up',
    'upgrade',
  ].concat(
    'link',
    'ln',
    'rebuild',
    'rb',
    'dedupe',
    'import',
    'prune',
    'clean-install',
    'ic',
    'install-test',
    'it',
    'cit',
  ),
);
/** They print something and change nothing. */
const ONLY_SAYS = new Set(['-h', '--help', '--dry-run', '-v', '--version']);

/** What npm alone does to `package.json` or its lock file. */
function onlyNpm(does: string, what: string | undefined): boolean {
  if (does === 'pkg') return what === 'set' || what === 'delete' || what === 'fix';
  return (does === 'audit' && what === 'fix') || (does === 'version' && what !== undefined);
}

function changesPackages(tool: string, words: Words): boolean {
  if (words.some((word) => ONLY_SAYS.has(word))) return false;
  const [does, what, ...rest] = told(tool, words);
  // `yarn` alone installs, and so does `yarn --frozen-lockfile`.
  if (does === undefined) return tool === 'yarn';
  if (tool === 'yarn' && does === 'workspace') return changesPackages(tool, rest.length ? rest : ['run']);
  if (tool === 'yarn' && does === 'global') return changesPackages(tool, [what ?? 'run']);
  return INSTALLS.has(does) || (tool === 'bun' && does === 'a') || (tool === 'npm' && onlyNpm(does, what));
}

/** `npx storybook@latest init` and its like. */
function setsUpStorybook([runner, ...words]: Words): boolean {
  if (runner === 'pnpm' && words[0] === 'dlx') return setsUpStorybook(['npx', ...words.slice(1)]);
  if (runner !== 'npx' && runner !== 'bunx') return false;
  const [tool = '', does] = words.filter((word) => !word.startsWith('-'));
  return /^(?:storybook|sb)(?:@.*)?$/.test(tool) && does === 'init';
}

/** Whether something of the project's has this name, which `git checkout` then takes for a file. */
type IsThere = (name: string) => boolean;

const WRITES_CONFIG = /^--(?:add|unset|unset-all|replace-all|edit|rename-section|remove-section)$|^-e$/;
const CONFIG_VERBS = new Set(['set', 'unset', 'edit', 'rename-section', 'remove-section']);

function writesConfig(words: Words): boolean {
  // A file of its own, which may be any.
  if (words.some((word) => /^(?:-f|--file(?:=.*)?)$/.test(word))) return false;
  if (words.some((word) => WRITES_CONFIG.test(word)) || CONFIG_VERBS.has(words[0])) return true;
  const reads = words.some((word) => /^--(?:get|list)|^-l$/.test(word)) || words[0] === 'get' || words[0] === 'list';
  return !reads && words.filter((word) => !word.startsWith('-')).length > 1;
}

function changesBranch(words: Words, isThere: IsThere): boolean {
  if (words.some((word) => /^-[bB]$|^--orphan$/.test(word))) return true;
  const named = words.filter((word) => !word.startsWith('-') || word === '-');
  // A name with an ending is a file, maybe one that was deleted and is wanted back.
  const isFile = (name: string) => name === '.' || /\.[a-z]\w*$/i.test(name) || isThere(name);
  return !words.includes('--') && named.length === 1 && !isFile(named[0]);
}

const STASH_READS = new Set(['list', 'show']);
const MOVES = new Set(['switch', 'pull', 'merge', 'rebase']);

function changesGit(words: Words, isThere: IsThere): boolean {
  if (words.some((word) => ONLY_SAYS.has(word))) return false;
  const [does, ...rest] = told('git', words);
  if (does === 'config') return writesConfig(rest);
  if (does === 'remote') return ['add', 'remove', 'rm', 'rename', 'set-url'].includes(rest[0]);
  if (does === 'checkout') return changesBranch(rest, isThere);
  if (does === 'stash') return !STASH_READS.has(rest[0]);
  return MOVES.has(does) && !rest.some((word) => word === '--abort' || word === '--quit');
}

/** What only runs the command after it. */
const RUNS_THE_REST = new Set(['sudo', 'time', 'env', 'corepack']);

function whyNot(words: Words, isThere: IsThere): CantRun | null {
  // `CI=1 npm ci` is `npm ci`, and so is `sudo npm ci`.
  const from = words.findIndex((word) => !/^\w+=/.test(word) && !RUNS_THE_REST.has(word));
  const [tool, ...rest] = from < 0 ? [] : words.slice(from);
  if (tool === 'git') return changesGit(rest, isThere) ? 'git' : null;
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(tool) && changesPackages(tool, rest)) return 'packages';
  return tool && setsUpStorybook([tool, ...rest]) ? 'packages' : null;
}

/** What a command would change that no command here can, or null where it may work or can't be told. */
export function cantRun(command: string, isThere: IsThere): CantRun | null {
  for (const words of commandsIn(command) ?? []) {
    const why = whyNot(words, isThere);
    if (why) return why;
  }
  return null;
}
