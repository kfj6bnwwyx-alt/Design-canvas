/**
 * `npm run test:storybook`: the canvas in front of real Storybooks. It writes a React and a Vue project in temporary
 * folders, installs the current Storybook in each from the public npm registry, starts it and a built canvas on free
 * ports, and drives the board in your installed Google Chrome. Needs the network, so it stays out of `npm test`.
 * Claude is never run: the script changes the source and marks the edit applied over MCP, as Claude would.
 * `--serial` checks one Storybook after the other, on a machine too busy for both.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { type Browser, chromium, expect, type Page } from '@playwright/test';
import { SNAPSHOT_SPREAD } from '../src/shared/snapshots.ts';
import { storyPath } from '../src/shared/stories.ts';
import { type Env, freePorts, run, startCanvas, startUntil, stopAndWait } from './packRun.ts';
import { AFTER, BEFORE, PROJECTS, type StorybookProject } from './storybookProjects.ts';

const REPO = path.resolve(import.meta.dirname, '..');
const CANVAS = path.join(REPO, 'bin/canvas.js');
/** The longest each thing waited for may take, on a busy machine. */
const WAIT = 60_000;
const STARTS = 180_000;

const pageOf = (state: string) => storyPath(`forms-button--${state}`);

/** What of this shell's environment is passed on. Nothing else, so no token reaches a package's install script. */
const PASSED_ON = /^(PATH|TMPDIR|LANG|LC_\w+|(https?|all|no)_proxy)$/i;

/** An environment that reaches none of this machine's npm, Storybook or Claude settings, and reports nothing. */
async function cleanEnv(work: string): Promise<Env> {
  const home = path.join(work, 'home');
  await fs.mkdir(home, { recursive: true });
  const kept = Object.entries(process.env).filter(([name]) => PASSED_ON.test(name));
  return {
    ...Object.fromEntries(kept),
    PATH: `${path.dirname(process.execPath)}${path.delimiter}${process.env.PATH ?? ''}`,
    HOME: home,
    npm_config_cache: path.join(work, 'cache'),
    npm_config_userconfig: path.join(home, 'npmrc'),
    npm_config_globalconfig: path.join(home, 'npmrc-global'),
    npm_config_registry: 'https://registry.npmjs.org/',
    npm_config_update_notifier: 'false',
    STORYBOOK_DISABLE_TELEMETRY: '1',
    CANVAS_CLAUDE_HOME: home,
  };
}

async function writeProject(dir: string, project: StorybookProject): Promise<void> {
  const pkg = { name: 'canvas-storybook-check', private: true, type: 'module' };
  const files = { 'package.json': `${JSON.stringify(pkg)}\n`, ...project.files };
  for (const [name, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(dir, name)), { recursive: true });
    await fs.writeFile(path.join(dir, name), text);
  }
}

async function version(dir: string, name: string): Promise<string> {
  const text = await fs.readFile(path.join(dir, 'node_modules', name, 'package.json'), 'utf8');
  return (JSON.parse(text) as { version: string }).version;
}

/** One Storybook with its canvas, and the board open on it. */
interface Check {
  project: StorybookProject;
  dir: string;
  board: string;
  storybook: string;
  page: Page;
  passed: (what: string) => void;
}

const screen = (check: Check, name: string) =>
  check.page.locator('.device').filter({ has: check.page.getByText(name, { exact: true }) });
const inside = (check: Check, name: string) => screen(check, name).locator('iframe').contentFrame();

async function json<T>(url: string): Promise<T> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(WAIT) });
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}`);
  return (await answer.json()) as T;
}

interface Listed {
  stories: { name: string; title: string; file?: string; component?: string }[];
}

async function listsStories(check: Check): Promise<void> {
  const { stories } = await json<Listed>(`${check.board}api/stories`);
  expect(
    stories.map((s) => s.name),
    'the stories listed, without the !dev one',
  ).toEqual(['Default', 'Disabled', 'Throws']);
  const { component, stories: file } = check.project;
  expect(stories[0], 'what a story says of its files').toMatchObject({ title: 'Forms/Button', component, file });
  check.passed('lists Default, Disabled and Throws with their files, and not the !dev story');
}

async function addsStates(check: Check): Promise<void> {
  const { page } = check;
  await page.goto(check.board);
  await expect(page.locator('.device'), 'the first screen').toHaveCount(1, { timeout: WAIT });
  await page.getByRole('button', { name: 'Add more' }).click();
  await page.getByRole('menuitem', { name: 'Component states…' }).click({ timeout: WAIT });
  const form = page.getByRole('dialog', { name: 'Component states' });
  await form.getByRole('checkbox', { name: 'Forms/Button' }).check();
  await form.getByRole('button', { name: 'Add 3 screens' }).click();
  await expect(page.locator('.device'), 'a screen for each state').toHaveCount(4, { timeout: WAIT });
  await expect(page.locator('.heading .heading-text')).toHaveText(['Forms/Button']);
}

async function connectsAndFits(check: Check): Promise<void> {
  for (const state of ['Default', 'Disabled']) {
    const name = `Button / ${state}`;
    await expect(inside(check, name).locator('canvas-inspector-overlay'), `${name}'s inspector`).toBeAttached({
      timeout: WAIT,
    });
    await expect(inside(check, name).locator('.btn'), `${name}'s button`).toBeVisible({ timeout: WAIT });
  }
  await expect(inside(check, 'Button / Disabled').locator('.btn')).toBeDisabled();
  // Fitted to its page: far shorter than the Mobile device it was added at.
  const height = () =>
    screen(check, 'Button / Default')
      .locator('iframe')
      .evaluate((el) => el.clientHeight);
  await expect.poll(height, { message: 'the screen fits its story', timeout: WAIT }).toBeLessThan(600);
  check.passed(`two stories connect, and Default fits to ${await height()} px`);
}

