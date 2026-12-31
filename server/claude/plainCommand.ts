// The one kind of refused command offered to copy into a terminal: a single install, or a switch of branch, with nothing
// else in it. It's made again here from the parts that were known, and is never the agent's own text, so nothing can come
// along that the person wouldn't see or wouldn't read as more than its first words. Null for everything else.

/** How one thing a tool can do is written: its options, and what may be named after them. */
interface Form {
  does: string[];
  options?: string[];
  names: 'packages' | 'removed' | 'branch' | 'none';
}

const NPM_SAVES = ['-D', '--save-dev', '-E', '--save-exact', '-P', '--save-prod', '-O', '--save-optional'];

const FORMS: Record<string, Form[]> = {
  npm: [
    { does: ['install', 'i', 'add'], options: [...NPM_SAVES, '--legacy-peer-deps'], names: 'packages' },
    { does: ['ci'], names: 'none' },
    { does: ['uninstall', 'remove', 'rm', 'un'], names: 'removed' },
  ],
  pnpm: [
    { does: ['add'], options: NPM_SAVES, names: 'packages' },
    { does: ['install', 'i'], names: 'none' },
    { does: ['remove', 'rm'], names: 'removed' },
  ],
  yarn: [
    { does: ['add'], options: ['-D', '--dev', '-E', '--exact'], names: 'packages' },
    { does: ['install'], names: 'none' },
    { does: ['remove'], names: 'removed' },
  ],
  bun: [
    { does: ['add', 'install', 'i'], options: ['-d', '--dev', '-E', '--exact'], names: 'packages' },
    { does: ['remove', 'rm'], names: 'removed' },
  ],
  git: [
    { does: ['switch'], options: ['-c'], names: 'branch' },
    { does: ['checkout'], options: ['-b'], names: 'branch' },
  ],
};

const MAX_WORDS = 20;

/** A package of the registry's, by its name and perhaps a version or a tag: no address, path or other package's name. */
const PACKAGE = /^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*(@[\w^~][\w.+-]*)?$/i;
const IS_FILE = /\.(?:tgz|tar|tar\.gz)(?:@|$)/i;
const BRANCH = /^[a-z0-9][\w.-]*(?:\/[a-z0-9][\w.-]*)*$/i;

const isPackage = (word: string) => word.length <= 200 && PACKAGE.test(word) && !IS_FILE.test(word);
const isBranch = (word: string) => word.length <= 200 && BRANCH.test(word) && !word.includes('..');

type IsThere = (name: string) => boolean;

/** The names as they go in the command, or null if any is more than a name. */
function namesFor(form: Form, tool: string, names: string[], isThere: IsThere): string[] | null {
  const allowed = {
    none: () => names.length === 0,
    branch: () => names.length === 1 && isBranch(names[0]),
    removed: () => names.length > 0 && names.every((name) => isPackage(name) && !name.includes('@', 1)),
    // With none, `npm install` installs what the project already has, which `yarn add` has no meaning for.
    packages: () =>
      (names.length > 0 || form.does.includes('install')) && names.every((name) => isPackage(name) && !isThere(name)),
  };
  if (!allowed[form.names]()) return null;
  const isBareForYarn = (name: string) => tool === 'yarn' && form.names === 'packages' && !name.includes('@', 1);
  return names.map((name) => (isBareForYarn(name) ? `${name}@latest` : name));
}

/** The command to copy, or null where it isn't one plain install or switch of branch. */
export function plainCommand(command: string, isThere: IsThere): string | null {
  // Printed characters of one line only: a blank or a letter that passes for another is none of these.
  if (!/^[ -~]*$/.test(command)) return null;
  const [tool, does, ...rest] = command.split(' ').filter(Boolean);
  if (tool === 'yarn' && does === undefined) return 'yarn';
  if (!tool || !does || rest.length > MAX_WORDS || !Object.hasOwn(FORMS, tool)) return null;
  const form = FORMS[tool].find((f) => f.does.includes(does));
  const options = rest.filter((word) => word.startsWith('-'));
  if (!form || !options.every((option) => form.options?.includes(option))) return null;
  const rebuilt = rest.filter((word) => !word.startsWith('-'));
  const names = namesFor(form, tool, rebuilt, isThere);
  return names && [tool, does, ...options, ...names].join(' ');
}
