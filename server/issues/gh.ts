import { startTool, whyPassedOver } from '../tools.ts';

export interface RunResult {
  code: number | null;
  /** The signal that ended it, when it was stopped: the timeout, or something else killing it. */
  signal?: NodeJS.Signals | null;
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
    const child = startTool(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], timeout: COMMAND_TIMEOUT });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (c: Buffer) => {
      if (stdout.length < MAX_OUTPUT) stdout += c;
    });
    child.stderr?.on('data', (c: Buffer) => {
      if (stderr.length < MAX_OUTPUT) stderr += c;
    });
    child.on('error', (err) => resolve({ code: null, stdout, stderr: err.message }));
    child.on('close', (code, signal) => resolve({ code, signal, stdout, stderr }));
  });
}

export const ghBin = () => process.env.CANVAS_GH_BIN || 'gh';

/** The search: newest update first; with `since`, only issues updated at or after it; with `updatedBy`, at or before it. */
function searchFor(updatedBy?: string, since?: string): string {
  const order = 'sort:updated-desc';
  if (updatedBy && since) return `${order} updated:${since}..${updatedBy}`;
  if (updatedBy) return `${order} updated:<=${updatedBy}`;
  return since ? `${order} updated:>=${since}` : order;
}

/**
 * Every issue of the repository, open and closed, the most recently updated first, so the ones still being talked about
 * come within the limit. Not by label: GitHub drops `labels=` from a new-issue link for anyone who may not label issues
 * there, so a comment from someone outside the project arrives with none. Which issues are comments is read from each.
 * With `updatedBy`, only those last updated at or before that time: the next window, when a search gave all it can.
 */
export const listArgs = (repo: string, updatedBy?: string, limit = ISSUE_LIMIT, since?: string) => [
  'issue',
  'list',
  '--repo',
  repo,
  '--state',
  'all',
  '--search',
  searchFor(updatedBy, since),
  '--limit',
  String(limit),
  '--json',
  GH_FIELDS,
];

/** One issue with all its comments: unlike the list, `gh issue view` reads past a hundred, a page at a time. */
export const viewArgs = (issueUrl: string) => ['issue', 'view', issueUrl, '--json', 'comments'];

/** Whether a failed run says every other would fail too (no gh, signed out, rate limited, no network, too slow). */
export function failsEverywhere(r: RunResult): boolean {
  if (r.code === 0) return false;
  if (r.code === null) return true;
  return /gh auth login|not logged in|authentication|GH_TOKEN|HTTP 401|Bad credentials|401 Unauthorized|rate limit|error connecting|check your internet connection|dial tcp|no such host/i.test(
    r.stderr,
  );
}

/** One plain line on what to do when `gh` failed, or null when it worked. */
export function ghProblem(r: RunResult, repo: string): string | null {
  if (r.code === 0) return null;
  const err = r.stderr;
  if (r.code === null && /ENOENT/.test(err))
    return (
      whyPassedOver('gh') ??
      "The GitHub command line, gh, isn't installed. Install it from https://cli.github.com and run again."
    );
  if (r.code === null && r.signal)
    return `gh took too long and was stopped (over ${COMMAND_TIMEOUT / 60_000} minutes for one read). Run again; a slow connection or a very long list of issues can need a second try.`;
  if (/gh auth login|not logged in|authentication|GH_TOKEN|HTTP 401|Bad credentials|401 Unauthorized/i.test(err))
    return "gh isn't signed in to GitHub. Run `gh auth login` and run again.";
  if (/Could not resolve to a Repository|HTTP 404|not found/i.test(err))
    return `GitHub can't find ${repo}, or you can't see it. Check the name, or sign in with \`gh auth login\` as someone who can.`;
  if (/disabled issues/i.test(err)) return `${repo} has issues turned off, so there are no comments to pull from it.`;
  if (/rate limit/i.test(err))
    return 'GitHub says this account has made too many requests (a rate limit). Wait a few minutes and run again.';
  if (/error connecting|check your internet connection|dial tcp|no such host/i.test(err))
    return "gh couldn't reach GitHub. Check your internet connection and run again.";
  const first = err.split('\n').find((l) => l.trim());
  return `gh failed${first ? `: ${first.trim()}` : '.'}`;
}
