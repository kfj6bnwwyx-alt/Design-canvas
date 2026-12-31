import path from 'node:path';
import { MAX_MESSAGES, type Thread } from '../../src/shared/comment.ts';
import { plural } from '../../src/shared/text.ts';
import { parseCommand } from '../cliArgs.ts';
import { formatComments, parseComments, storedThreads } from '../comments/format.ts';
import { gitOrigin } from '../git.ts';
import { canvasFile, readOwnFile, writeOwnFile } from '../ownFile.ts';
import { neverRunFrom, whyPassedOver } from '../tools.ts';
import { forgetAddresses, forgetPulled } from './forget.ts';
import { ghBin, ISSUE_LIMIT, run } from './gh.ts';
import { type Listed, listIssues, MAX_WINDOWS } from './listAll.ts';
import { type Merged, mergeThreads } from './merge.ts';
import { completeComments, type Incomplete } from './moreComments.ts';
import { PULLED_FILE, type PulledState, pulledChanged, pulledText, readPulled, writePulled } from './pulledList.ts';
import { pushToGithub } from './push.ts';
import { parseGithubRemote, parseSlug } from './remote.ts';
import { onCurrentName, savedDocCards } from './renamedDocs.ts';
import { onSavedPage, type SavedScreen, savedScreens } from './savedPages.ts';
import { markAfter, readFrom } from './since.ts';
import { GH_COMMENT_CAP, type GhIssue, issueToThread } from './toThreads.ts';

const USAGE = `Usage: canvas issues [--project <dir>] [--repo <owner/name>] [--forget <issue>]... [--all] [--push] [--check]

Pulls the comments left on a published board, which arrive as GitHub issues, into this project's
comment threads, pinned where they were left. It reads the repository's most recently updated
issues and keeps those written from a board; after the first pull it reads only the issues updated since
the last complete one. Uses the gh command, so the canvas never holds a
token: install it from https://cli.github.com and run \`gh auth login\`.

      --project  The project folder. Default: the current folder
      --repo     The repository, owner/name. Default: this project's github.com "origin"
      --forget   Take an issue off the list of those pulled (an issue number, or its address; give it again
                 for more), so this pull brings its thread back if you deleted it here. Nothing is deleted
      --all      Read every issue again, not only those updated since the last complete pull
      --push     After pulling, post what you wrote on the canvas under a pulled thread to its issue as a
                 comment, and close the issue of a thread marked complete. Each is posted once. Replies
                 from Claude or the canvas are never posted
      --check    Only look: say what would change and write nothing (with --push, what would be posted)
`;

/** What a pull found, to print. */
type Outcome = Pick<Merged, 'threadsAdded' | 'messagesAdded' | 'resolved' | 'notAgain' | 'leftOut'> & {
  read: number;
  /** Issues taken off the list of those pulled by `--forget`. */
  forgot: string[];
  /** Issues `--forget` named that weren't on it. */
  notListed: string[];
  /** Issues whose comments past the first 100 couldn't be read, and why: what was read of them is all there is here. */
  incomplete: Incomplete[];
  /** Issues whose body had no comment of ours to read. */
  skipped: number;
  /** The time (as searched) only issues updated since were read from, when this pull was incremental. */
  since?: string;
  /** Why older issues weren't read, when they weren't. */
  stopped?: Extract<Listed, { issues: unknown }>['stoppedBecause'];
};

/** The pulled threads, how many issues weren't canvas comments, and how many messages there was no room for. */
function threadsFrom(
  issues: GhIssue[],
  cards: ReadonlyMap<string, string>,
  screens: readonly SavedScreen[],
): { threads: Thread[]; skipped: number; leftOut: number } {
  const threads: Thread[] = [];
  let skipped = 0;
  let leftOut = 0;
  for (const issue of issues) {
    const pulled = issueToThread(issue);
    if (!pulled) skipped++;
    else {
      threads.push(onSavedPage(onCurrentName(pulled.thread, pulled.card, cards), screens, pulled.screen));
      leftOut += pulled.leftOut;
    }
  }
  return { threads, skipped, leftOut };
}

const STOPPED = {
  windows: `It reads ${MAX_WINDOWS} windows of ${ISSUE_LIMIT} issues at most, the most recently updated first; older issues weren't read.`,
  stuck: `More than ${ISSUE_LIMIT} issues were last updated at the same moment, so it can't tell where to read on from; older issues weren't read.`,
  undated: `gh didn't say when issues were updated, so it couldn't read past the first ${ISSUE_LIMIT}; older issues weren't read.`,
} as const;