async function takesHotUpdate(check: Check): Promise<void> {
  const button = inside(check, 'Button / Default').locator('.btn');
  await expect(button).toHaveCSS('border-radius', '6px');
  await button.evaluate(() => {
    (window as { sameDocument?: boolean }).sameDocument = true;
  });
  await change(check, BEFORE.radius, AFTER.radius);
  await expect(button, 'the new radius').toHaveCSS('border-radius', '11px', { timeout: WAIT });
  const same = await button.evaluate(() => (window as { sameDocument?: boolean }).sameDocument === true);
  expect(same, 'the page took the change without loading again').toBe(true);
  check.passed('a style change arrives by hot update, with no reload');
}

async function change(check: Check, from: string, to: string): Promise<void> {
  const file = path.join(check.dir, check.project.styles);
  const text = await fs.readFile(file, 'utf8');
  if (!text.includes(from)) throw new Error(`${check.project.styles} no longer says ${from}`);
  await fs.writeFile(file, text.replace(from, to));
}

interface Taken {
  edits: { id: string }[];
}

interface Context {
  story?: { title: string; name: string; file?: string; component?: string };
}

const textOf = (result: unknown) => (result as { content?: { text?: string }[] }).content?.[0]?.text ?? '';

/** What Claude does with the one edit that waits: takes it, reads its context, changes the source and marks it. */
async function appliesAsClaude(check: Check): Promise<void> {
  const client = new Client({ name: 'test-storybook', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${check.board}mcp`)));
  try {
    const taken = JSON.parse(textOf(await client.callTool({ name: 'get_pending_edits', arguments: {} }))) as Taken;
    expect(taken.edits, 'the edit waiting for Claude').toHaveLength(1);
    const [{ id }] = taken.edits;
    const read = await client.readResource({ uri: `canvas://edits/${id}/context` });
    const context = JSON.parse((read.contents[0] as { text: string }).text) as Context;
    const { component, stories: file } = check.project;
    expect(context.story, "the story in the edit's context").toEqual({
      title: 'Forms/Button',
      name: 'Default',
      file,
      component,
    });
    await change(check, BEFORE.padding, AFTER.padding);
    const marked = await client.callTool({ name: 'mark_applied', arguments: { id } });
    expect(marked.isError ?? false, `mark_applied: ${textOf(marked)}`).toBe(false);
  } finally {
    await client.close();
  }
}

async function verifiesAnEdit(check: Check): Promise<void> {
  const { page } = check;
  const button = inside(check, 'Button / Default').locator('.btn');
  await button.click();
  await expect(page.locator('.sel-name'), 'the button is selected').toHaveText('button.btn', { timeout: WAIT });
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('14');
  await top.press('Enter');
  await expect(button).toHaveCSS('padding-top', '14px');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state'), 'the edit waits').toHaveText('Waiting for Claude', { timeout: WAIT });
  await appliesAsClaude(check);
  await expect(page.locator('.edit-state'), 'the edit is verified').toHaveText('Verified', { timeout: WAIT });
  await expect(button, 'the 14px is the source’s, not the preview’s').not.toHaveAttribute('style', /padding-top/);
  await expect(button).toHaveCSS('padding-top', '14px');
  check.passed("an edit's context names the story, and marked applied after its source changed it is Verified");
}

interface Snapshots {
  snapshots: { page: string }[];
}

async function snapshotsOfStates(check: Check): Promise<string[]> {
  const { snapshots } = await json<Snapshots>(`${check.board}api/snapshots`);
  return ['default', 'disabled', 'throws'].filter((state) => snapshots.some((s) => s.page === pageOf(state)));
}

/** A story that throws shows Storybook's error, and nothing of it is kept as how the page last looked. */
async function keepsNoneOfACrash(check: Check): Promise<void> {
  const crashed = inside(check, 'Button / Throws');
  await expect(crashed.locator('body'), "Storybook's error page").toHaveClass(/sb-show-errordisplay/, {
    timeout: WAIT,
  });
  await expect(crashed.locator('canvas-inspector-overlay'), 'its inspector').toBeAttached({ timeout: WAIT });
  await expect
    .poll(() => snapshotsOfStates(check), { message: 'the good states are kept', timeout: WAIT })
    .toEqual(expect.arrayContaining(['default', 'disabled']));
  // Every screen's own delay has passed by now, the crashed one's too.
  await check.page.waitForTimeout(SNAPSHOT_SPREAD * 2);
  expect(await snapshotsOfStates(check), 'no snapshot of the story that throws').toEqual(['default', 'disabled']);
  check.passed('a story that throws leaves no snapshot, where the others do');
}

async function startStorybook(dir: string, env: Env, port: number): Promise<void> {
  const bin = path.join(dir, 'node_modules/.bin/storybook');
  const args = ['dev', '-p', String(port), '--exact-port', '--ci', '--no-version-updates', '--disable-telemetry'];
  await startUntil(bin, args, { cwd: dir, env }, /Storybook ready/, STARTS);
}

async function startBoard(dir: string, env: Env, storybook: string): Promise<string> {
  const [port, appPort, draftPort] = await freePorts(3);
  const ports = ['--port', port, '--app-port', appPort, '--draft-port', draftPort].map(String);
  const args = [CANVAS, '--target', storybook, '--project', dir, '--no-claude', ...ports];
  await startCanvas(process.execPath, args, { cwd: dir, env });
  return `http://localhost:${port}/__canvas/`;
}

async function install(work: string, project: StorybookProject): Promise<{ dir: string; env: Env; said: string }> {
  const dir = path.join(work, project.name.toLowerCase());
  const env = await cleanEnv(work);
  await writeProject(dir, project);
  await run('npm', ['install', '--no-audit', '--no-fund', ...project.packages], { cwd: dir, env });
  const names = ['storybook', project.renderer, 'vite'];
  const versions = await Promise.all(names.map(async (name) => `${name} ${await version(dir, name)}`));
  return { dir, env, said: versions.join(', ') };
}

/** Everything for one of the projects, from its install. Each has a work folder of its own, and a browser context. */
async function checkProject(work: string, browser: Browser, project: StorybookProject): Promise<void> {
  const passed = (what: string) => process.stdout.write(`  ${project.name}: ${what}\n`);
  const { dir, env, said } = await install(work, project);
  passed(`installed ${said}`);
  const [port] = await freePorts(1);
  await startStorybook(dir, env, port);
  const storybook = `http://localhost:${port}`;
  const board = await startBoard(dir, env, storybook);
  const context = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  const page = await context.newPage();
  page.setDefaultTimeout(WAIT);
  const check = { project, dir, board, storybook, page, passed };
  try {
    await listsStories(check);
    await addsStates(check);
    await connectsAndFits(check);
    await keepsNoneOfACrash(check);
    await takesHotUpdate(check);
    await verifiesAnEdit(check);
  } finally {
    await context.close();
  }
}

async function built(): Promise<void> {
  for (const file of ['dist/shell/index.html', 'dist/inspector.js']) {
    const there = await fs.stat(path.join(REPO, file)).catch(() => null);
    if (!there) throw new Error(`${file} is missing: run npm run build first.`);
  }
}

async function test(folders: string[], serial: boolean): Promise<void> {
  await built();
  // Its own signal handling would end the script before anything was cleaned up.
  const browser = await chromium.launch({
    channel: 'chrome',
    handleSIGINT: false,
    handleSIGTERM: false,
    handleSIGHUP: false,
  });
  const one = async (project: StorybookProject) => {
    const work = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-storybook-'));
    folders.push(work);
    try {
      await checkProject(work, browser, project);
    } catch (err) {
      // Stopped by hand: what failed only failed because its servers were stopped.
      if (interrupted) return;
      process.stdout.write(`  ${project.name}: FAILED\n${(err as Error).stack ?? err}\n`);
      throw err;
    }
  };
  try {
    const results: PromiseSettledResult<void>[] = [];
    if (!serial) results.push(...(await Promise.allSettled(PROJECTS.map(one))));
    else
      for (const project of PROJECTS) {
        // Ctrl+C in one stops the lot: the next would make a folder behind the clean-up.
        if (interrupted) break;
        results.push(...(await Promise.allSettled([one(project)])));
      }
    if (results.some((r) => r.status === 'rejected')) process.exitCode = 1;
  } finally {
    await browser.close();
  }
}

const { values } = parseArgs({ options: { serial: { type: 'boolean', default: false } } });
const folders: string[] = [];
let interrupted = false;
const started = Date.now();
const cleanUp = async () => {
  await stopAndWait();
  for (const work of folders) await fs.rm(work, { recursive: true, force: true });
};
// `on`, not `once`: a second Ctrl+C must not end the script with its servers still running.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.on(signal, () => {
    interrupted = true;
    cleanUp().then(() => process.exit(1));
  });
try {
  await test(folders, values.serial);
  if (interrupted) process.exitCode = 1;
  const seconds = Math.round((Date.now() - started) / 1000);
  const outcome = process.exitCode ? 'FAILED' : 'passed';
  process.stdout.write(`  ${interrupted ? 'stopped' : outcome} in ${seconds} s\n`);
} finally {
  await cleanUp();
}
