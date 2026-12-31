import fs from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { type Board, deviceOf, type FrameModel, frameLabel } from '../../src/model/board.ts';
import { screenSize } from '../../src/model/publishedBoard.ts';
import { PUBLISHED_INSPECTOR } from '../../src/shared/published.ts';
import { gitOrigin } from '../git.ts';
import { launchScreenBrowser, type ScreenBrowser } from '../screenshot.ts';
import { neverRunFrom } from '../tools.ts';
import type { AppFetch } from './appFetch.ts';
import { assemble, type Published } from './assemble.ts';
import { type Built, builtFiles, filesIn } from './built.ts';
import { type CaptureJob, type CaptureResult, captureAll } from './capture.ts';
import { copyAppForDrafts } from './draftApps.ts';
import { checkOutFolder, NO_JEKYLL, prepareOutFolder, writeOutFolder } from './folder.ts';
import { checkAll } from './framing.ts';
import { withoutHidden } from './hidden.ts';
import { readDocImages } from './images.ts';
import { endsToFind } from './lineEnds.ts';
import { type PublishOptions, parsePublishArgs, USAGE } from './options.ts';
import { elementsToFind } from './pins.ts';
import { type ProjectBoard, readProject } from './read.ts';
import { Refused } from './refused.ts';
import { githubRepository } from './remote.ts';
import { type Facts, needsCapture, type Plan, planScreen, siteAddresses } from './sources.ts';
import { describeDone, describePublish } from './summary.ts';
import { readUnsent, withUnsentEdits } from './unsent.ts';

export interface PublishDeps {
  built: Built;
  launch: () => Promise<ScreenBrowser>;
  /** Whether to go ahead, having shown what will be published. */
  confirm: (yes: boolean) => Promise<boolean>;
  say: (text: string) => void;
  now: () => Date;
  /** How files of the app are asked for, for the drafts: by default over HTTP, from `--target`. */
  fetchApp?: AppFetch;
}

async function askToPublish(yes: boolean): Promise<boolean> {
  if (yes) return true;
  if (!process.stdin.isTTY) throw new Refused('Nothing was published: pass --yes to publish without being asked.');
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await rl.question('Publish? [y/N] ')).trim());
  } finally {
    rl.close();
  }
}

const isFolder = (dir: string) =>
  fs.stat(dir).then(
    (s) => s.isDirectory(),
    () => false,
  );

async function repositoryFor(o: PublishOptions): Promise<string | undefined> {
  if (o.issues) return o.issues;
  const origin = await gitOrigin(o.project);
  return (origin && githubRepository(origin)) || undefined;
}

/** What's known before deciding how screens show: the drafts, and whether the site's pages may be framed. */
async function gatherFacts(o: PublishOptions, project: ProjectBoard): Promise<Omit<Facts, 'noCapture'>> {
  const { framing, landed } = await checkAll(siteAddresses(project.board.frames, o.site));
  return { drafts: project.drafts, site: o.site, target: o.target, framing, landed };
}

/** A browser for the pictures, if any are needed; otherwise why there's none. */
async function openBrowser(
  frames: FrameModel[],
  facts: Omit<Facts, 'noCapture'>,
  launch: PublishDeps['launch'],
): Promise<{ browser?: ScreenBrowser; facts: Facts }> {
  if (!needsCapture(frames, facts)) return { facts };
  try {
    return { browser: await launch(), facts };
  } catch (err) {
    return { facts: { ...facts, noCapture: (err as Error).message } };
  }
}

function captureJobs({ board, threads, leaveOut }: ProjectBoard, plans: Map<string, Plan>): CaptureJob[] {
  return board.frames.flatMap((f) => {
    const plan = plans.get(f.id);
    return plan?.kind === 'capture'
      ? [
          {
            screen: f.id,
            url: plan.url,
            device: windowOf(f),
            size: screenSize(f),
            find: [...elementsToFind(threads, f), ...endsToFind(board, f)],
            css: plan.css,
            shadow: plan.shadow,
            tokens: plan.tokens,
            leaveOut,
          },
        ]
      : [];
  });
}

/** The device's window: a screen taller than its device still lays out in it, as it does in the canvas. */
function windowOf(frame: FrameModel): { width: number; height: number } {
  const { width, height } = deviceOf(frame);
  return { width, height };
}

/** Pictures are still taken without it, only with nothing to inspect them by. */
const captureBundle = (built: Built) => fs.readFile(built.capture, 'utf8').catch(() => undefined);

/** The viewer's files and the inspector, which the board's own files go beside. */
async function builtCopies(built: Built): Promise<{ files: Map<string, string | Uint8Array>; inspector: boolean }> {
  const files = new Map<string, string | Uint8Array>();
  for (const rel of await filesIn(built.viewer)) files.set(rel, await fs.readFile(path.join(built.viewer, rel)));
  const inspector = await fs.readFile(built.inspector).catch(() => null);
  if (inspector) files.set(PUBLISHED_INSPECTOR, inspector);
  return { files, inspector: !!inspector };
}

