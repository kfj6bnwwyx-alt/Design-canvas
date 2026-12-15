import os from 'node:os';
import path from 'node:path';
import { parseCommand } from '../cliArgs.ts';
import { isPrivateHost, withoutCredentials } from './addresses.ts';
import { outFolderProblem } from './folder.ts';
import { issuesFromFlag } from './remote.ts';

export const USAGE = `Usage: canvas publish --out <dir> [--project <dir>] [--site <url>] [--target <url>]
                      [--issues <owner/name>] [--title <text>] [--without-hidden] [--unsent-edits] [--yes]

Writes the project's board out as static files, so anyone with the address can look at it in a
browser, with no canvas running. Put the folder on any static host, GitHub Pages included.

      --out      The folder to write. It must be empty, new, or one this has published to before
      --project  The project whose .canvas/ board to publish (default: the current folder)
      --site     Where the app is deployed, e.g. https://you.github.io/app: its screens are shown
                 live from there, or as a picture when the site refuses to be framed
      --target   A dev server running now: its screens are shown as pictures taken from it, and the
                 files drafts link from the app (stylesheets, images, fonts) are copied from it
      --issues   The GitHub repository comments go to as issues (default: the project's origin
                 remote, when it's on GitHub)
      --title    The board's title (default: the project folder's name)
      --without-hidden
                 Leave out the notes and documents marked Hide from AI, and the lines attached to them
      --unsent-edits
                 Show the edits not yet sent to Claude on the pictures and drafts, as the canvas shows them
      --yes      Publish without asking first
`;

export interface PublishOptions {
  out: string;
  project: string;
  site?: string;
  target?: string;
  /** Given as a flag; otherwise the git remote is tried. */
  issues?: string;
  title: string;
  /** Leave out what's marked Hide from AI. */
  withoutHidden: boolean;
  /** Show the edits not yet sent on pictures and drafts. */
  unsentEdits: boolean;
  yes: boolean;
}

export type Parsed = { help: true } | { error: string } | { options: PublishOptions };

/** An http(s) address, or null. */
function webAddress(v: string | undefined): string | null | undefined {
  if (v === undefined) return undefined;
  if (!URL.canParse(v)) return null;
  const url = new URL(v);
  return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
}

type Values = Record<string, string | boolean | undefined>;

/**
 * Why `--site` can't be the address people look at the board from, or null. Everyone sees it, so it carries no password,
 * and every viewer's browser frames it, so it can't be one only this machine or network reaches.
 */
function siteProblem(site: string): string | null {
  const url = new URL(site);
  if (url.username || url.password)
    return '--site is the address everyone looking at the board sees: leave out the user name and password.';
  if (isPrivateHost(url.hostname))
    return (
      `--site is where the app is deployed for anyone to reach, and ${url.hostname} is reached only from your own ` +
      'machine or network: each viewer’s browser would show its own. For a dev server, pass --target, which takes pictures.'
    );
  return null;
}

/** As given, for saying what's wrong with it, with no password in it. */
const shown = (v: unknown) => withoutCredentials(String(v));

function addresses(values: Values): { site?: string; target?: string } | { error: string } {
  const site = webAddress(values.site as string | undefined);
  const target = webAddress(values.target as string | undefined);
  if (site === null) return { error: `--site is an http or https address, not ${shown(values.site)}` };
  if (target === null) return { error: `--target is an http or https address, not ${shown(values.target)}` };
  const problem = site && siteProblem(site);
  return problem ? { error: problem } : { site, target };
}

function issuesFlag(value: string | undefined): { issues?: string } | { error: string } {
  if (value === undefined) return {};
  const issues = issuesFromFlag(value);
  return issues ? { issues } : { error: `--issues is a GitHub repository as owner/name, not ${value}` };
}

function fromValues(values: Values): Parsed {
  if (typeof values.out !== 'string' || !values.out) return { error: 'Say where to write the board: --out <dir>' };
  const project = path.resolve(values.project as string);
  const out = path.resolve(values.out);
  const problem = outFolderProblem(out, project, os.homedir());
  if (problem) return { error: `Not publishing there: ${problem}` };
  const where = addresses(values);
  const issues = issuesFlag(values.issues as string | undefined);
  if ('error' in where) return where;
  if ('error' in issues) return issues;
  const title = (values.title as string | undefined) ?? path.basename(project);
  return {
    options: {
      out,
      project,
      ...where,
      ...issues,
      title,
      withoutHidden: values['without-hidden'] === true,
      unsentEdits: values['unsent-edits'] === true,
      yes: values.yes === true,
    },
  };
}

/** `canvas publish`'s arguments, checked. */
export function parsePublishArgs(argv: string[]): Parsed {
  const parsed = parseCommand(
    {
      args: argv,
      options: {
        out: { type: 'string' },
        project: { type: 'string', default: '.' },
        site: { type: 'string' },
        target: { type: 'string' },
        issues: { type: 'string' },
        title: { type: 'string' },
        'without-hidden': { type: 'boolean', default: false },
        'unsent-edits': { type: 'boolean', default: false },
        yes: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    },
    '',
  );
  if ('problem' in parsed) return { error: parsed.problem };
  return parsed.values.help ? { help: true } : fromValues(parsed.values);
}
