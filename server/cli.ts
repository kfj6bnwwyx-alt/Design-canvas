import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { isAgentId } from '../src/shared/claude.ts';
import { findOtherAgents } from './agents/find.ts';
import { problemWithAlso } from './alsoArgs.ts';
import { isBare, planBare, realLooks } from './bareStart.ts';
import { projectKey, projectRoot, startCanvas } from './canvas.ts';
import { canvasUrl } from './canvasUrl.ts';
import { parseCommand, portProblem } from './cliArgs.ts';
import { isClone } from './install.ts';
import { runIssues } from './issues/index.ts';
import { MCP_PATH } from './mcp.ts';
import { openBrowser, shouldOpen } from './openBrowser.ts';
import { otherCanvases } from './otherCanvas.ts';
import { protectedRootNote } from './protectedRoot.ts';
import { runPublish } from './publish/index.ts';
import { runSetup } from './setup/index.ts';
import { problemWithSourceHere } from './sourceHereArgs.ts';
import { neverRunFrom, whyPassedOver } from './tools.ts';
import { canvasVersion } from './version.ts';

if (process.argv[2] === 'setup') process.exit(await runSetup(process.argv.slice(3)));
if (process.argv[2] === 'publish') process.exit(await runPublish(process.argv.slice(3)));
if (process.argv[2] === 'issues') process.exit(await runIssues(process.argv.slice(3)));

const USAGE = `Usage: canvas setup [--check] [--port 4400] (see canvas setup --help)
       canvas [--project <dir>]
       canvas publish --out <dir> [--project <dir>] [--site <url>] [--target <url>] (see canvas publish --help)
       canvas issues [--project <dir>] [--repo <owner/name>] [--check] (see canvas issues --help)
       canvas --target <url> [--port 4400] [--project <dir>] [--safe [--allow <path>]...]
       canvas --target <deployed url> --review [--project <dir>]
       canvas --target <deployed url> --source-here [--review] [--project <dir>]
       canvas --target <url> --also <script> [--project <dir>]
       canvas --no-app [--project <dir>]

With no address, the board opens on the app running from this folder, or one its dev
or start script can start.

  -t, --target   URL of the running dev server to inspect (e.g. http://localhost:5173)
      --open     Open the board in your browser (canvas with no address does, in a terminal)
      --no-open  Don't open it
  -p, --port     Port for the canvas (default 4400)
      --app-port Port the proxied app is served on, a separate origin (default: the canvas's + 1)
      --draft-port Port draft screens are served on, another origin (default: the app's + 1)
      --project  The app's source folder, read to detect its framework and CSS
                 scale (default: the current folder; in a home or root folder
                 nothing is saved unless you pass it)
      --also     Start this script of the project's package.json too, before the app's, when
                 the app is started from the canvas (repeatable): an API the app needs, say.
                 A name from package.json, never a command line. Add @<port> (api@4000)
                 to start the app once that local port answers, and a path (api@4000/health)
                 to wait until a GET of it there answers with a status under 500
      --safe     Safe mode: refuse the app's writes (POST, PUT, PATCH, DELETE and
                 non-HMR websockets) so clicking around can't change your data
      --allow    With --safe, let writes under this path through (repeatable),
                 e.g. --allow /api/search
      --review   The target is a deployed site, such as a preview: safe mode is on, and
                 comments and edits collect in .canvas/ for someone with the repo. Put a
                 Vercel preview's protection bypass in CANVAS_BYPASS_TOKEN if it needs one
      --source-here
                 The project folder is the source of the deployed site that is the target, so
                 Claude may be run from the board to change it. Changes show on the site after a
                 deploy, and what you select, comment on or send from its pages goes to Claude.
                 Only for a site on another machine, or with --review, and only with Claude
      --no-app   No app to show: start with an empty canvas and draft screens on it
      --no-claude  Don't run an agent from the board; Claude can still connect over MCP
      --no-direct  Never write a class swap to the source from the board; every edit goes
                 to Claude. Without this the board has a switch for it, off to begin with
      --agent    Which agent runs from the board: claude (the default), codex or devin.
                 Codex and Devin are offered in the panel when they're installed
      --dev      Develop the canvas itself: shell via Vite with HMR
  -v, --version  Print the canvas's version
`;

