import { CANVAS_SYSTEM_PROMPT } from './prompt.ts';

/** The canvas's permission tool, as Claude Code names it. */
export const APPROVAL_TOOL = 'approve_tool';
/** Marks MCP requests as coming from a run the canvas started, which alone get the permission tool. */
export const RUN_HEADER = 'x-canvas-run';

export interface RunSetup {
  mcpUrl: string;
  /** Sent in RUN_HEADER. */
  token: string;
  /** The conversation to carry on, if there is one. */
  sessionId?: string;
}

/**
 * The arguments for one run: headless, streaming, with the canvas as its only MCP server. User-level settings are left
 * out so that personal plugins and hooks can't stop a run to ask something nobody can answer here. Reads stay on Claude
 * Code's defaults, and anything else that needs permission goes through the canvas's tool, which asks in the panel.
 */
export function claudeArgs({ mcpUrl, token, sessionId }: RunSetup): string[] {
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
    'project,local',
    '--permission-mode',
    'default',
    '--permission-prompt-tool',
    `mcp__canvas__${APPROVAL_TOOL}`,
    '--allowedTools',
    'mcp__canvas__*',
    '--disallowedTools',
    'AskUserQuestion',
    '--append-system-prompt',
    CANVAS_SYSTEM_PROMPT,
    ...(sessionId ? ['--resume', sessionId] : []),
  ];
}

/** The environment for a run: a canvas started from inside Claude Code mustn't look like a nested session. */
export function claudeEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const { CLAUDECODE: _a, CLAUDE_CODE_ENTRYPOINT: _b, ...rest } = env;
  return rest;
}
