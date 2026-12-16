#!/usr/bin/env node
// Stands in for `gh` in tests: prints canned `gh issue list --json` output.
//   CANVAS_FAKE_GH_FILE  a file whose text is printed (default: three issues: one of ours labelled `canvas`, one of
//                        ours from someone who may not label issues, so GitHub dropped the label, and one that isn't)
// Its `issue list` answers as the real one does, for the flags the canvas uses (see below, and server/issues/fakeGh.test.ts).
//   CANVAS_FAKE_GH_FAIL  missing-repo | signed-out: fail the way gh does
//   CANVAS_FAKE_GH_LOG   a file the arguments are appended to
//   CANVAS_FAKE_GH_FAIL_ON  comment | close | view | view:<number>: `gh issue comment`, `gh issue close` or `gh issue view`
//                        (of that issue number only, with `view:<number>`) fails; the others work
//   CANVAS_FAKE_GH_VIEW_FAIL_WITH  the text `gh issue view` fails with, default a missing-issue one (try `API rate limit exceeded`)
// `gh issue comment <url> --body <text>` and `gh issue close <url>` succeed and print nothing, as gh does with a tty-less stdout.
import { appendFileSync, readFileSync } from 'node:fs';

const args = process.argv.slice(2);
if (process.env.CANVAS_FAKE_GH_LOG) appendFileSync(process.env.CANVAS_FAKE_GH_LOG, `${JSON.stringify(args)}\n`);

const failOn = process.env.CANVAS_FAKE_GH_FAIL_ON;
if (args[0] === 'issue' && (args[1] === 'comment' || args[1] === 'close')) {
  if (failOn === args[1]) {
    process.stderr.write('GraphQL: Resource not accessible by integration (addComment)\n');
    process.exit(1);
  }
  process.exit(0);
}

const failures = {
  'missing-repo': "GraphQL: Could not resolve to a Repository with the name 'acme/site'. (repository)",
  'signed-out': 'To get started with GitHub CLI, please run:  gh auth login',
};
const fail = process.env.CANVAS_FAKE_GH_FAIL;
if (fail) {
  process.stderr.write(`${failures[fail] ?? 'boom'}\n`);
  process.exit(1);
}

const anchor = {
  kind: 'element',
  page: '/pricing',
  selector: 'main .btn',
  text: 'Buy now',
  html: '<a class="btn">Buy now</a>',
  offset: { x: 0.5, y: 0.5 },
};
const block = `<!-- canvas-comment ${JSON.stringify({ v: 1, anchor, breakpoint: 'Mobile' })} -->`;
const canned = [
  {
    number: 12,
    title: 'Comment on “Buy now” · /pricing',
    body: `The price is hard to find.\n\n---\nScreen: Pricing (Mobile)\nPage: /pricing\n\n${block}\n`,
    author: { id: 'MDQ6VXNlcjE=', is_bot: false, login: 'ana', name: 'Ana' },
    labels: [{ id: 'LA_1', name: 'canvas', description: '', color: 'ededed' }],
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
    state: 'OPEN',
    url: 'https://github.com/acme/site/issues/12',
    comments: [
      {
        id: 'IC_kwDOAbc123',
        author: { login: 'ben' },
        authorAssociation: 'MEMBER',
        body: 'Agreed.',
        createdAt: '2026-12-01T11:00:00Z',
        url: 'https://github.com/acme/site/issues/12#issuecomment-1',
      },
    ],
  },
  {
    number: 14,
    title: 'Comment on /pricing',
    body: `Can't find the FAQ.\n\n---\nScreen: Pricing (Mobile)\nPage: /pricing\n\n${block}\n`,
    author: { login: 'stranger' },
    labels: [],
    createdAt: '2026-12-03T10:00:00Z',
    updatedAt: '2026-12-09T10:00:00Z',
    state: 'OPEN',
    url: 'https://github.com/acme/site/issues/14',
    comments: [],
  },
  {
    number: 13,
    title: 'A plain bug',
    body: 'Not from the canvas.',
    author: { login: 'cy' },
    labels: [],
    createdAt: '2026-12-02T10:00:00Z',
    updatedAt: '2026-12-08T10:00:00Z',
    state: 'CLOSED',
    url: 'https://github.com/acme/site/issues/13',
    comments: [],
  },
];
// What follows is `gh issue list` as gh 2.105 behaves with it, checked against a real repository:
//   --limit  a whole number of 1 or more (`invalid limit: 0` and a usage text otherwise); more than 1000 gives 1000
//   --state  `open` unless given (the code always says `all`); the state is OPEN or CLOSED
//   --json   only the fields asked for; a name gh doesn't have is refused, listing the ones it does
//   --search `sort:updated-desc` is the default order of a search; `updated:<=<time>` keeps those updated at or before
//            that time, so the one that ended the last window comes again; `updated:>=<time>` keeps those at or after it,
//            and `updated:<from>..<to>` those between, both ends included; a time that isn't one keeps nothing
const JSON_FIELDS = [
  'assignees', 'author', 'blockedBy', 'blocking', 'body', 'closed', 'closedAt', 'closedByPullRequestsReferences',
  'comments', 'createdAt', 'id', 'isPinned', 'issueType', 'labels', 'milestone', 'number', 'parent', 'projectCards',
  'projectItems', 'reactionGroups', 'state', 'stateReason', 'subIssues', 'subIssuesSummary', 'title', 'updatedAt', 'url',
]; // biome-ignore format: a list to read down, as gh prints it
const MAX_LIMIT = 1000;
const flagValue = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);

