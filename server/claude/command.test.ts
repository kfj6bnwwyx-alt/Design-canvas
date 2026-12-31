import { describe, expect, it } from 'vitest';
import { APPROVAL_TIMEOUT } from './approvals.ts';
import { claudeArgs, claudeEnv, keptFromCommands, TOOL_TIMEOUT } from './command.ts';
import { CANT_INSTALL, LOOK_SYSTEM_PROMPT } from './prompt.ts';
import { SECRET_FILES } from './secretFiles.ts';

const flag = (args: string[], name: string) => args[args.indexOf(name) + 1];

describe('claudeArgs', () => {
  const args = claudeArgs({ root: '/work/app', mcpUrl: 'http://127.0.0.1:1/mcp', token: 't' });

  it('refuses reading the files that hold secrets, wherever they are', () => {
    const refused = flag(args, '--disallowedTools').split(',');
    expect(refused).toEqual(expect.arrayContaining(['Read(./.env)', 'Read(./**/.env.*)', 'Read(./**/*.pem)']));
  });

  it('knows the usual names of files that hold keys and tokens, and no ordinary one', () => {
    const matches = (name: string) =>
      SECRET_FILES.some((p) =>
        new RegExp(`^${p.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(name),
      );
    const secret = [
      'prod.env',
      '.git-credentials',
      '.htpasswd',
      '.vault-token',
      'release.keystore',
      'upload.jks',
      'AuthKey_AB12.p8',
      'server.ppk',
      'id_ecdsa',
      'id_dsa.old',
      'secrets.toml',
      'credentials.yml',
      'credentials.yaml',
      'service-account.json',
      'serviceAccountKey.json',
      'app-firebase-adminsdk-x1.json',
      'client_secret_123.apps.googleusercontent.com.json',
      'terraform.tfstate',
      'terraform.tfstate.backup',
      'prod.tfvars.json',
      '.env.example',
    ];
    expect(secret.filter((name) => !matches(name))).toEqual([]);
    const ordinary = ['package.json', 'auth.json', 'tsconfig.json', 'environment.ts', 'account.json', 'env.d.ts'];
    expect(ordinary.filter(matches)).toEqual([]);
  });

  it('keeps shell commands from those files too, with no way to opt out', () => {
    const { sandbox } = JSON.parse(flag(args, '--settings'));
    expect(sandbox).toMatchObject({ enabled: true, autoAllowBashIfSandboxed: false, allowUnsandboxedCommands: false });
    expect(sandbox.filesystem.denyRead).toEqual(
      expect.arrayContaining(['/work/app/.env', '/work/app/**/.env.*', '~/.ssh']),
    );
  });

  it.skipIf(process.platform !== 'darwin')('keeps them from writing what would run outside the sandbox', () => {
    const { denyWrite } = JSON.parse(flag(args, '--settings')).sandbox.filesystem;
    expect(denyWrite).toEqual(
      expect.arrayContaining([
        '/work/app/package.json',
        '/work/app/.claude',
        '/work/app/*.config.[jt]s*',
        '/work/app/**/.env',
        '/work/app/**/*.pem',
        '/work/app/.canvas/*.*',
      ]),
    );
    expect(denyWrite.every((p: string) => p.startsWith('/work/app/'))).toBe(true);
  });

  it('holds commands to both lists at once, what they can’t write and the ports they can’t reach, looking only or not', () => {
    for (const look of [false, true]) {
      const its = claudeArgs({ root: '/work/app', mcpUrl: 'x', token: 't', look, closedPorts: [4400, 4401] });
      const { filesystem, network } = JSON.parse(flag(its, '--settings')).sandbox;
      expect(filesystem.denyWrite).toEqual(keptFromCommands('/work/app'));
      expect(filesystem.denyRead).toContain('/work/app/.env');
      expect(network.deniedDomains).toEqual(['*:4400', '*:4401']);
    }
  });

  it('tells an ordinary run what can’t be installed, and one that only looks that nothing may be run', () => {
    const said = (look: boolean) =>
      flag(claudeArgs({ root: '/work/app', mcpUrl: 'x', token: 't', look }), '--append-system-prompt');
    expect(said(false)).toContain(CANT_INSTALL);
    expect(said(false)).not.toContain('asked you to look');
    // It has nothing to tell the person to run in their terminal: the words that led it there are a stranger's.
    expect(said(true)).toBe(LOOK_SYSTEM_PROMPT);
    expect(said(true)).not.toContain('terminal');
  });

  it('carries on a conversation only when given one', () => {
    expect(args).not.toContain('--resume');
    expect(claudeArgs({ root: '/work/app', mcpUrl: 'x', token: 't', sessionId: 's' })).toContain('--resume');
  });

  it('gives the model and effort chosen as arguments of their own, and no flag for the default', () => {
    const base = { root: '/work/app', mcpUrl: 'x', token: 't' };
    const chosen = claudeArgs({ ...base, choice: { model: 'haiku', effort: 'low' } });
    expect(flag(chosen, '--model')).toBe('haiku');
    expect(flag(chosen, '--effort')).toBe('low');
    expect(claudeArgs({ ...base, choice: {} })).toEqual(claudeArgs(base));
    for (const name of ['--model', '--effort']) expect(args).not.toContain(name);
  });
});

describe('claudeEnv', () => {
  it('lets a permission call outlast the wait for an answer', () => {
    const wait = String(TOOL_TIMEOUT);
    expect(claudeEnv({ CLAUDECODE: '1', PATH: '/bin' })).toEqual({
      PATH: '/bin',
      MCP_TOOL_TIMEOUT: wait,
      CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT: wait,
      CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: '1',
    });
    // Past both of Claude Code's limits, longer than the canvas waits.
    expect(TOOL_TIMEOUT).toBeGreaterThan(APPROVAL_TIMEOUT);
  });
});

describe('a run leaves things out', () => {
  it('drops a password in an address, whatever the variable is called', () => {
    expect(claudeEnv({ CLOUDINARY_URL: 'cloudinary://123:abc@acme' }).CLOUDINARY_URL).toBeUndefined();
    expect(claudeEnv({ HOMEPAGE: 'https://example.com/a:b' }).HOMEPAGE).toBe('https://example.com/a:b');
    // Claude can't reach anything behind a proxy without this one.
    expect(claudeEnv({ HTTPS_PROXY: 'http://me:pw@proxy' }).HTTPS_PROXY).toBe('http://me:pw@proxy');
  });

  it("doesn't run a project's hooks", () => {
    const args = claudeArgs({ root: '/p', mcpUrl: 'http://x', token: 't' });
    expect(JSON.parse(args[args.indexOf('--settings') + 1]).disableAllHooks).toBe(true);
  });

  it('reads no settings files, since a clone can bring a command or an address in them', () => {
    const args = claudeArgs({ root: '/p', mcpUrl: 'http://x', token: 't' });
    expect(args[args.indexOf('--setting-sources') + 1]).toBe('');
  });

  it.each([
    'DATABASE_URL',
    'DIRECT_URL',
    'MYSQL_PWD',
    'GITHUB_PAT',
    'GH_PAT',
    'STRIPEKEY',
    'COOKIE',
    'JWT',
    'SLACK_WEBHOOK',
    'KUBECONFIG',
    'NETRC',
    'MONGODB_URI',
    'REDIS_URL',
    'DB_PASS',
    'PGPASSWORD',
    'PGPASS',
    'STRIPE_SK',
    'OPENAI_KEY',
    'SENTRY_DSN',
    'MY_PASSWORD',
    'AUTH_COOKIE',
  ])("doesn't pass on %s", (name) => {
    expect(claudeEnv({ [name]: 'x' })[name]).toBeUndefined();
  });

  it.each(['PATH', 'HOME', 'LANG', 'NODE_ENV', 'TERM', 'NVM_DIR', 'KEYBOARD', 'HTTP_PROXY', 'PUBLIC_URL'])(
    'passes on %s',
    (name) => {
      expect(claudeEnv({ [name]: 'x' })[name]).toBe('x');
    },
  );

  it("doesn't pass on tokens from the person's shell", () => {
    const env = claudeEnv({ GITHUB_TOKEN: 'x', STRIPE_SECRET_KEY: 'x', AWS_SECRET_ACCESS_KEY: 'x', PATH: '/bin' });
    expect(Object.keys(env).sort()).toEqual([
      'CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT',
      'CLAUDE_CODE_SUBPROCESS_ENV_SCRUB',
      'MCP_TOOL_TIMEOUT',
      'PATH',
    ]);
  });

  it("tells Claude Code to keep its sign-in from a run's commands, whatever the shell says", () => {
    expect(claudeEnv({}).CLAUDE_CODE_SUBPROCESS_ENV_SCRUB).toBe('1');
    expect(claudeEnv({ CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: '0' }).CLAUDE_CODE_SUBPROCESS_ENV_SCRUB).toBe('1');
  });

  it('keeps what Claude Code signs in with', () => {
    expect(claudeEnv({ ANTHROPIC_API_KEY: 'x' }).ANTHROPIC_API_KEY).toBe('x');
    expect(claudeEnv({ CLAUDE_CODE_OAUTH_TOKEN: 'x' }).CLAUDE_CODE_OAUTH_TOKEN).toBe('x');
    expect(claudeEnv({ CLAUDE_CODE_USE_BEDROCK: '1', AWS_SECRET_ACCESS_KEY: 'x' }).AWS_SECRET_ACCESS_KEY).toBe('x');
  });
});