/** Which issues are incomplete, and why, once each. */
function incompleteLine(incomplete: Incomplete[]): string {
  const named = incomplete.map((i) => `#${i.number}`).join(', ');
  const why = [...new Set(incomplete.map((i) => i.problem))].join(' ');
  return `${plural(incomplete.length, 'issue')} may be incomplete (${named}): gh gives ${GH_COMMENT_CAP} comments of an issue in a list, and the rest couldn't be read. ${why} Run again to read them.`;
}

/** The lines on what was left as it was, or out. */
function caveats(o: Outcome, check: boolean): string[] {
  const lines: string[] = [];
  if (o.notAgain)
    lines.push(`Not ${check ? 'to be ' : ''}added again, since their threads were deleted here: ${o.notAgain}.`);
  if (o.leftOut)
    lines.push(`Left out ${plural(o.leftOut, 'comment')}: a thread holds ${MAX_MESSAGES} messages at most.`);
  if (o.incomplete.length) lines.push(incompleteLine(o.incomplete));
  if (o.skipped)
    lines.push(
      `${plural(o.skipped, 'issue')} had no canvas comment in ${o.skipped === 1 ? 'it, and was' : 'them, and were'} left alone.`,
    );
  if (o.stopped) lines.push(STOPPED[o.stopped]);
  if (o.since)
    lines.push(
      'Read only the issues updated since the last complete pull (with ten minutes to spare). --all reads every issue again.',
    );
  return lines;
}

/** What `--forget` did: the issues taken off the list, and those it named that weren't on it. */
function forgotLines(o: Outcome, check: boolean): string[] {
  const lines: string[] = [];
  if (o.forgot.length) lines.push(`${check ? 'Would forget' : 'Forgot'} ${o.forgot.join(', ')}.`);
  if (o.notListed.length)
    lines.push(`Not on the list of pulled issues, so nothing to forget: ${o.notListed.join(', ')}.`);
  return lines;
}

function summary(o: Outcome, check: boolean): string {
  const lines = [
    ...forgotLines(o, check),
    `${check ? 'Would read' : 'Read'} ${plural(o.read, 'issue')}.`,
    `Threads ${check ? 'to add' : 'added'}: ${o.threadsAdded}. Messages ${check ? 'to add' : 'added'}: ${o.messagesAdded}.`,
  ];
  if (o.resolved) lines.push(`Threads ${check ? 'to resolve' : 'resolved'} (their issue is closed): ${o.resolved}.`);
  return `${[...lines, ...caveats(o, check)].join('\n')}\n`;
}

const fail = (message: string): number => {
  process.stderr.write(`${message}\n`);
  return 1;
};

/** The repository to pull from, or what to tell the person. */
async function findRepo(project: string, given: string | undefined): Promise<{ repo: string } | { problem: string }> {
  if (given !== undefined) {
    const repo = parseSlug(given);
    return repo ? { repo } : { problem: `--repo is owner/name, like acme/site, not ${given}` };
  }
  const repo = parseGithubRemote((await gitOrigin(project)) ?? '');
  return repo
    ? { repo }
    : {
        problem:
          whyPassedOver('git') ??
          "This project's origin isn't a github.com repository. Say which with --repo owner/name.",
      };
}

/** The threads now in the project's file; null when there's a file the canvas can't read, which nothing may write over. */
async function readThreads(project: string): Promise<{ threads: Thread[]; existed: boolean } | null> {
  let text: string | null;
  try {
    text = await readOwnFile(project, canvasFile(project, 'comments.json'));
  } catch {
    return null;
  }
  if (text === null) return { threads: [], existed: false };
  const threads = parseComments(text);
  return threads && storedThreads(text) <= threads.length ? { threads, existed: true } : null;
}

const unreadable = (name: string) =>
  `.canvas/${name} is there but the canvas can't read it all (a merge conflict, perhaps), so nothing was changed. Fix it, or move it aside, and run again.`;

/** The comments and the issues pulled before; what to say instead when either can't be read. */
async function readState(
  project: string,
): Promise<{ have: Thread[]; commentsExisted: boolean; before: PulledState } | { problem: string }> {
  const read = await readThreads(project);
  if (!read) return { problem: unreadable('comments.json') };
  const before = await readPulled(project);
  if (!before) return { problem: unreadable(PULLED_FILE) };
  return { have: read.threads, commentsExisted: read.existed, before };
}

