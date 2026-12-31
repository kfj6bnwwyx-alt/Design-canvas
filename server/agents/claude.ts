import { claudeArgs, claudeEnv } from '../claude/command.ts';
import { whyNoSandbox, whyNotInstalled } from '../claude/installed.ts';
import { lookAhead } from '../claude/keptPaths.ts';
import { ClaudeProcess } from '../claude/process.ts';
import type { Agent } from './types.ts';

/** Claude Code, the canvas's main agent: a run of `claude -p`, with the canvas as its only MCP server. */
export const claudeAgent = (bin: string): Agent => ({
  id: 'claude',
  name: 'Claude',
  whyUnavailable: () => whyNotInstalled(bin),
  caveat: async (root) => {
    if (process.platform !== 'darwin') await lookAhead(root);
    return whyNoSandbox();
  },
  isSessionGone: ({ detail, stderr }) => /no conversation found/i.test(`${stderr} ${detail}`),
  start: ({ root, mcpUrl, token, sessionId, deployedTo, closedPorts, choice, look, prompt }, { onEvent, onEnd }) =>
    new ClaudeProcess(
      {
        bin,
        args: claudeArgs({ root, mcpUrl, token, sessionId, deployedTo, closedPorts, choice, look }),
        cwd: root,
        env: claudeEnv(process.env),
        prompt,
      },
      onEvent,
      onEnd,
    ),
});
