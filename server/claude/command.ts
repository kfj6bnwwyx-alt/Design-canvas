import type { RunChoice } from '../../src/shared/runChoice.ts';
import type { ClosedPorts } from '../canvas/ownPorts.ts';
import { keptThere } from './keptPaths.ts';
import { keptPatterns } from './keptPatterns.ts';
import { KEPT_FROM_LOOKING, LOOK_BUILT_IN, LOOK_REFUSED, LOOK_TOOLS, servedToLook } from './lookOnly.ts';
import { CANT_INSTALL, CLAUDE_SYSTEM_PROMPT, CLAUDE_TOOL_NOTES, deployedNotes, LOOK_SYSTEM_PROMPT } from './prompt.ts';
import { closedInSandbox } from './runNetwork.ts';
import { runsOutside } from './runsOutside.ts';
import { SECRET_FILES } from './secretFiles.ts';

/** The canvas's permission tool, as Claude Code names it. */
export const APPROVAL_TOOL = 'approve_tool';
/** Marks MCP requests as coming from a run the canvas started, which alone get the permission tool. */
export const RUN_HEADER = 'x-canvas-run';

const HOME_SECRETS = [
  '~/.ssh',
  '~/.aws',
  '~/.azure',
  '~/.gnupg',
  '~/.config/gh',
  '~/.config/gcloud',
  '~/.docker',
  '~/.kube',
  '~/.npmrc',
  '~/.netrc',
  '~/.pgpass',
  '~/.git-credentials',
  '~/.vault-token',
  '~/.claude/.credentials.json',
  '~/.zsh_history',
  '~/.bash_history',
];

/** The secrets by the names that aren't on the list of what runs outside the sandbox, which are closed with it. */
const OTHER_SECRETS = SECRET_FILES.filter((name) => !runsOutside(name.replaceAll('*', 'x')));

/**
 * What a command can't write, for `denyWrite`: what would run outside the sandbox, and the secrets it can't read, since a
 * tool puts all of an `.env` in its environment. Patterns only on a Mac, the one place Claude Code takes them.
 */
export const keptFromCommands = (root: string, platform = process.platform): string[] =>
  (platform === 'darwin' ? [...keptPatterns(root), ...OTHER_SECRETS.map((f) => `**/${f}`)] : keptThere(root)).map(
    (at) => `${root}/${at}`,
  );

const noReading = (files: readonly string[]) => files.flatMap((f) => [`Read(./${f})`, `Read(./**/${f})`]);
const secretRules = () => noReading(SECRET_FILES);

/**
 * The Read rules only cover the Read tool, and Claude Code lets read-only shell commands through without asking, so
 * `grep -r` would read those files anyway. Its sandbox stops that at the operating system, and sends anything reaching
 * the network to the permission tool, as a request of its own that isn't the command's, so a yes "for this run" to
 * commands (`grantFor`) never covers it. Commands can't opt out of it: what needs more is for the person to run
 * themselves. Where there's no sandbox to be had (Windows, Linux without bubblewrap) this does nothing, only the rules
 * are left, and every command is asked about.
 */
const runSettings = (root: string, closedPorts: ClosedPorts) => ({
  // A cloned project's hooks would run with no one asked: headless, there's no dialog to trust the folder.
  disableAllHooks: true,
  sandbox: {
    enabled: true,
    autoAllowBashIfSandboxed: false,
    allowUnsandboxedCommands: false,
    // Refused before the person is asked, and after any yes: the canvas answers for them there (runNetwork.ts).
    network: { deniedDomains: closedInSandbox(closedPorts) },
    filesystem: {
      // Absolute: a relative pattern here isn't taken from the project, and silently protects nothing in it.
      denyRead: [...SECRET_FILES.flatMap((f) => [`${root}/${f}`, `${root}/**/${f}`]), ...HOME_SECRETS],
      // What would run outside it. Of a run's commands alone: a change by a file tool asks, and a yes makes it.
      denyWrite: keptFromCommands(root),
    },
  },
});

/** How long a permission call stays open waiting for the person, past which Approvals has already said no. */
export const TOOL_TIMEOUT = 40 * 60 * 1000;

export interface RunSetup {
  /** The project's real path. */
  root: string;
  mcpUrl: string;
  /** Sent in RUN_HEADER. */
  token: string;
  /** The conversation to carry on, if there is one. */
  sessionId?: string;
  /** The host of the deployed site its screens show, where the source it changes is here (`deployedNotes`). */
  deployedTo?: string;
  /** The canvas's own ports. */
  closedPorts?: ClosedPorts;
  /** The model and effort the person chose, each one of the canvas's own list (`parseRunChoice`). */
  choice?: RunChoice;
  /** It was asked only to look, so it's offered nothing that changes anything (lookOnly.ts). */
  look?: boolean;
}

const canvasTool = (name: string) => `mcp__canvas__${name}`;