/** The threads first: an issue listed as pulled whose thread was never written would never be added. */
async function save(
  project: string,
  before: PulledState,
  merged: Merged,
  since: Record<string, string>,
): Promise<void> {
  if (merged.changed) await writeOwnFile(project, canvasFile(project, 'comments.json'), formatComments(merged.threads));
  const changed =
    pulledChanged(before.pulled, merged.pulled) || pulledText([], [], before.since) !== pulledText([], [], since);
  if (changed) await writePulled(project, merged.pulled, before.pushed, since);
}

/** What a pull reads from: everything with `--all`, with `--forget`, with no comments file or no mark for this repository. */
function sinceOf(
  state: { commentsExisted: boolean; before: PulledState },
  repo: string,
  all: boolean,
  forget: string[],
) {
  return all || forget.length || !state.commentsExisted ? undefined : readFrom(state.before.since, repo);
}

interface PullOptions {
  check: boolean;
  forget: string[];
  all: boolean;
}

async function pull(project: string, repo: string, { check, forget, all }: PullOptions): Promise<number> {
  const first = await readState(project);
  if ('problem' in first) return fail(first.problem);
  const since = sinceOf(first, repo, all, forget);
  const listed = await listIssues(
    repo,
    (args) => run(ghBin(), args),
    ISSUE_LIMIT,
    (read) => process.stderr.write(`Read ${plural(read, 'issue')} so far; reading older ones…\n`),
    since,
  );
  if ('problem' in listed) return fail(listed.problem);
  const { stoppedBecause } = listed;
  const { issues, incomplete } = await completeComments(
    listed.issues,
    repo,
    (args) => run(ghBin(), args),
    (issue, at, of) =>
      process.stderr.write(
        `Reading the rest of the comments of #${issue.number} (${at} of ${of} issues with more than ${GH_COMMENT_CAP})…\n`,
      ),
  );
  const state = await readState(project);
  if ('problem' in state) return fail(state.problem);
  const { threads, skipped, leftOut } = threadsFrom(issues, await savedDocCards(project), await savedScreens(project));
  // An issue forgotten is merged as one never pulled: its thread comes back if the issue is still there.
  const forgetting = forgetPulled(state.before.pulled, forget);
  const merged = mergeThreads(state.have, threads, forgetting.pulled);
  const complete = !stoppedBecause && !incomplete.length;
  const marks = markAfter(state.before.since, repo, issues, complete);
  if (!check) await save(project, state.before, merged, marks);
  process.stdout.write(
    summary(
      {
        ...merged,
        read: issues.length,
        skipped,
        incomplete,
        leftOut: leftOut + merged.leftOut,
        stopped: stoppedBecause,
        since,
        forgot: forgetting.forgot,
        notListed: forget.filter((u) => !forgetting.forgot.includes(u)),
      },
      check,
    ),
  );
  return 0;
}

/** What was written here, posted to the issues it's under, from the files as the pull left them. */
async function push(project: string, repo: string, check: boolean): Promise<number> {
  const state = await readState(project);
  if ('problem' in state) return fail(state.problem);
  return pushToGithub(project, repo, check, state.have, state.before, (t) => process.stdout.write(t), fail);
}

/** `canvas issues`. Returns the exit code. */
export async function runIssues(argv: string[]): Promise<number> {
  const parsed = parseCommand(
    {
      args: argv,
      options: {
        project: { type: 'string' },
        repo: { type: 'string' },
        forget: { type: 'string', multiple: true },
        all: { type: 'boolean', default: false },
        push: { type: 'boolean', default: false },
        check: { type: 'boolean', default: false },
        help: { type: 'boolean', short: 'h', default: false },
      },
    },
    'See canvas issues --help.',
  );
  if ('problem' in parsed) return fail(parsed.problem);
  const { values } = parsed;
  if (values.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  const project = path.resolve(values.project ?? process.cwd());
  neverRunFrom(project);
  const found = await findRepo(project, values.repo);
  if ('problem' in found) return fail(found.problem);
  const forget = forgetAddresses(values.forget ?? [], found.repo);
  if ('problem' in forget) return fail(forget.problem);
  try {
    const pulled = await pull(project, found.repo, { check: values.check, forget: forget.urls, all: values.all });
    return pulled === 0 && values.push ? await push(project, found.repo, values.check) : pulled;
  } catch (err) {
    return fail(`Couldn't update the comments: ${err instanceof Error ? err.message : String(err)}`);
  }
}