function refuse(text) {
  process.stderr.write(`${text}\n`);
  process.exit(1);
}

function readSource() {
  return process.env.CANVAS_FAKE_GH_FILE ? JSON.parse(readFileSync(process.env.CANVAS_FAKE_GH_FILE, 'utf8')) : canned;
}

function viewIssue() {
  const target = args[2] ?? '';
  const number = Number(/(?:issues\/)?(\d+)$/.exec(target)?.[1]);
  if (!args.includes('--json')) refuse('this fake gh only reads `gh issue view` with --json');
  const asked = flagValue('--json').split(',');
  const unknown = asked.find((f) => !JSON_FIELDS.includes(f));
  if (unknown)
    refuse(`Unknown JSON field: "${unknown}"\nAvailable fields:\n${JSON_FIELDS.map((f) => `  ${f}`).join('\n')}`);
  const failOn = process.env.CANVAS_FAKE_GH_FAIL_ON;
  if (failOn === 'view' || failOn === `view:${number}`)
    refuse(
      process.env.CANVAS_FAKE_GH_VIEW_FAIL_WITH ??
        `GraphQL: Could not resolve to an issue or pull request with the number of ${number}. (repository.issue)`,
    );
  const found = readSource().find((i) => i.number === number && (!/^https?:/.test(target) || i.url === target));
  if (!found)
    refuse(`GraphQL: Could not resolve to an issue or pull request with the number of ${number}. (repository.issue)`);
  process.stdout.write(JSON.stringify(Object.fromEntries(asked.filter((f) => f in found).map((f) => [f, found[f]]))));
  process.exit(0);
}

// `gh issue view <number or address> --json <fields>` gives one issue with all of its comments.
if (args[0] === 'issue' && args[1] === 'view') viewIssue();

const limitText = flagValue('--limit');
const limit = limitText === undefined ? 30 : Number(limitText);
if (!Number.isInteger(limit) || limit < 1) refuse(`invalid limit: ${limitText}`);
const asked = flagValue('--json')?.split(',');
const unknown = asked?.find((f) => !JSON_FIELDS.includes(f));
if (unknown)
  refuse(`Unknown JSON field: "${unknown}"\nAvailable fields:\n${JSON_FIELDS.map((f) => `  ${f}`).join('\n')}`);

const state = (flagValue('--state') ?? 'open').toUpperCase();
const search = flagValue('--search') ?? '';
const range = /updated:(\S+?)\.\.(\S+)/.exec(search);
const upper = range?.[2] ?? /updated:<=(\S+)/.exec(search)?.[1];
const lower = range?.[1] ?? /updated:>=(\S+)/.exec(search)?.[1];
const dated = (issue) => (issue.updatedAt ? Date.parse(issue.updatedAt) : Number.NaN);
const within = (issue) =>
  (upper === undefined || (!Number.isNaN(Date.parse(upper)) && !(dated(issue) > Date.parse(upper)))) &&
  (lower === undefined || (!Number.isNaN(Date.parse(lower)) && !(dated(issue) < Date.parse(lower))));
const matches = (issue) => (state === 'ALL' || !issue.state || issue.state === state) && within(issue);
// `gh issue list` gives the first 100 comments of an issue and no more, whatever it has (seen on issues with 113, 151 and 231).
const MAX_LIST_COMMENTS = 100;
const capped = (issue) =>
  Array.isArray(issue.comments) ? { ...issue, comments: issue.comments.slice(0, MAX_LIST_COMMENTS) } : issue;
const projected = (issue) =>
  asked ? Object.fromEntries(asked.filter((f) => f in issue).map((f) => [f, capped(issue)[f]])) : capped(issue);

// With a file of issues that say when they were updated they are listed the most recently updated first.
const source = readSource();
const issues = Array.isArray(source) ? source.filter(matches) : source;
const ordered =
  Array.isArray(issues) && issues.every((i) => i.updatedAt) ? issues.sort((a, b) => dated(b) - dated(a)) : issues;
process.stdout.write(
  JSON.stringify(Array.isArray(ordered) ? ordered.slice(0, Math.min(limit, MAX_LIMIT)).map(projected) : ordered),
);
