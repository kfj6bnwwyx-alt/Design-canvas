/**
 * `canvas` with no address: the board on this folder's app. It finds the app (findApp.ts), or gives the address of a
 * canvas already open here, and picks other ports where the usual ones are another's.
 */
import { canvasUrl } from './canvasUrl.ts';
import { answers } from './devFollow.ts';
import { type FoundApp, findApp } from './findApp.ts';
import { portInUse } from './ports.ts';

/** The canvas's own port; the app's and the drafts' follow it. */
const USUAL = 4400;
const SET = 3;
const SETS_TRIED = 20;

export interface Start {
  target: URL;
  say: string;
  /** The canvas's port, where it isn't the usual one. */
  port?: number;
}
export interface Stop {
  say: string;
  code: number;
  /** A board to show all the same. */
  open?: string;
}

const address = (url: URL) => url.href.replace(/\/$/, '');
const quoted = (arg: string) => (/^[\w./:=@,-]+$/.test(arg) ? arg : `'${arg.replaceAll("'", "'\\''")}'`);

function running({ url, late }: { url: URL; late?: true }): Start {
  const say = late
    ? `Your app at ${address(url)} hasn't answered yet: it may still be starting. The board is on it.`
    : `Found your app at ${address(url)}`;
  return { target: url, say };
}

function startable({ url, unsure }: { url: URL; unsure?: number }): Start {
  if (unsure === undefined) return { target: url, say: "Your app isn't running. Start it from the board." };
  const say =
    `Couldn't tell whose app is on port ${unsure}, so this board isn't on it. If it's yours, stop this and run ` +
    `canvas --target http://localhost:${unsure}. If not, start your app from the board.`;
  return { target: url, say };
}

function several(urls: URL[], args: string[]): Stop {
  // Copied, a command should open the board as `canvas` alone would have.
  const open = args.includes('--open') || args.includes('--no-open') ? [] : ['--open'];
  const commands = urls.map((url) => ['canvas --target', quoted(address(url)), ...args.map(quoted), ...open].join(' '));
  return {
    say: `More than one app is running from this folder. Run the one you want:\n\n  ${commands.join('\n  ')}`,
    code: 1,
  };
}

/** What to do with what was found. `args` are what was typed, for the commands given to copy. */
export function bareStart(found: FoundApp, args: string[]): Start | Stop {
  switch (found.kind) {
    case 'running':
      return running(found);
    case 'startable':
      return startable(found);
    case 'several':
      return several(found.urls, args);
    default:
      return {
        say: "No app here. Go to your app's folder and run canvas again, or run canvas --no-app for drafts only.",
        code: 1,
      };
  }
}

/** Whether this is `canvas` with no address. `--review` and `--source-here` are about a deployed site, which has one. */
export function isBare(line: {
  target: string | undefined;
  noApp: boolean;
  /** `--review`, or the option for a deployed site's source. */
  ofSite: boolean;
}): boolean {
  return !line.target && !line.noApp && !line.ofSite;
}

/** The first set of three ports from the usual one that nothing holds. */
export async function freeSet(taken: (port: number) => Promise<boolean>): Promise<number> {
  for (let n = 0; n < SETS_TRIED; n++) {
    const port = USUAL + n * SET;
    const held = await Promise.all([port, port + 1, port + 2].map(taken));
    if (!held.includes(true)) return port;
  }
  return USUAL;
}

/** What is asked of the machine, so a test can answer for it. */
export interface Looks {
  /** The port of a canvas already open for this folder, or null. */
  running: (project: string) => Promise<number | null>;
  find: (project: string) => Promise<FoundApp>;
  taken: (port: number) => Promise<boolean>;
  /** Whether the canvas on this port is in safe mode. */
  safe: (port: number) => Promise<boolean>;
}

/** Whether the canvas there says it refuses the app's writes. False where it can't be asked. */
async function inSafeMode(port: number): Promise<boolean> {
  try {
    const res = await fetch(`http://localhost:${port}/__canvas/api/config`, { signal: AbortSignal.timeout(1500) });
    return ((await res.json()) as { safe?: unknown }).safe === true;
  } catch {
    return false;
  }
}

export const realLooks = (running: Looks['running']): Looks => ({
  running,
  find: (project) => findApp(project),
  taken: async (port) => (await portInUse(port)) || answers(new URL(`http://localhost:${port}/`)),
  safe: inSafeMode,
});

export interface Ask {
  project: string;
  args: string[];
  /** Whether any of the canvas's ports was named: then none is chosen for the person. */
  portsGiven: boolean;
}

/** Options that change nothing about a canvas already open. */
const ONLY_HERE = new Set(['--open', '--no-open', '--project']);
const asksForMore = (args: string[]) =>
  args.some((arg, i) => !ONLY_HERE.has(arg.split('=')[0]) && args[i - 1] !== '--project');

/** A canvas open without safe mode isn't shown to someone who asked for it: clicks there can write the app's data. */
async function alreadyOpen(port: number, args: string[], looks: Looks): Promise<Stop> {
  const open = canvasUrl(port);
  const safeAsked = args.includes('--safe');
  if (safeAsked && !(await looks.safe(port))) {
    const say = `A canvas is already open for this folder without safe mode: ${open}\nStop that one, then run canvas --safe.`;
    return { say, code: 1 };
  }
  const rest = args.filter((arg) => arg !== '--safe');
  const more = asksForMore(rest) ? '\nTo start it with other options, stop that one first.' : '';
  return { say: `A canvas is already open for this folder: ${open}${more}`, code: 0, open };
}

const moved = (port: number) =>
  `Port ${USUAL} is in use, so this board is on ${port}. Claude Code's own session is connected to ${USUAL}; ` +
  `to use it with this board: canvas setup --port ${port}`;

export async function planBare({ project, args, portsGiven }: Ask, looks: Looks): Promise<Start | Stop> {
  const open = await looks.running(project);
  if (open !== null) return alreadyOpen(open, args, looks);
  const plan = bareStart(await looks.find(project), args);
  if ('code' in plan || portsGiven) return plan;
  const port = await freeSet(looks.taken);
  return port === USUAL ? plan : { ...plan, port, say: `${plan.say}\n  ${moved(port)}` };
}
