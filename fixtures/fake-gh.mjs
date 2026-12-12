#!/usr/bin/env node
// Stands in for `gh` in tests: prints canned `gh issue list --json` output.
//   CANVAS_FAKE_GH_FILE  a file whose text is printed (default: three issues: one of ours labelled `canvas`, one of
//                        ours from someone who may not label issues, so GitHub dropped the label, and one that isn't)
// Like gh, `--label` lists only the issues with that label.
//   CANVAS_FAKE_GH_FAIL  missing-repo | signed-out: fail the way gh does
//   CANVAS_FAKE_GH_LOG   a file the arguments are appended to
//   CANVAS_FAKE_GH_FAIL_ON  comment | close: `gh issue comment` or `gh issue close` fails; the others work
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
    state: 'CLOSED',
    url: 'https://github.com/acme/site/issues/13',
    comments: [],
  },
];
const label = args.includes('--label') ? args[args.indexOf('--label') + 1] : null;
const listed = label ? canned.filter((i) => i.labels.some((l) => l.name === label)) : canned;
// With a file of issues that say when they were updated, a search is answered as GitHub's is: `updated:<=<time>` keeps
// those updated by then, and `--limit` gives that many, the most recently updated first.
function searched(text) {
  const issues = JSON.parse(text);
  if (!Array.isArray(issues) || !issues.every((i) => i.updatedAt)) return text;
  const by = /updated:<=(\S+)/.exec(args[args.indexOf('--search') + 1] ?? '')?.[1];
  const limit = Number(args[args.indexOf('--limit') + 1]) || issues.length;
  const kept = issues.filter((i) => !by || i.updatedAt <= by);
  return JSON.stringify(kept.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).slice(0, limit));
}
process.stdout.write(
  process.env.CANVAS_FAKE_GH_FILE
    ? searched(readFileSync(process.env.CANVAS_FAKE_GH_FILE, 'utf8'))
    : JSON.stringify(listed),
);
