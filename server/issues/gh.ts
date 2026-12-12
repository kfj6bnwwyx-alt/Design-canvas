import { spawn } from 'node:child_process';

export interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** Long enough for a slow network and a thousand issues, fetched a hundred at a time. */
const COMMAND_TIMEOUT = 180_000;
/** A thousand issues with their comments rarely come near it, and a runaway command shouldn't fill memory. */
const MAX_OUTPUT = 64 * 1024 * 1024;

const GH_FIELDS = 'number,title,body,author,createdAt,updatedAt,state,url,comments';
/** As many as GitHub's search gives for one query. */
export const ISSUE_LIMIT = 1000;

/** Run a command, never throwing: a command that isn't there comes back with a null code. */
export function run(bin: string, args: string[]): Promise<RunResult> {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: COMMAND_TIMEOUT });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (c: Buffer) => {
      if (stdout.length < MAX_OUTPUT) stdout += c;
    });
    child.stderr.on('data', (c: Buffer) => {
      if (stderr.length < MAX_OUTPUT) stderr += c;
    });
    child.on('error', (err) => resolve({ code: null, stdout, stderr: err.message }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });
}

export const ghBin = () => process.env.CANVAS_GH_BIN || 'gh';

/**
 * Every issue of the repository, open and closed, the most recently updated first, so the ones still being talked about
 * come within the limit. Not by label: GitHub drops `labels=` from a new-issue link for anyone who may not label issues
 * there, so a comment from someone outside the project arrives with none. Which issues are comments is read from each.
 * With `updatedBy`, only those last updated at or before that time: the next window, when a search gave all it can.
 */
export const listArgs = (repo: string, updatedBy?: string, limit = ISSUE_LIMIT) => [
  'issue',
  'list',
  '--repo',
  repo,
  '--state',
  'all',
  '--search',
  updatedBy ? `sort:updated-desc updated:<=${updatedBy}` : 'sort:updated-desc',
  '--limit',
  String(limit),
  '--json',
  GH_FIELDS,
];

/** One plain line on what to do when `gh` failed, or null when it worked. */
export function ghProblem(r: RunResult, repo: string): string | null {
  if (r.code === 0) return null;
  const err = r.stderr;
  if (r.code === null && /ENOENT/.test(err))
    return "The GitHub command line, gh, isn't installed. Install it from https://cli.github.com and run again.";
  if (/gh auth login|not logged in|authentication|GH_TOKEN|HTTP 401/i.test(err))
    return "gh isn't signed in to GitHub. Run `gh auth login` and run again.";
  if (/Could not resolve to a Repository|HTTP 404|not found/i.test(err))
    return `GitHub can't find ${repo}, or you can't see it. Check the name, or sign in with \`gh auth login\` as someone who can.`;
  const first = err.split('\n').find((l) => l.trim());
  return `gh failed${first ? `: ${first.trim()}` : '.'}`;
}