/** What a run may use: every tool, where what needs a yes asks; or only what reads, the rest neither offered nor allowed. */
function toolFlags(look = false): string[] {
  if (!look) return ['--allowedTools', canvasTool('*'), '--disallowedTools', secretRules().join(',')];
  const names = Object.keys(LOOK_TOOLS);
  const refused = names.filter((name) => !servedToLook(name)).map(canvasTool);
  return [
    '--tools',
    LOOK_BUILT_IN.join(','),
    '--allowedTools',
    names.filter(servedToLook).map(canvasTool).join(','),
    '--disallowedTools',
    [...secretRules(), ...noReading(['.git/**', ...KEPT_FROM_LOOKING]), ...LOOK_REFUSED, ...refused].join(','),
  ];
}

/**
 * The arguments for one run: headless, streaming, with the canvas as its only MCP server. No settings files are read.
 * The person's own could stop a run to ask something nobody can answer here, and a project's come with a clone: its
 * `apiKeyHelper` is a command that runs outside the sandbox, and its `env` can send Claude's traffic and credentials to
 * another address. That leaves out CLAUDE.md too, so the system prompt points Claude at it. Reads stay on Claude Code's
 * defaults apart from secrets, and anything else that needs permission goes through the canvas's tool, which asks in
 * the panel.
 */
export function claudeArgs({
  root,
  mcpUrl,
  token,
  sessionId,
  deployedTo,
  closedPorts = [],
  choice,
  look,
}: RunSetup): string[] {
  const mcp = { mcpServers: { canvas: { type: 'http', url: mcpUrl, headers: { [RUN_HEADER]: token } } } };
  return [
    '-p',
    '--output-format',
    'stream-json',
    '--verbose',
    '--include-partial-messages',
    '--strict-mcp-config',
    '--mcp-config',
    JSON.stringify(mcp),
    '--setting-sources',
    '',
    '--permission-mode',
    'default',
    '--permission-prompt-tool',
    `mcp__canvas__${APPROVAL_TOOL}`,
    '--settings',
    JSON.stringify(runSettings(root, closedPorts)),
    ...toolFlags(look),
    '--append-system-prompt',
    look
      ? LOOK_SYSTEM_PROMPT
      : [
          CLAUDE_SYSTEM_PROMPT,
          CLAUDE_TOOL_NOTES,
          CANT_INSTALL,
          ...(deployedTo ? [deployedNotes(deployedTo)] : []),
        ].join('\n'),
    ...(choice?.model ? ['--model', choice.model] : []),
    ...(choice?.effort ? ['--effort', choice.effort] : []),
    ...(sessionId ? ['--resume', sessionId] : []),
  ];
}

/** Named like a secret, or holding one in a connection address, so a run's commands shouldn't be able to print it. */
const SECRET_VAR =
  /TOKEN|SECRET|PASS(?!THROUGH)|CREDENTIAL|AUTH|COOKIE|JWT|WEBHOOK|KUBECONFIG|NETRC|DIRECT_URL|_PWD$|KEY$|(^|_)PAT($|_)|(^|_)(API_?|PRIVATE_?)?KEY($|_)|(^|_)SK($|_)|DSN|DATABASE|_URI$|(^|_)(DB|PG|MYSQL|POSTGRES|REDIS|MONGO|AMQP|RABBIT)\w*_URL$/i;
/** A password in an address, whatever the variable's called. */
const SECRET_VALUE = /\/\/[^/\s:@]+:[^/\s@]+@/;
/** Claude Code can't reach anything without its own settings, or a proxy it has to go through. */
const NEEDED_VARS = /^(ANTHROPIC_|CLAUDE_)|PROXY$/i;
const holdsPassword = (name: string, value: string | undefined) =>
  !NEEDED_VARS.test(name) && SECRET_VALUE.test(value ?? '');

/** The environment with anything that looks like a secret taken out, for running what came with a project. */
export const withoutSecrets = (env: NodeJS.ProcessEnv): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(env).filter(([name, value]) => !SECRET_VAR.test(name) && !SECRET_VALUE.test(value ?? '')),
  );

/** What Claude Code itself may be signing in with. */
const OWN_VARS = /^(ANTHROPIC_|CLAUDE_)/;
const CLOUD_VARS = /^(AWS_|GOOGLE_|GCLOUD_|CLOUD_ML_)/;

const keepVar = (name: string, env: NodeJS.ProcessEnv) => {
  if (!SECRET_VAR.test(name) || OWN_VARS.test(name)) return true;
  return CLOUD_VARS.test(name) && !!(env.CLAUDE_CODE_USE_BEDROCK || env.CLAUDE_CODE_USE_VERTEX);
};

/**
 * The environment for a run: a canvas started from inside Claude Code mustn't look like a nested session, a permission
 * call has to outlast someone taking their time to answer, and a run has no need of the tokens in the person's shell.
 * Claude Code needs its own sign-in, but the commands it runs don't, so it's told to keep that from them.
 */
export function claudeEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { CLAUDECODE: _a, CLAUDE_CODE_ENTRYPOINT: _b, ...rest } = env;
  const kept = Object.entries(rest).filter(([name, value]) => keepVar(name, env) && !holdsPassword(name, value));
  // Two limits: one on the whole call, and one on silence, which keep-alive messages don't count against.
  const wait = String(TOOL_TIMEOUT);
  return {
    ...Object.fromEntries(kept),
    MCP_TOOL_TIMEOUT: wait,
    CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: wait,
    CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: '1',
  };
}