function addBoardFiles(into: Map<string, string | Uint8Array>, published: Published): void {
  for (const [rel, body] of published.files) {
    if (into.has(rel)) throw new Refused(`The viewer has a file of its own at ${rel}, where the board's goes.`);
    into.set(rel, body);
  }
}

const screenLabels = (board: Board): Record<string, string> =>
  Object.fromEntries(board.frames.map((f) => [f.id, `${frameLabel(f)} ${f.path}`]));

const notShown = (published: Published): string[] =>
  published.board.board.frames.flatMap((f) => {
    const source = published.board.sources[f.id];
    return source.kind === 'none' ? [`${frameLabel(f)} ${f.path}: ${source.why}`] : [];
  });

/** With `--unsent-edits`, the plans with the edits not yet sent on those that can show them, and where that was. */
async function dressedWithUnsent(o: PublishOptions, board: Board, plans: Map<string, Plan>, notices: string[]) {
  if (!o.unsentEdits) return { plans, unsent: undefined, notices };
  const read = await readUnsent(o.project);
  const dressed = withUnsentEdits(board, plans, read.edits, read.borrowed);
  return {
    plans: dressed.plans,
    unsent: { report: dressed.report, edits: read.edits.length, labels: screenLabels(board) },
    notices: [...notices, ...read.notices],
  };
}

/** Everything up to writing: read, check, say what will be published, ask, and take the pictures. */
async function prepare(o: PublishOptions, deps: PublishDeps): Promise<Published> {
  const read = await readProject(o.project);
  if (typeof read === 'string') throw new Refused(read);
  const { project, left } = o.withoutHidden ? withoutHidden(read) : { project: read, left: undefined };
  if (!(await isFolder(deps.built.viewer)))
    throw new Refused(
      `The board's viewer isn't built (looked in ${deps.built.viewer}). Run npm run build in the canvas's folder.`,
    );
  const outProblem = await checkOutFolder(o.out);
  if (outProblem) throw new Refused(outProblem);
  const issues = await repositoryFor(o);
  const { browser, facts } = await openBrowser(project.board.frames, await gatherFacts(o, project), deps.launch);
  try {
    const { board, threads, docs } = project;
    const planned = new Map(board.frames.map((f) => [f.id, planScreen(f, facts)]));
    const images = await readDocImages(o.project, docs);
    const apps = await copyAppForDrafts(planned, o.target, deps.fetchApp);
    const { plans, unsent, notices } = await dressedWithUnsent(o, board, apps.plans, [
      ...project.notices,
      ...images.notices,
      ...(apps.copy?.notices ?? []),
    ]);
    const summary = { out: o.out, title: o.title, board, plans, threads: threads.length, docs: docs.size, issues };
    const appFiles = apps.copy?.files ?? new Map<string, Uint8Array>();
    deps.say(
      describePublish({
        ...summary,
        images: images.files.size,
        appFiles: appFiles.size,
        appPaths: apps.copy?.paths,
        appSvgs: apps.copy?.inlined,
        notices,
        left,
        unsent,
      }),
    );
    if (!(await deps.confirm(o.yes))) throw new Refused('Nothing was published.');
    const jobs = captureJobs(project, plans);
    const shots = browser
      ? await captureAll(browser, jobs, { collect: await captureBundle(deps.built) })
      : new Map<string, CaptureResult>();
    const publishedAt = deps.now().toISOString();
    const { leaveOut } = project;
    const made = { title: o.title, publishedAt, board, threads, plans, shots, docs, images, appFiles, issues };
    return assemble({ ...made, leaveOut });
  } finally {
    await browser?.close();
  }
}

/** Publish the board as `o` says. Returns the exit code. */
export async function publish(o: PublishOptions, deps: PublishDeps): Promise<number> {
  try {
    const published = await prepare(o, deps);
    const { files, inspector } = await builtCopies(deps.built);
    addBoardFiles(files, published);
    const problem = await prepareOutFolder(o.out, [...files.keys(), NO_JEKYLL]);
    if (problem) throw new Refused(problem);
    await writeOutFolder(o.out, files);
    const capture = !!(await captureBundle(deps.built));
    deps.say(
      describeDone({
        out: o.out,
        site: o.site,
        inspector,
        capture,
        notShown: notShown(published),
        left: published.left,
      }),
    );
    return 0;
  } catch (err) {
    if (!(err instanceof Refused)) throw err;
    process.stderr.write(`${err.message}\n`);
    return 1;
  }
}

/** `canvas publish`. Returns the exit code. */
export async function runPublish(argv: string[]): Promise<number> {
  const parsed = parsePublishArgs(argv);
  if ('help' in parsed) {
    process.stdout.write(USAGE);
    return 0;
  }
  if ('error' in parsed) {
    process.stderr.write(`${parsed.error}\nSee canvas publish --help.\n`);
    return 1;
  }
  neverRunFrom(parsed.options.project);
  return publish(parsed.options, {
    built: await builtFiles(),
    launch: launchScreenBrowser,
    confirm: askToPublish,
    say: (text) => process.stdout.write(text),
    now: () => new Date(),
  });
}
