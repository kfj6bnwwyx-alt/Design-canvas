/**
 * The programs the canvas starts for its own work: git, gh, the agents, what opens a browser. Which one a bare name
 * means is up to PATH, and `npx`, `npm exec` and npm's scripts put the project's `node_modules/.bin` first on it, which
 * a repository can bring. So each is looked for here, in folders the project has no say in, and started by its path with
 * no shell and with the same folders alone on its own PATH, since an agent looks up `git` too. The project's own scripts
 * (devServer.ts, alsoScripts.ts) are started without this: finding `vite` in `node_modules/.bin` is how they work.
 */
import { type ChildProcess, type SpawnOptions, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** What is asked of the machine, so a test can answer for another. */
export interface Machine {
  platform: NodeJS.Platform;
  home: string;
  /** Null where that folder has gone. */
  cwd: string | null;
  /** Where a path leads, spelled as the disk has it; null where it leads nowhere. */
  real: (file: string) => string | null;
  exists: (file: string) => boolean;
  isProgram: (file: string) => boolean;
}

const orElse = <T>(ask: () => T, none: T): T => {
  try {
    return ask();
  } catch {
    return none;
  }
};

function canRun(file: string): boolean {
  if (!fs.statSync(file).isFile()) return false;
  fs.accessSync(file, fs.constants.X_OK);
  return true;
}

const thisMachine = (): Machine => ({
  platform: process.platform,
  home: os.homedir(),
  cwd: orElse<string | null>(() => process.cwd(), null),
  // The system's own: on a disk that takes any case, it gives the one spelling there is. But macOS has every folder of
  // the person's by two paths, and it leaves the longer one be.
  real: (file) =>
    orElse<string | null>(() => fs.realpathSync.native(file).replace(/^\/System\/Volumes\/Data(?=\/)/, ''), null),
  exists: fs.existsSync,
  isProgram: (file) => orElse(() => canRun(file), false),
});

const projects = new Set<string>();

/** From now on, no tool is taken from this project. The folder the canvas was started in counts without saying. */
export function neverRunFrom(project: string): void {
  projects.add(path.resolve(project));
}

const pathsOf = ({ platform }: Machine) => (platform === 'win32' ? path.win32 : path.posix);

function isIn(m: Machine, folder: string, file: string): boolean {
  const paths = pathsOf(m);
  const rest = paths.relative(folder, file);
  return rest !== '..' && !rest.startsWith(`..${paths.sep}`) && !paths.isAbsolute(rest);
}

/** A folder and those above it, nearest first, stopping short of the person's home folder and of the top of the disk. */
function upFrom(m: Machine, folder: string, homes: string[]): string[] {
  const { dirname } = pathsOf(m);
  const found: string[] = [];
  for (let at = folder; !homes.includes(at) && at !== dirname(at); at = dirname(at)) found.push(at);
  return found;
}

/**
 * The folders a project has a say in. All of the repository it is in, by the outermost `.git`, or of the project where
 * there is none; and the packages of every folder above, since a downloaded repository has no `.git` and npm puts them
 * all on the PATH. A home folder or the top of the disk is the person's, whatever is opened there, but for its packages.
 */
function foldersOf(m: Machine, project: string, homes: string[]): string[] {
  const { join } = pathsOf(m);
  const up = upFrom(m, project, homes);
  const top = up.findLast((folder) => m.exists(join(folder, '.git'))) ?? up[0];
  const whole = top && !homes.some((home) => isIn(m, top, home)) ? [top] : [];
  return [...whole, ...[project, ...up].map((folder) => join(folder, 'node_modules'))];
}

/** Whether a path, or where it leads, is in a folder some project here has a say in. */
function isTheirs(m: Machine): (file: string) => boolean {
  // A home that is a link has two paths, and a project in it may be named by either.
  const homes = [m.home, m.real(m.home) ?? m.home];
  const named = [...projects, ...(m.cwd ? [m.cwd] : [])];
  const each = new Set(named.flatMap((project) => [project, m.real(project) ?? project]));
  const folders = [...each].flatMap((project) => foldersOf(m, project, homes));
  return (file) => [file, m.real(file) ?? file].some((at) => folders.some((folder) => isIn(m, folder, at)));
}

/** Where every system has its own, for an empty PATH: to a shell, one of those is the folder it is in. */
const usualPath = (platform: NodeJS.Platform) => (platform === 'win32' ? 'C:\\Windows\\System32' : '/usr/bin:/bin');

/** On Windows `C:bin` goes by the folder that drive is in, and `\bin` by the drive. */
const isWhole = (m: Machine, folder: string) =>
  m.platform === 'win32' ? /^(?:[a-z]:[\\/]|\\\\)/i.test(folder) : folder.startsWith('/');

/** The folders of a PATH a tool may come from: named in full, there, and no project's. */
export function safeFolders(PATH: string | undefined, m: Machine = thisMachine()): string[] {
  const theirs = isTheirs(m);
  return (PATH ?? usualPath(m.platform))
    .split(pathsOf(m).delimiter)
    .map((entry) => (m.platform === 'win32' ? entry.replaceAll('"', '') : entry))
    .filter((folder) => isWhole(m, folder) && m.real(folder) !== null && !theirs(folder));
}

/** The variables that name a tool for the canvas to run instead of the one it finds. */
export const VARIABLES = {
  claude: 'CANVAS_CLAUDE_BIN',
  codex: 'CANVAS_CODEX_BIN',
  devin: 'CANVAS_DEVIN_BIN',
  gh: 'CANVAS_GH_BIN',
  git: 'CANVAS_GIT_BIN',
};
export type ToolName = keyof typeof VARIABLES;

const CALLED: Record<ToolName, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
  devin: 'Devin',
  gh: 'The GitHub CLI (gh)',
  git: 'git',
};

