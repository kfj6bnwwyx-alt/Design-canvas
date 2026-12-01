import { execFile } from 'node:child_process';
import { isRepository } from '../../src/shared/published.ts';

const NAME = /^[\w.-]{1,100}$/;

function repository(owner: string, name: string): string | null {
  const repo = name.replace(/\.git$/, '');
  if (!NAME.test(owner) || !NAME.test(repo) || repo === '.' || repo === '..') return null;
  const url = `https://github.com/${owner}/${repo}`;
  return isRepository(url) ? url : null;
}

/** `--issues owner/name` as the repository's address, or null when it isn't that. */
export function issuesFromFlag(value: string): string | null {
  const parts = value.split('/');
  return parts.length === 2 ? repository(parts[0], parts[1]) : null;
}

const SSH = /^(?:ssh:\/\/)?git@github\.com[:/]([^/]+)\/([^/]+?)\/?$/;

/**
 * The GitHub repository a git remote points at, as its web address, or null when it's elsewhere. Only the owner and name
 * are kept, so a token in an https remote goes no further.
 */
export function githubRepository(remote: string): string | null {
  const text = remote.trim();
  const ssh = SSH.exec(text);
  if (ssh) return repository(ssh[1], ssh[2]);
  if (!URL.canParse(text)) return null;
  const url = new URL(text);
  if (url.protocol !== 'https:' || url.hostname !== 'github.com') return null;
  const parts = url.pathname.split('/').filter(Boolean);
  return parts.length === 2 ? repository(parts[0], parts[1]) : null;
}

/** The project's `origin` remote, or null when there's no git or no such remote. */
export function gitOrigin(project: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile('git', ['-C', project, 'remote', 'get-url', 'origin'], { timeout: 10_000 }, (err, stdout) =>
      resolve(err ? null : stdout.trim() || null),
    );
  });
}
