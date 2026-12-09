import { describe, expect, it } from 'vitest';
import { withoutAgentMarks } from './agentEnv.ts';

describe('withoutAgentMarks', () => {
  it('takes out what tells a dev server an AI agent started it', () => {
    const env = {
      PATH: '/usr/bin',
      HOME: '/home/me',
      NODE_ENV: 'development',
      CLAUDECODE: '1',
      CLAUDE_CODE_ENTRYPOINT: 'cli',
      CLAUDE_CODE_SSE_PORT: '1234',
      AI_AGENT: 'claude-code',
      AGENT: 'amp',
      CODEX_SANDBOX: 'seatbelt',
      CODEX_THREAD_ID: 'x',
      CURSOR_TRACE_ID: 'x',
      CURSOR_AGENT: '1',
      GEMINI_CLI: '1',
      OPENCODE: '1',
      AUGMENT_AGENT: '1',
      GOOSE_PROVIDER: 'x',
      COPILOT_AGENT: '1',
      AMP_CURRENT_THREAD_ID: 'x',
      ANTIGRAVITY_AGENT: '1',
      JUNIE_DATA: 'x',
      QWEN_CODE: '1',
      PI_CODING_AGENT: '1',
      CRUSH: '1',
      PAGER: 'head -n 10000 | cat',
      GIT_PAGER: 'cat',
      EDITOR: '/usr/local/bin/devin',
      TERM_PROGRAM: 'kiro',
    };
    expect(withoutAgentMarks(env)).toEqual({ PATH: '/usr/bin', HOME: '/home/me', NODE_ENV: 'development' });
  });

  it("leaves a person's own settings that only look alike", () => {
    const env = { PAGER: 'less', GIT_PAGER: 'delta', EDITOR: 'vim', TERM_PROGRAM: 'iTerm.app', CLAUDE_HOME: 'x' };
    expect(withoutAgentMarks(env)).toEqual(env);
  });
});
