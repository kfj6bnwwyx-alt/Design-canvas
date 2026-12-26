import path from 'node:path';
import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts, whose root is the shell.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'adapters/**/*.test.ts', 'scripts/**/*.test.ts'],
    // No test reads this machine's own Claude settings (server/claude/denyRules.ts): there is nothing here.
    env: { CANVAS_CLAUDE_HOME: path.resolve('node_modules/.no-claude-home') },
    globalSetup: ['./scripts/ensureInspector.ts'],
  },
});