/** What Windows starts without a shell: a `.cmd` or `.bat`, which PATHEXT has too, needs one. */
const endings = (platform: NodeJS.Platform) => (platform === 'win32' ? ['.com', '.exe'] : ['']);

const placesIn = (m: Machine, folders: string[], name: string) =>
  folders.flatMap((folder) => endings(m.platform).map((ending) => pathsOf(m).join(folder, name + ending)));

/** `findTool` with this PATH, on this machine. */
export function findToolOn(name: string, PATH: string | undefined, m: Machine): string | null {
  const paths = pathsOf(m);
  // A path is one the person gave, in an environment variable of theirs, or the canvas's own: taken as it is.
  if (name.includes('/') || name.includes(paths.sep)) return paths.resolve(m.cwd ?? m.home, name);
  const theirs = isTheirs(m);
  const places = placesIn(m, safeFolders(PATH, m), name);
  // By this path, not where it leads: the links of a version manager lead to one program, told by its name which to be.
  return places.find((file) => m.isProgram(file) && !theirs(file)) ?? null;
}

/** Where a tool of the canvas's own is, or null when there's none but perhaps the project's. */
export const findTool = (name: string): string | null => findToolOn(name, process.env.PATH, thisMachine());

/** Why a tool that a shell would find isn't used, or null where it's found or isn't there at all. */
export function whyPassedOver(name: ToolName): string | null {
  if (process.env[VARIABLES[name]] || findTool(name)) return null;
  const m = thisMachine();
  const folders = (process.env.PATH ?? '').split(path.delimiter).map((folder) => path.resolve(m.cwd ?? m.home, folder));
  const theirs = placesIn(m, folders, name).find(m.isProgram);
  if (!theirs) return null;
  return (
    `${CALLED[name]} is only in this project, at ${theirs}. The canvas doesn't run a project's own copy, since a ` +
    `repository can bring any program under that name. Install it for every folder or, if you trust this one, set ` +
    `${VARIABLES[name]} to that path.`
  );
}

const isPath = (name: string, { platform }: Machine) =>
  platform === 'win32' ? name.toUpperCase() === 'PATH' : name === 'PATH';

/** An environment for a tool: `env`, with no folder of a project's on its PATH. */
export function toolEnv(env: NodeJS.ProcessEnv = process.env, m: Machine = thisMachine()): NodeJS.ProcessEnv {
  const all = Object.entries(env);
  const folders = safeFolders(all.find(([name]) => isPath(name, m))?.[1], m);
  return {
    ...Object.fromEntries(all.filter(([name]) => !isPath(name, m))),
    PATH: folders.join(pathsOf(m).delimiter) || usualPath(m.platform),
    // Else cmd looks in the folder it is in before its PATH.
    ...(m.platform === 'win32' && { NoDefaultCurrentDirectoryInExePath: '1' }),
  };
}

/** Nothing is here, so starting it fails as for any program that isn't installed, and callers hear of it the same way. */
const nowhere = (name: string) => path.join(import.meta.dirname, 'not-installed', name);

/**
 * Where a tool starts unless its work is in the project: a version manager's one program picks which to be by the folder
 * it is started in, the project's own copy among them, and an agent goes by the settings of that folder.
 */
const awayFromProjects = () => (fs.existsSync(os.homedir()) ? os.homedir() : path.parse(import.meta.dirname).root);

/**
 * Start a tool of the canvas's own, in the home folder unless told where. One that isn't found ends in an `error` event
 * with the code ENOENT.
 */
export function startTool(bin: string, args: string[], options: Omit<SpawnOptions, 'shell'> = {}): ChildProcess {
  const cwd = options.cwd ?? awayFromProjects();
  return spawn(findTool(bin) ?? nowhere(bin), args, { ...options, cwd, env: toolEnv(options.env), shell: false });
}
