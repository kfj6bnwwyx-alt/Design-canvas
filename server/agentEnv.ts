/**
 * What tells a dev server that an AI agent started it, as `std-env` and `am-i-vibing` read it (Astro, Vite and others
 * use them). The canvas may run inside Claude Code, and a dev server that thinks an agent started it changes how it
 * runs: Astro 7 puts itself in the background and its `npm run dev` ends at once, out of the canvas's reach. The dev
 * script the canvas starts is the person's, run for them, so it gets none of these.
 */

const NAMES = new Set([
  'AI_AGENT',
  'AGENT',
  'CLAUDECODE',
  'CLAUDE_CODE',
  'GEMINI_CLI',
  'OPENCODE',
  'AUGMENT_AGENT',
  'GOOSE_PROVIDER',
  'COPILOT_AGENT',
  'COPILOT_CLI',
  'QWEN_CODE',
  'PI_CODING_AGENT',
  'CRUSH',
  'REPLIT_MODE',
]);

/** Whole families of an agent's own variables. */
const PREFIXES = /^(?:CLAUDE_CODE_|CODEX_|CURSOR_|OPENCODE_|AMP_|ANTIGRAVITY_|JUNIE_|AIDER_)/;

/** Variables that are a person's own settings, except with the values an agent sets them to. */
const VALUES: Record<string, RegExp> = {
  PAGER: /^(?:cat|head -n \d+ \| cat)$/,
  GIT_PAGER: /^cat$/,
  EDITOR: /devin/i,
  TERM_PROGRAM: /^kiro$/i,
};

const isAgentMark = (name: string, value: string | undefined) =>
  NAMES.has(name) || PREFIXES.test(name) || !!VALUES[name]?.test(value ?? '');

/** `env` without anything that says an AI agent is running. */
export function withoutAgentMarks(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name, value]) => !isAgentMark(name, value)));
}
