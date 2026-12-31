import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** The site's home: a repo of its own, so that what is published leaves out the plans and the list of gaps. */
const DOCS_REPO = 'https://github.com/kfj6bnwwyx-alt/Design-canvas-docs.git';
const BRANCH = 'refs/heads/main';

/** The site's commits say this, never the address in the person's own git settings. */
const PUBLIC_NAME = 'kfj6bnwwyx-alt';
const PUBLIC_EMAIL = `${PUBLIC_NAME}@users.noreply.github.com`;
const IDENTITY = {
  GIT_AUTHOR_NAME: PUBLIC_NAME,
  GIT_AUTHOR_EMAIL: PUBLIC_EMAIL,
  GIT_COMMITTER_NAME: PUBLIC_NAME,
  GIT_COMMITTER_EMAIL: PUBLIC_EMAIL,
};

/** Plans, the list of gaps and the notes on the code are for working on the canvas, not for its readers. */
export const isInternal = (file: string) => /^((plan-.*|gaps)\.md$|code\/)/.test(file);

const git = (args: string[], env: Record<string, string> = {}) =>
  execFileSync('git', args, { encoding: 'utf8', env: { ...process.env, ...env } }).trim();

/** The committed docs folder without what's internal, built in an index of its own so nothing here is touched. */
function publishedTree(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-docs-'));
  const env = { GIT_INDEX_FILE: path.join(dir, 'index') };
  try {
    git(['read-tree', 'HEAD:docs'], env);
    const internal = git(['ls-files'], env).split('\n').filter(isInternal);
    if (internal.length) git(['update-index', '--force-remove', ...internal], env);
    return git(['write-tree'], env);
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
}

/** What the public repo is at now, fetched so a new commit can follow it. Null while it's empty. */
function publicHead(): string | null {
  const [head] = git(['ls-remote', DOCS_REPO, BRANCH]).split(/\s/);
  if (!head) return null;
  git(['fetch', '--no-tags', DOCS_REPO, BRANCH]);
  return head;
}

function publish() {
  if (git(['status', '--porcelain', 'docs'])) console.log('Uncommitted changes in docs/ are left out.');
  const tree = publishedTree();
  const head = publicHead();
  if (head && git(['rev-parse', `${head}^{tree}`]) === tree) {
    console.log('The published docs are already up to date.');
    return;
  }
  const message = `Publish the docs from ${git(['rev-parse', '--short', 'HEAD'])}`;
  const commit = git(['commit-tree', tree, ...(head ? ['-p', head] : []), '-m', message], IDENTITY);
  git(['push', DOCS_REPO, `${commit}:${BRANCH}`]);
  console.log(`Published. GitHub Pages updates in a minute or so: ${message}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) publish();