const parsed = parseCommand(
  {
    allowPositionals: true,
    options: {
      target: { type: 'string', short: 't' },
      port: { type: 'string', short: 'p' },
      open: { type: 'boolean', default: false },
      'no-open': { type: 'boolean', default: false },
      'app-port': { type: 'string' },
      'draft-port': { type: 'string' },
      project: { type: 'string' },
      safe: { type: 'boolean', default: false },
      review: { type: 'boolean', default: false },
      'no-app': { type: 'boolean', default: false },
      also: { type: 'string', multiple: true, default: [] },
      'source-here': { type: 'boolean', default: false },
      'no-claude': { type: 'boolean', default: false },
      'no-direct': { type: 'boolean', default: false },
      agent: { type: 'string' },
      allow: { type: 'string', multiple: true, default: [] },
      dev: { type: 'boolean', default: false },
      version: { type: 'boolean', short: 'v', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  },
  'Run canvas --help for the options.',
);
if ('problem' in parsed) {
  process.stderr.write(`${parsed.problem}\n`);
  process.exit(1);
}
const { values, positionals } = parsed;
// Before anything is started, for a canvas run from another folder than the project's.
neverRunFrom(path.resolve(values.project ?? '.'));

if (values.version) {
  process.stdout.write(`${canvasVersion() ?? 'unknown'}\n`);
  process.exit(0);
}
const badPort = portProblem({ port: values.port, 'app-port': values['app-port'], 'draft-port': values['draft-port'] });
if (badPort) {
  process.stderr.write(`${badPort}\n`);
  process.exit(1);
}

const NEEDS_TARGET = `--review and --source-here are about a deployed site, so they need its address:
canvas --target https://your-site.example --review
`;

// Never fetched: it only names the board and what's shown as its title.
const NO_APP_TARGET = 'http://drafts.localhost/';
const noApp = values['no-app'];
const named = values.target ?? positionals[0];
if (noApp && (values.target || positionals.length || values.review || values.safe)) {
  process.stderr.write('--no-app has no target to show or protect: leave out --target, --review and --safe\n');
  process.exit(1);
}
if (values.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}
const bare = isBare({ target: named, noApp, ofSite: values.review || values['source-here'] });
const opening = shouldOpen({
  open: values.open,
  noOpen: values['no-open'],
  bare,
  terminal: !!process.stdout.isTTY,
});

/** The canvas already open for a folder, if one is. */
async function runningPort(project: string): Promise<number | null> {
  const root = await projectRoot(project);
  return (await otherCanvases(root, projectKey(root), process.pid))[0]?.port ?? null;
}

/** With no address, the app this folder runs; or why there's nothing to start, said, and this process ended. */
async function findTarget() {
  const portsGiven = [values.port, values['app-port'], values['draft-port']].some((p) => p !== undefined);
  const ask = { project: path.resolve(values.project ?? '.'), args: process.argv.slice(2), portsGiven };
  const plan = await planBare(ask, realLooks(runningPort));
  if ('code' in plan) {
    (plan.code ? process.stderr : process.stdout).write(`${plan.say}\n`);
    if (plan.open && opening) openBrowser(plan.open);
    process.exit(plan.code);
  }
  process.stdout.write(`\n  ${plan.say}\n`);
  return plan;
}

if (values.dev && !(await isClone())) {
  process.stderr.write('--dev is for developing the canvas, and needs a clone of it: this one is installed.\n');
  process.exit(1);
}

const chosenAgent = values.agent && isAgentId(values.agent) ? values.agent : undefined;
if (values.agent && !chosenAgent) {
  process.stderr.write(`--agent is claude, codex or devin, not ${values.agent}\n`);
  process.exit(1);
}
// Only what is about a deployed site is left without an address here.
if (!bare && !noApp && !named) {
  process.stderr.write(`${NEEDS_TARGET}\n${USAGE}`);
  process.exit(1);
}
const start = bare ? await findTarget() : null;
const target = noApp ? NO_APP_TARGET : (start?.target.href ?? named ?? '');
let targetUrl: URL;
try {
  targetUrl = new URL(/^https?:\/\//.test(target) ? target : `http://${target}`);
} catch {
  process.stderr.write(`Invalid --target: ${target}\n`);
  process.exit(1);
}

// Before the other agents are looked for: it refuses them, installed or not.
const sourceHereProblem = await problemWithSourceHere(values['source-here'], {
  project: path.resolve(values.project ?? '.'),
  noApp,
  review: values.review,
  noClaude: values['no-claude'],
  agent: chosenAgent,
  target: targetUrl,
});
if (sourceHereProblem) {
  process.stderr.write(`${sourceHereProblem}\n`);
  process.exit(1);
}

const otherAgents = values['no-claude'] ? [] : await findOtherAgents();
if (chosenAgent && chosenAgent !== 'claude' && !otherAgents.some((a) => a.id === chosenAgent)) {
  const why = whyPassedOver(chosenAgent) ?? "it isn't installed here, or it's too old";
  process.stderr.write(`--agent ${chosenAgent}: ${why}\n`);
  process.exit(1);
}

const badAllow = values.allow.find((p) => !p.startsWith('/'));
const safeMode = values.safe || values.review;
if (badAllow !== undefined || (values.allow.length && !safeMode)) {
  process.stderr.write(
    badAllow !== undefined
      ? `--allow takes a path starting with /: ${badAllow}\n`
      : '--allow only applies with --safe or --review\n',
  );
  process.exit(1);
}

/** The token comes from the environment so that it stays out of the process list and shell history. */
function reviewOptions() {
  const token = process.env.CANVAS_BYPASS_TOKEN;
  return token ? { headers: { 'x-vercel-protection-bypass': token } } : {};
}

const alsoProblem = await problemWithAlso(values.also, {
  project: path.resolve(values.project ?? '.'),
  noApp,
  review: !!values.review,
  target: targetUrl,
});
if (alsoProblem) {
  process.stderr.write(`${alsoProblem}\n`);
  process.exit(1);
}

const port = Number(values.port ?? start?.port ?? 4400);
const appPortArg = values['app-port'] === undefined ? undefined : Number(values['app-port']);
const project = path.resolve(values.project ?? '.');
let appPort = appPortArg ?? port + 1;
const draftPortArg = values['draft-port'] === undefined ? undefined : Number(values['draft-port']);
let draftPort = draftPortArg ?? appPort + 1;
let tidiedDrafts: string[] = [];
let keepsNothingIn: string | undefined;
let notices: string[] = [];
try {
  const server = await startCanvas({
    target: targetUrl.href,
    port,
    appPort: appPortArg,
    draftPort: draftPortArg,
    dev: values.dev,
    project,
    projectNamed: values.project !== undefined,
    safe: safeMode ? { allow: values.allow } : undefined,
    noApp,
    also: values.also.length ? values.also : undefined,
    review: values.review ? reviewOptions() : undefined,
    sourceHere: values['source-here'],
    claudeBin: values['no-claude'] ? undefined : (process.env.CANVAS_CLAUDE_BIN ?? 'claude'),
    direct: !values['no-direct'],
    otherAgents,
    agent: chosenAgent,
    onPageRefused: (link) =>
      process.stdout.write(
        `  A page of the canvas was opened while an agent works, so it can only look. If it was you, open this once: ${link}\n`,
      ),
    onBlocked: (b) =>
      process.stdout.write(`  Safe mode blocked ${b.kind === 'websocket' ? 'websocket' : b.method} ${b.path}\n`),
  });
  appPort = (server.app.address() as AddressInfo).port;
  draftPort = (server.draftsServer.address() as AddressInfo).port;
  tidiedDrafts = server.tidiedDrafts;
  keepsNothingIn = server.keepsNothingIn;
  notices = server.notices;
} catch (err) {
  const e = err as NodeJS.ErrnoException & { appPort?: boolean; draftPort?: boolean };
  const inUse = e.appPort
    ? `Port ${appPort} (the app's, the canvas's + 1 by default) is in use; pass --app-port.`
    : e.draftPort
      ? `Port ${draftPort} (for drafts, the app's + 1 by default) is in use; pass --draft-port.`
      : `Port ${port} is in use; pass --port.`;
  process.stderr.write(e.code === 'EADDRINUSE' ? `${inUse}\n` : `${e.stack ?? e}\n`);
  process.exit(1);
}

// Through exit, so a dev server or a run of Claude the canvas started stops with it.
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, () => process.exit(0));

const safeLine = safeMode ? `  Safe    on${values.allow.length ? ` (allowing ${values.allow.join(', ')})` : ''}\n` : '';
const whole =
  `\n  Canvas  ${canvasUrl(port)}\n  Target  ${noApp ? 'none, drafts only' : targetUrl.href}\n` +
  `  App     http://localhost:${appPort}/ (the canvas frames it from here, on its own origin)\n` +
  `  Drafts  http://localhost:${draftPort}/ (a third origin, for pages Claude writes)\n` +
  `  Source  ${project}\n${safeLine}` +
  `  MCP     http://localhost:${port}${MCP_PATH}\n` +
  `          connect Claude Code, for every folder, once: canvas setup${port === 4400 ? '' : ` --port ${port}`}\n\n`;
// `canvas` alone says where the board and the app are. The rest is for whoever named the app.
const short = `\n  Canvas  ${canvasUrl(port)}\n  App     ${targetUrl.origin}\n${safeLine}\n`;
process.stdout.write(bare ? short : whole);
if (opening) openBrowser(canvasUrl(port));
if (tidiedDrafts.length)
  process.stdout.write(
    `  Set aside ${tidiedDrafts.length} draft${tidiedDrafts.length === 1 ? '' : 's'} unchanged for 14 days and on no screen, in .canvas/drafts/.removed/: ${tidiedDrafts.join(', ')}\n\n`,
  );
if (keepsNothingIn) process.stdout.write(`  ${protectedRootNote(keepsNothingIn)}\n\n`);
for (const note of notices) process.stdout.write(`  ${note}\n\n`);
