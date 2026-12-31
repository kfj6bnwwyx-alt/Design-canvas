import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** CLAUDE.md is read by every session, so it stays short: rules and a map to docs/code/. */
const LIMIT = 12_000;

const read = (file: string) => fs.readFileSync(file, 'utf8');
const areas = fs.readdirSync('docs/code').map((file) => `docs/code/${file}`);
const tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean);

const linksIn = (file: string) =>
  [...read(file).matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)]
    .map((match) => match[1] ?? '')
    .filter((link) => !link.includes('://'))
    .map((link) => path.posix.normalize(path.posix.join(path.posix.dirname(file), link)));

/** Named as files, but made by a run, served by the canvas, or in the project the canvas is on: not in this repo. */
const ELSEWHERE = [/^\.canvas/, /^\.claude\/settings\.json$/, /^dist\//, /^canvas:/, /^\//, /[<>…*]/];
/** A folder of `.canvas/drafts/`. */
const MADE_AT_RUN = new Set(['.removed/']);

const FILE = /^[\w@./{},*<>…-]+(\.(?:ts|tsx|mjs|mts|js|jsx|json|jsonl|jsonc|md|css|html|yml|sh|txt|scss)|\/)$/;

/** `a/{b,c}.html` is two names. */
const expanded = (name: string): string[] => {
  const braces = /\{([^}]*)\}/.exec(name);
  if (!braces) return [name];
  return (braces[1] ?? '').split(',').flatMap((part) => expanded(name.replace(braces[0], part)));
};

const namedIn = (file: string) =>
  [...read(file).matchAll(/`([^`\n]+)`/g)]
    .map((match) => match[1] ?? '')
    .filter((name) => FILE.test(name))
    .flatMap(expanded)
    .filter((name) => !MADE_AT_RUN.has(name) && !ELSEWHERE.some((pattern) => pattern.test(name)));

/** A name may leave out the folders before it. */
const exists = (name: string) =>
  name.endsWith('/')
    ? tracked.some((file) => `/${file}`.includes(`/${name}`))
    : tracked.some((file) => `/${file}`.endsWith(`/${name}`));

describe('CLAUDE.md', () => {
  it('is short', () => {
    expect(read('CLAUDE.md').length).toBeLessThanOrEqual(LIMIT);
  });

  it('links to every file under docs/code/', () => {
    const linked = new Set(linksIn('CLAUDE.md'));
    expect(areas.filter((file) => !linked.has(file))).toEqual([]);
  });

  it.each(['CLAUDE.md', ...areas])('%s has no link that leads nowhere', (file) => {
    expect(linksIn(file).filter((link) => !fs.existsSync(link))).toEqual([]);
  });

  it.each(['CLAUDE.md', ...areas])('%s names only files that exist', (file) => {
    expect([...new Set(namedIn(file).filter((name) => !exists(name)))]).toEqual([]);
  });
});
